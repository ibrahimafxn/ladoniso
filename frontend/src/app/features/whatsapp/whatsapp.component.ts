import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { TranslationService } from '../../core/services/translation.service';
import { ToastService } from '../../core/services/toast.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { environment } from '../../../environments/environment';
import { numeroWhatsAppPourPays } from '../../shared/utils/indicatifs-pays';

interface ParentContact {
  _id: string;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  telephone: string | null;
}

interface SectionGroup {
  sectionId: string;
  sectionNom: string;
  sectionNiveau: string;
  eleveCount: number;
  parents: ParentContact[];
}

@Component({
  selector: 'app-whatsapp',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule],
  templateUrl: './whatsapp.component.html',
  styleUrl: './whatsapp.component.scss',
})
export class WhatsappComponent implements OnInit {
  private http = inject(HttpClient);
  private toast = inject(ToastService);
  private schoolsApi = inject(SchoolsApiService);
  readonly ts = inject(TranslationService);

  sections = signal<SectionGroup[]>([]);
  loading = signal(true);
  loadError = signal(false);
  whatsappEcole = signal<string | null>(null);
  paysEcole = signal<string | null>(null);
  selectedSection = signal<string | null>(null);
  searchQuery = signal('');
  messageTemplate = signal('Bonjour, ici la direction de l’école.');

  filteredSections = computed(() => {
    const sel = this.selectedSection();
    const q = this.searchQuery().toLowerCase().trim();
    let result = this.sections();
    if (sel) result = result.filter((s) => s.sectionId === sel);
    if (q) {
      result = result
        .map((s) => ({
          ...s,
          parents: s.parents.filter(
            (p) =>
              (p.nom ?? '').toLowerCase().includes(q) ||
              (p.prenom ?? '').toLowerCase().includes(q) ||
              (p.telephone ?? '').includes(q),
          ),
        }))
        .filter((s) => s.parents.length > 0);
    }
    return result;
  });

  totalParentsAvecTel = computed(() => {
    const seen = new Set<string>();
    for (const s of this.filteredSections()) {
      for (const p of s.parents) {
        if (this.numeroWhatsApp(p.telephone)) seen.add(p._id);
      }
    }
    return seen.size;
  });

  ngOnInit(): void {
    this.loadContacts();
  }

  loadContacts(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.sections.set([]);
    forkJoin({
      school: this.schoolsApi.getMonEcole(),
      sections: this.http.get<SectionGroup[]>(`${environment.apiUrl}/parents/par-section`),
    }).subscribe({
      next: ({ school, sections }) => {
        this.whatsappEcole.set(school.whatsappNumero ?? null);
        this.paysEcole.set(school.pays ?? null);
        this.sections.set(sections);
        this.loading.set(false);
      },
      error: () => {
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  onMessageTemplate(event: Event): void {
    this.messageTemplate.set((event.target as HTMLTextAreaElement).value);
  }

  numeroWhatsApp(tel: string | null | undefined): string | null {
    return numeroWhatsAppPourPays(tel, this.paysEcole());
  }

  waLink(tel: string, message = this.messageTemplate()): string {
    const clean = this.numeroWhatsApp(tel);
    if (!clean) return '#';
    const trimmedMessage = message.trim();
    if (trimmedMessage) {
      return `https://wa.me/${clean}?text=${encodeURIComponent(trimmedMessage)}`;
    }
    return `https://wa.me/${clean}`;
  }

  ouvrirConversation(parent: ParentContact): void {
    if (!this.numeroWhatsApp(parent.telephone)) {
      this.toast.error('Numero WhatsApp invalide');
      return;
    }
    window.open(this.waLink(parent.telephone!), '_blank', 'noopener');
  }

  copierNumero(tel: string): void {
    const clean = this.numeroWhatsApp(tel);
    if (!clean) {
      this.toast.error('Numero WhatsApp invalide');
      return;
    }
    navigator.clipboard
      .writeText(`+${clean}`)
      .then(() => {
        this.toast.success('Numero copie');
      })
      .catch(() => {
        this.toast.error('Copie impossible');
      });
  }

  copierTousLesNumeros(): void {
    const nums = new Set<string>();
    for (const s of this.filteredSections()) {
      for (const p of s.parents) {
        const clean = this.numeroWhatsApp(p.telephone);
        if (clean) nums.add(`+${clean}`);
      }
    }
    if (nums.size === 0) return;
    navigator.clipboard
      .writeText([...nums].join('\n'))
      .then(() => {
        this.toast.success(`${nums.size} numeros copies`);
      })
      .catch(() => {
        this.toast.error('Copie impossible');
      });
  }

  nomComplet(p: ParentContact): string {
    return [p.prenom, p.nom].filter(Boolean).join(' ') || p.email || '—';
  }

  selectSection(id: string | null): void {
    this.selectedSection.set(id);
  }

  onSearch(event: Event): void {
    this.searchQuery.set((event.target as HTMLInputElement).value);
  }
}
