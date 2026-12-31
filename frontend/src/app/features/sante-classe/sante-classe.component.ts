import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SanteApiService, SanteDto } from '../../core/services/sante-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';

interface EleveAvecSante extends Eleve {
  sante: SanteDto | null;
}

// Seules les réponses négatives complètes sont neutres. Ne jamais ignorer une précision.
function signalement(value?: string | null): boolean {
  const texte = value
    ?.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.! ]+$/, '');
  if (!texte || /^(r\.? ?a\.? ?s|rien a signaler|non|neant)$/.test(texte)) return false;
  return !/^aucune?(?: (?:allergie|pathologie|traitement))?(?: (?:signale|declare|connu)e?| en cours)?$/.test(
    texte,
  );
}

function alertes(sante: SanteDto | null) {
  const allergies = signalement(sante?.allergies);
  const traitements = signalement(sante?.traitements);
  const pathologies = signalement(sante?.pathologies);
  const pathologie = pathologies || sante?.asthme === true || sante?.eczema === true;
  return {
    allergies,
    traitements,
    pathologies,
    pathologie,
    active: allergies || traitements || pathologie,
  };
}

@Component({
  selector: 'app-sante-classe',
  standalone: true,
  imports: [ClassLabelPipe, ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './sante-classe.component.html',
  styleUrl: './sante-classe.component.scss',
})
export class SanteClasseComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private santeApi = inject(SanteApiService);
  private sectionsApi = inject(SectionsApiService);

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  readonly selectedSectionName = computed(
    () => this.sections().find((section) => section._id === this.selectedSectionId())?.nom,
  );
  eleves = signal<EleveAvecSante[]>([]);
  readonly fiches = computed(() => this.eleves().map((e) => ({ ...e, alertes: alertes(e.sante) })));
  readonly nombreAlertes = computed(() => this.fiches().filter((e) => e.alertes.active).length);
  loading = signal(false);
  error = signal<string | null>(null);
  expandedId = signal<string | null>(null);

  private readonly healthTextCorrections: ReadonlyArray<readonly [RegExp, string]> = [
    [/\bEpilepsie\b/g, 'Épilepsie'],
    [/\bstabilisee\b/g, 'stabilisée'],
    [/\bPoussiere\b/g, 'Poussière'],
    [/\bPenicilline\b/g, 'Pénicilline'],
    [/\beviter\b/g, 'éviter'],
    [/\bEviter\b/g, 'Éviter'],
    [/\breaction\b/g, 'réaction'],
    [/\bsymptomes\b/g, 'symptômes'],
    [/\bsaisonniere\b/g, 'saisonnière'],
    [/\brenforcee\b/g, 'renforcée'],
    [/\bmedical\b/g, 'médical'],
    [/\bMedical\b/g, 'Médical'],
    [/\bmedicamenteux\b/g, 'médicamenteux'],
    [/\bbilaterale\b/g, 'bilatérale'],
    [/\blegere\b/g, 'légère'],
    [/\binferieur\b/g, 'inférieur'],
    [/\bfatigabilite\b/g, 'fatigabilité'],
    [/\bautorisee\b/g, 'autorisée'],
    [/\bcorrigee\b/g, 'corrigée'],
    [/\bmatinee\b/g, 'matinée'],
    [/\bdifficulte\b/g, 'difficulté'],
    [/\bmotricite\b/g, 'motricité'],
    [/\bevaluation\b/g, 'évaluation'],
    [/\bamenagement\b/g, 'aménagement'],
    [/\bTraitement a domicile\b/g, 'Traitement à domicile'],
    [/\btraitement a domicile\b/g, 'traitement à domicile'],
    [/\b a la direction\b/g, ' à la direction'],
  ];

  ngOnInit(): void {
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => {
        const activeSections = list.filter((s) => s.active);
        this.sections.set(activeSections);
        if (activeSections.length > 0) this.selectSection(activeSections[0]._id);
      },
    });
  }

  selectSection(sectionId: string): void {
    this.selectedSectionId.set(sectionId);
    this.expandedId.set(null);
    const ecoleId = this.auth.currentUser()?.ecoleId ?? '';
    this.loading.set(true);
    this.error.set(null);
    this.elevesApi.getEleves(ecoleId).subscribe({
      next: (all) => {
        const filtered = all.filter((e) => e.sectionId === sectionId && e.actif);
        if (filtered.length === 0) {
          this.eleves.set([]);
          this.loading.set(false);
          return;
        }
        forkJoin(filtered.map((e) => this.santeApi.getSante(e._id))).subscribe({
          next: (santes) => {
            this.eleves.set(filtered.map((e, i) => ({ ...e, sante: santes[i] ?? null })));
            this.loading.set(false);
          },
          error: () => {
            this.error.set('Impossible de charger les informations de santé.');
            this.eleves.set([]);
            this.loading.set(false);
          },
        });
      },
      error: () => {
        this.error.set('Impossible de charger les élèves.');
        this.loading.set(false);
      },
    });
  }

  toggleExpand(id: string): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  formatHealthText(value: string | null | undefined): string {
    if (!value) return '';
    return this.healthTextCorrections.reduce(
      (text, [pattern, replacement]) => text.replace(pattern, replacement),
      value,
    );
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }
}
