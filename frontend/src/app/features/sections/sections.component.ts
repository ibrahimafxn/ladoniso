import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { messageErreurApi } from '../../core/http/message-erreur';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import {
  NIVEAUX_PAR_CYCLE,
  NIVEAU_TO_CYCLE,
  NiveauSection,
  SectionsApiService,
  Section,
  SerieLycee,
} from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ReferentielApiService, CompetenceRef } from '../../core/services/referentiel-api.service';
import {
  PresencesApiService,
  PresenceStats,
  PresenceRecord,
} from '../../core/services/presences-api.service';
import {
  UtilisateursApiService,
  UtilisateurStaff,
} from '../../core/services/utilisateurs-api.service';
import { SchoolsApiService, SchoolProfile } from '../../core/services/schools-api.service';
import { smartFilter } from '../../shared/utils/smart-filter';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-sections',
  standalone: true,
  imports: [CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './sections.component.html',
  styleUrls: ['./sections.component.scss'],
})
export class SectionsComponent implements OnInit {
  private sectionsApi = inject(SectionsApiService);
  private schoolsApi = inject(SchoolsApiService);
  private referentielApi = inject(ReferentielApiService);
  private presencesApi = inject(PresencesApiService);
  private utilisateursApi = inject(UtilisateursApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private confirmSvc = inject(ConfirmService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly ecole = signal<SchoolProfile | null>(null);

  sections = signal<Section[]>([]);
  showForm = signal(false);

  // Filtre sur la liste des sections
  searchSections = signal('');
  filterNiveau = signal<string>('');
  readonly niveauxParCycle = NIVEAUX_PAR_CYCLE;
  readonly niveauFilterGroups = [
    { cycle: 'maternelle' as const, niveaux: NIVEAUX_PAR_CYCLE.maternelle },
    { cycle: 'primaire' as const, niveaux: NIVEAUX_PAR_CYCLE.primaire },
    { cycle: 'college' as const, niveaux: NIVEAUX_PAR_CYCLE.college },
    { cycle: 'lycee' as const, niveaux: NIVEAUX_PAR_CYCLE.lycee },
  ];

  groupLabel(cycle: string): string {
    return this.ts.t(`parametresEcole.types.${cycle}`);
  }
  readonly allowedCycles = computed(() => {
    const type = this.ecole()?.typeEtablissement;
    if (type === 'prescolaire' || type === 'maternelle') return ['maternelle'] as const;
    if (type === 'maternelle_primaire') return ['maternelle', 'primaire'] as const;
    if (type === 'primaire') return ['primaire'] as const;
    if (type === 'college') return ['college'] as const;
    if (type === 'lycee') return ['lycee'] as const;
    return ['maternelle', 'primaire', 'college', 'lycee'] as const;
  });
  readonly visibleNiveauFilterGroups = computed(() => {
    const cycles = this.allowedCycles() as readonly string[];
    return this.niveauFilterGroups.filter((group) => cycles.includes(group.cycle));
  });
  readonly niveauFilterOptions: NiveauSection[] = [
    ...NIVEAUX_PAR_CYCLE.maternelle,
    ...NIVEAUX_PAR_CYCLE.primaire,
    ...NIVEAUX_PAR_CYCLE.college,
    ...NIVEAUX_PAR_CYCLE.lycee,
  ];

  filteredSections = computed(() => {
    const allowed = new Set(this.allowedNiveaux());
    const n = this.filterNiveau();
    const byNiveau = n ? this.sections().filter((s) => s.niveau === n) : this.sections();
    const byType = byNiveau.filter((s) => allowed.has(s.niveau));
    return smartFilter(byType, this.searchSections(), ['nom', 'niveau', 'anneeScol']);
  });
  readonly visibleNiveauOptions = computed(() =>
    this.niveauFilterOptions.filter((n) => this.allowedNiveaux().includes(n)),
  );

  onSearchSections(q: string): void {
    this.searchSections.set(q);
  }
  onFilterNiveau(n: string): void {
    this.filterNiveau.set(n);
  }

  // Recherche dans les élèves d'une section (par sectionId)
  eleveSearch = signal<Record<string, string | undefined>>({});
  elevesFiltres(sectionId: string) {
    const q = this.eleveSearch()[sectionId] ?? '';
    return smartFilter(this.detailEleves(), q, ['prenom', 'nom']);
  }
  setEleveSearch(sectionId: string, q: string) {
    this.eleveSearch.update((m) => ({ ...m, [sectionId]: q }));
  }

  nom = signal('');
  niveau = signal<NiveauSection>('PS');
  serie = signal<SerieLycee | ''>('');
  anneeScol = signal(currentSchoolYearForContext(this.auth.currentUser()));
  capacite = signal(25);

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  // Détail section
  selectedSectionId = signal<string | null>(null);
  detailEleves = signal<{ _id: string; prenom: string; nom: string; genre: string }[]>([]);
  detailCompetences = signal<CompetenceRef[]>([]);
  detailStats = signal<PresenceStats | null>(null);
  detailLoading = signal(false);
  presenceDate = signal(new Date().toISOString().slice(0, 10));
  detailPresences = signal<PresenceRecord[]>([]);
  presencesLoading = signal(false);

  readonly niveauOptions: NiveauSection[] = this.niveauFilterOptions;
  readonly serieOptions: SerieLycee[] = ['A1', 'A2', 'C', 'D', 'E', 'TI', 'TG'];

  // Enseignants / ATSEM pour affectation
  staff = signal<UtilisateurStaff[]>([]);

  enseignantNom(enseignantId: string | null): string {
    if (!enseignantId) return '—';
    const u = this.staff().find((s) => s._id === enseignantId);
    return u ? `${u.prenom ?? ''} ${u.nom ?? ''}`.trim() || u.email : '—';
  }

  isMaternelle(section: Section): boolean {
    return NIVEAU_TO_CYCLE[section.niveau] === 'maternelle';
  }

  isLyceeNiveau(niveau: NiveauSection): boolean {
    return NIVEAU_TO_CYCLE[niveau] === 'lycee';
  }

  cycleLabel(section: Section): string {
    return this.ts.t(`parametresEcole.types.${NIVEAU_TO_CYCLE[section.niveau]}`);
  }

  ngOnInit(): void {
    this.schoolsApi.getMonEcole().subscribe({
      next: (school) => {
        this.ecole.set(school);
        if (school.anneeScolaireActive) {
          this.anneeScol.set(school.anneeScolaireActive);
        }
        this.ensureValidSectionLevel();
      },
      error: () => {},
    });
    this.loadSections();
    this.utilisateursApi.list().subscribe({
      next: (data) =>
        this.staff.set(
          data.filter((u) => u.roles.some((r) => ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR'].includes(r))),
        ),
      error: () => {},
    });
  }

  private compterElevesSansClasse(): void {
    this.sectionsApi.elevesSansClasse().subscribe({
      next: (eleves) => this.elevesSansClasse.set(eleves.length),
      // Non bloquant : l'écran des classes reste utilisable sans ce compteur.
      error: () => this.elevesSansClasse.set(0),
    });
  }

  loadSections(): void {
    this.compterElevesSansClasse();
    this.loading.set(true);
    this.error.set(null);

    this.sectionsApi
      .getByEcole(this.ecoleId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.sections.set(data),
        error: () => this.error.set(this.ts.t('sectionsPage.erreurChargement')),
      });
  }

  readonly reconductionEnCours = signal(false);

  /**
   * Élèves actifs qu'aucune classe ne porte.
   *
   * Compté ici parce que c'est ici qu'on s'en aperçoit : une classe vide au
   * pointage ne dit pas si elle est vide ou si les enfants n'y sont pas
   * rattachés.
   */
  readonly elevesSansClasse = signal(0);

  /**
   * Reconduit la structure de classes vers l'année active.
   *
   * Le compte rendu nomme ce qui a été créé ET ce qui a été laissé de côté :
   * une classe déjà présente, ou un titulaire qui n'est plus dans l'école.
   * Un simple « c'est fait » obligerait la direction à tout recompter.
   */
  reconduireClasses(): void {
    this.reconductionEnCours.set(true);
    this.error.set(null);
    this.sectionsApi
      .reconduire()
      .pipe(finalize(() => this.reconductionEnCours.set(false)))
      .subscribe({
        next: (bilan) => {
          this.loadSections();
          const parts = [
            `${bilan.creees.length} classe${bilan.creees.length > 1 ? 's' : ''} reconduite${bilan.creees.length > 1 ? 's' : ''} de ${bilan.depuis} vers ${bilan.vers}`,
          ];
          if (bilan.ignorees.length) {
            parts.push(`${bilan.ignorees.length} déjà présente(s)`);
          }
          if (bilan.enseignantsNonRepris.length) {
            parts.push(
              `titulaire à réaffecter : ${bilan.enseignantsNonRepris.join(', ')}`,
            );
          }
          this.messageReconduction.set(parts.join(' · '));
        },
        error: (e: { error?: { message?: string } }) =>
          this.error.set(
            messageErreurApi(e, 'La reconduction n’a pas pu être effectuée.'),
          ),
      });
  }

  readonly messageReconduction = signal<string | null>(null);

  allowedNiveaux(): NiveauSection[] {
    return this.allowedCycles().flatMap((cycle) => NIVEAUX_PAR_CYCLE[cycle]);
  }

  isNiveauAllowed(niveau: NiveauSection): boolean {
    return this.allowedNiveaux().includes(niveau);
  }

  ensureValidSectionLevel(): void {
    if (this.isNiveauAllowed(this.niveau())) return;
    const next = this.allowedNiveaux()[0];
    if (next) this.niveau.set(next);
  }

  toggleSection(section: Section): void {
    if (this.selectedSectionId() === section._id) {
      this.selectedSectionId.set(null);
      return;
    }
    this.selectedSectionId.set(section._id);
    this.detailLoading.set(true);
    this.detailEleves.set([]);
    this.detailCompetences.set([]);
    this.detailStats.set(null);

    const today = new Date().toISOString().slice(0, 10);
    const firstOfMonth = today.slice(0, 7) + '-01';

    this.sectionsApi
      .getEleves(section._id)
      .pipe(
        switchMap((eleves) => {
          this.detailEleves.set(eleves);
          const eleveIds = eleves.map((e) => e._id);
          // Référentiel actuellement limité à la maternelle : ne filtrer par niveau
          // que pour TPS/PS/MS/GS ; les niveaux primaire/secondaire utiliseront le
          // module Évaluations à la place.
          const niveauMat = this.isMaternelle(section)
            ? (section.niveau as 'TPS' | 'PS' | 'MS' | 'GS')
            : null;
          return forkJoin({
            competences: niveauMat
              ? this.referentielApi.getAll(this.ecoleId, niveauMat)
              : of<CompetenceRef[]>([]),
            stats: this.presencesApi.getStats(this.ecoleId, firstOfMonth, today, eleveIds),
            presences: this.presencesApi.getByDate(this.ecoleId, this.presenceDate()),
          });
        }),
        finalize(() => this.detailLoading.set(false)),
      )
      .subscribe({
        next: ({ competences, stats, presences }) => {
          this.detailCompetences.set(competences);
          this.detailStats.set(stats);
          const eleveIds = new Set(this.detailEleves().map((e) => e._id));
          this.detailPresences.set(presences.filter((p) => eleveIds.has(p.eleveId)));
        },
        error: () => {},
      });
  }

  presenceOf(eleveId: string): PresenceRecord | undefined {
    return this.detailPresences().find((p) => p.eleveId === eleveId);
  }

  loadPresencesForDate(date: string): void {
    this.presenceDate.set(date);
    this.presencesLoading.set(true);
    this.presencesApi.getByDate(this.ecoleId, date).subscribe({
      next: (records) => {
        // Ignorer les réponses obsolètes (changement de date rapide)
        if (this.presenceDate() !== date) return;
        const eleveIds = new Set(this.detailEleves().map((e) => e._id));
        this.detailPresences.set(records.filter((p) => eleveIds.has(p.eleveId)));
        this.presencesLoading.set(false);
      },
      error: () => this.presencesLoading.set(false),
    });
  }

  async createSection(): Promise<void> {
    if (!this.nom()) return;
    if (!this.isNiveauAllowed(this.niveau())) {
      this.error.set(this.ts.t('sectionsPage.errNiveauIncompatible'));
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('sectionsPage.creerSection'),
      message: `${this.ts.t('sectionsPage.confirmCreer')} "${this.nom()}" (${this.niveau()}) ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    this.sectionsApi
      .create({
        nom: this.nom(),
        niveau: this.niveau(),
        serie: this.isLyceeNiveau(this.niveau()) ? this.serie() || null : null,
        capacite: this.capacite(),
        anneeScol: this.anneeScol(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('sectionsPage.succesCreee'));
          this.nom.set('');
          this.serie.set('');
          this.ensureValidSectionLevel();
          this.showForm.set(false);
          this.loadSections();
        },
        error: () => this.error.set(this.ts.t('sectionsPage.erreurCreer')),
      });
  }

  affecterEnseignant(section: Section, enseignantId: string): void {
    this.sectionsApi.update(section._id, { enseignantId: enseignantId || undefined }).subscribe({
      next: (updated) => {
        this.sections.update((list) => list.map((s) => (s._id === updated._id ? updated : s)));
        this.success.set(this.ts.t('sectionsPage.succesAffecte'));
      },
      error: () => this.error.set(this.ts.t('sectionsPage.erreurAffecter')),
    });
  }

  async removeSection(id: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('sectionsPage.supprimerSection'),
      message: this.ts.t('sectionsPage.confirmSupprimer'),
      confirmLabel: this.ts.t('common.delete'),
      type: 'danger',
    });
    if (!ok) return;
    this.sectionsApi.remove(id).subscribe({
      next: () => this.sections.update((s) => s.filter((sec) => sec._id !== id)),
      error: () => this.error.set('Impossible de supprimer la section.'),
    });
  }
}
