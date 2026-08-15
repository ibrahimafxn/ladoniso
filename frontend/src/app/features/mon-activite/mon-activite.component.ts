import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import type { Eleve } from '../../core/services/eleves-api.service';
import {
  ActiviteExtraScolaireDetail,
  CategorieActiviteExtraScolaire,
  CreneauActiviteExtraScolaire,
  ExtraScolaireApiService,
  InscriptionActiviteExtraScolaire,
  PresenceActiviteEntry,
  PresenceActiviteExtraScolaire,
  StatutPresenceActivite,
} from '../../core/services/extra-scolaire-api.service';

const CATEGORY_META: Record<CategorieActiviteExtraScolaire, { icon: string; label: string }> = {
  sport: { icon: '⚽', label: 'Sport' },
  langue: { icon: '🗣️', label: 'Langue' },
  culture: { icon: '🎭', label: 'Culture' },
  art: { icon: '🎨', label: 'Art' },
  science: { icon: '🔬', label: 'Science' },
  religion: { icon: '📖', label: 'Religion' },
  autre: { icon: '✨', label: 'Autre' },
};

const STATUTS: { value: StatutPresenceActivite; label: string }[] = [
  { value: 'present', label: 'Présent' },
  { value: 'absent', label: 'Absent' },
  { value: 'justifie', label: 'Justifié' },
];

type HistoriqueGroupe = { date: string; records: PresenceActiviteExtraScolaire[] };

@Component({
  selector: 'app-mon-activite',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './mon-activite.component.html',
  styleUrl: './mon-activite.component.scss',
})
export class MonActiviteComponent implements OnInit {
  private api = inject(ExtraScolaireApiService);
  private auth = inject(AuthService);
  private journey = inject(UserJourneyService);
  private location = inject(Location);

  readonly statuts = STATUTS;

  activite = signal<ActiviteExtraScolaireDetail | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  activeTab = signal<'signer' | 'eleves' | 'historique'>('signer');

  // ── Signer la présence ─────────────────────────────────────────────────
  signDate = signal(this.todayStr());
  statutParEleve = signal<Record<string, StatutPresenceActivite>>({});
  noteParEleve = signal<Record<string, string>>({});
  chargementSignature = signal(false);
  saving = signal(false);

  // ── Historique ─────────────────────────────────────────────────────────
  hLoading = signal(false);
  hError = signal<string | null>(null);
  hRecords = signal<PresenceActiviteExtraScolaire[]>([]);

  readonly elevesInscrits = computed<InscriptionActiviteExtraScolaire[]>(() =>
    (this.activite()?.inscriptions ?? []).filter((i) => i.statut === 'inscrit'),
  );

  readonly elevesListeAttente = computed<InscriptionActiviteExtraScolaire[]>(() =>
    (this.activite()?.inscriptions ?? []).filter((i) => i.statut === 'liste_attente'),
  );

  readonly historiqueParDate = computed<HistoriqueGroupe[]>(() => {
    const groupes = new Map<string, PresenceActiviteExtraScolaire[]>();
    for (const record of this.hRecords()) {
      const cle = record.date.slice(0, 10);
      if (!groupes.has(cle)) groupes.set(cle, []);
      groupes.get(cle)!.push(record);
    }
    return Array.from(groupes.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, records]) => ({ date, records }));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.getMonActivite().subscribe({
      next: (activite) => {
        this.activite.set(activite);
        this.loading.set(false);
        this.chargerSignatureDuJour();
      },
      error: (err) => {
        this.error.set(
          err?.error?.message ?? 'Impossible de charger votre activité extra-scolaire.',
        );
        this.loading.set(false);
      },
    });
  }

  onSignDateChange(value: string): void {
    this.signDate.set(value);
    this.chargerSignatureDuJour();
  }

  private chargerSignatureDuJour(): void {
    const activite = this.activite();
    if (!activite) return;
    this.chargementSignature.set(true);
    this.api.getPresences(activite._id, this.signDate()).subscribe({
      next: (records) => {
        const statuts: Record<string, StatutPresenceActivite> = {};
        const notes: Record<string, string> = {};
        for (const inscription of this.elevesInscrits()) {
          statuts[this.eleveId(inscription.eleveId)] = 'present';
        }
        for (const record of records) {
          const id = this.eleveId(record.eleveId);
          statuts[id] = record.statut;
          if (record.note) notes[id] = record.note;
        }
        this.statutParEleve.set(statuts);
        this.noteParEleve.set(notes);
        this.chargementSignature.set(false);
      },
      error: () => this.chargementSignature.set(false),
    });
  }

  statutFor(eleveId: string): StatutPresenceActivite {
    return this.statutParEleve()[eleveId] ?? 'present';
  }

  noteFor(eleveId: string): string {
    return this.noteParEleve()[eleveId] ?? '';
  }

  setStatut(eleveId: string, statut: StatutPresenceActivite): void {
    this.statutParEleve.update((map) => ({ ...map, [eleveId]: statut }));
  }

  setNote(eleveId: string, value: string): void {
    this.noteParEleve.update((map) => ({ ...map, [eleveId]: value }));
  }

  async signer(): Promise<void> {
    const activite = this.activite();
    if (!activite || this.elevesInscrits().length === 0) return;
    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);
    const entries: PresenceActiviteEntry[] = this.elevesInscrits().map((inscription) => {
      const id = this.eleveId(inscription.eleveId);
      return {
        eleveId: id,
        statut: this.statutParEleve()[id] ?? 'present',
        note: this.noteParEleve()[id]?.trim() || undefined,
      };
    });
    try {
      await firstValueFrom(this.api.signerPresences(activite._id, this.signDate(), entries));
      this.success.set('Présence enregistrée pour le ' + this.formatDate(this.signDate()));
    } catch (err: any) {
      this.error.set(err?.error?.message ?? "La présence n'a pas pu être enregistrée.");
    } finally {
      this.saving.set(false);
    }
  }

  loadHistorique(): void {
    const activite = this.activite();
    if (!activite) return;
    this.hLoading.set(true);
    this.hError.set(null);
    this.api.getPresences(activite._id).subscribe({
      next: (records) => {
        this.hRecords.set(records);
        this.hLoading.set(false);
      },
      error: () => {
        this.hError.set("Impossible de charger l'historique des présences.");
        this.hLoading.set(false);
      },
    });
  }

  eleveNom(eleveId: Eleve | string): string {
    if (typeof eleveId === 'string') return eleveId;
    return `${eleveId.prenom} ${eleveId.nom}`;
  }

  eleveId(eleveId: Eleve | string): string {
    return typeof eleveId === 'string' ? eleveId : eleveId._id;
  }

  categorieMeta(value: CategorieActiviteExtraScolaire | undefined): {
    icon: string;
    label: string;
  } {
    return CATEGORY_META[value ?? 'autre'] ?? CATEGORY_META['autre'];
  }

  formatCreneaux(): string {
    const activite = this.activite();
    if (!activite) return '';
    const creneaux: CreneauActiviteExtraScolaire[] = activite.creneaux?.length
      ? activite.creneaux
      : (activite.jours ?? []).map((jour) => ({
          jour,
          heureDebut: activite.heureDebut ?? '',
          heureFin: activite.heureFin ?? '',
        }));
    if (!creneaux.length) return 'Créneaux à préciser par la direction';
    return creneaux.map((c) => `${c.jour} ${c.heureDebut}-${c.heureFin}`).join(' · ');
  }

  statutLabel(statut: StatutPresenceActivite): string {
    return this.statuts.find((s) => s.value === statut)?.label ?? statut;
  }

  formatDate(date: string): string {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return date;
    return parsed.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  goBack(): void {
    this.location.back();
  }

  get isLandingPage(): boolean {
    const roles = this.auth.currentUser()?.roles ?? [];
    return this.journey.homeRouteFor(roles) === '/mon-activite';
  }

  private todayStr(): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
