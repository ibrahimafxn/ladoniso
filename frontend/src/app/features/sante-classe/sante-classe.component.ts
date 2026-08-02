import { Component, inject, signal, OnInit } from '@angular/core';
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

@Component({
  selector: 'app-sante-classe',
  standalone: true,
  imports: [CommonModule, RouterLink],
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
  eleves = signal<EleveAvecSante[]>([]);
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

  hasAlert(e: EleveAvecSante): boolean {
    return [e.sante?.allergies, e.sante?.traitements, e.sante?.pathologies].some(
      (value) => !!value?.trim(),
    );
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  get nbAlertesSection(): number {
    return this.eleves().filter((e) => this.hasAlert(e)).length;
  }
}
