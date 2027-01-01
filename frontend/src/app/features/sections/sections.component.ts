import { SortMenu } from '../../shared/sort/sort-menu';
import { ListSort, SortHeader, Order, orderRows } from '../../shared/sort/list-sort';
import { ModuleSearchComponent } from '../../shared/module-search/module-search.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, linkedSignal, OnInit } from '@angular/core';
import { messageErreurApi } from '../../core/http/message-erreur';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin, of, switchMap } from 'rxjs';
import {
  groupesNiveaux,
  PreparationClasses,
  codeTarif,
  NIVEAU_TO_CYCLE,
  NiveauSection,
  SectionsApiService,
  Section,
  SerieLycee,
  accepteSerie,
  libelleSerie,
  SERIES_LYCEE,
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
import { smartFilter } from '../../shared/utils/smart-filter';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import {
  estNiveauMali,
  filtrerSectionsVisibles,
  niveauSectionCanonique,
  niveauxVisiblesSections,
} from '../../shared/utils/sections-visibles';
import { CURRICULUM_ML } from '../../core/constants/curriculum-mali';

@Component({
  selector: 'app-sections',
  standalone: true,
  imports: [SortMenu, ListSort, SortHeader, ModuleSearchComponent, ModuleBarComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './sections.component.html',
  styleUrls: ['./sections.component.scss'],
})
export class SectionsComponent implements OnInit {
  readonly triListe = signal<Order | null>(null);
  readonly triPresencesValeurs = { statut: (e: { _id: string }) => this.presenceOf(e._id)?.statut, note: (e: { _id: string }) => this.presenceOf(e._id)?.note };

  private sectionsApi = inject(SectionsApiService);
  private params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly dossierId = this.params.get('dossier')?.match(/^[a-f0-9]{24}$/i)?.[0];
  readonly niveauDemande = this.params.get('niveau');
  readonly classeCreee = signal<string | null>(null);
  private referentielApi = inject(ReferentielApiService);
  private presencesApi = inject(PresencesApiService);
  private utilisateursApi = inject(UtilisateursApiService);
  private schoolsApi = inject(SchoolsApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);

  private confirmSvc = inject(ConfirmService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly paysEcole = signal<string | null>(null);
  readonly contexte = signal<PreparationClasses | null>(null);
  readonly anneeScol = computed(() => this.contexte()?.active ?? '');
  readonly codeTarif = codeTarif;
  readonly enregistrement = signal(false);
  readonly erreurForm = signal('');
  readonly tarifs = computed(() => new Map(this.contexte()?.tarifs.map((t) => [t.niveau, t])));
  readonly tarif = computed(() => this.tarifs().get(codeTarif(this.niveau())));
  readonly lienDossier = computed(
    () => !!this.dossierId && this.params.get('anneeScol') === this.anneeScol(),
  );

  sections = signal<Section[]>([]);
  showForm = signal(false);

  // Filtre sur la liste des sections
  searchSections = signal('');
  groupLabel(cycle: string): string {
    if (this.utiliseCursusMalien()) {
      return (
        CURRICULUM_ML.cycles.find((item) => item.code === cycle)?.name ??
        cycle
      );
    }
    return this.ts.t(`parametresEcole.types.${cycle}`);
  }
  private readonly niveauxCurriculumMali = CURRICULUM_ML.cycles.flatMap(cycle => cycle.levels);
  private estNiveauMalien(niveau: NiveauSection): boolean {
    return estNiveauMali(niveau, this.niveauxCurriculumMali);
  }
  private utiliseCursusMalien(): boolean {
    return this.paysEcole() === 'ML' || this.sections().some(section => this.estNiveauMalien(section.niveau));
  }
  niveauCanonique(niveau: NiveauSection): NiveauSection {
    return niveauSectionCanonique(niveau, this.niveauxCurriculumMali);
  }
  niveauLabel(niveau: NiveauSection): string {
    const code = this.niveauCanonique(niveau);
    return this.niveauxCurriculumMali.find(item => item.code === code)?.name ?? niveau;
  }
  niveauShortLabel(niveau: NiveauSection): string {
    const code = this.niveauCanonique(niveau);
    return this.niveauxCurriculumMali.find(item => item.code === code)?.shortName ?? niveau;
  }
  readonly groupesCreation = computed(() => {
    if (this.utiliseCursusMalien()) {
      return CURRICULUM_ML.cycles
        .filter((cycle) => cycle.levels.length > 0)
        .map((cycle) => ({
          cycle: cycle.code,
          niveaux: cycle.levels
            .map((niveau) => niveau.code)
            .filter((code) => !!code),
        }));
    }
    const contexte = this.contexte();
    const proposes = contexte?.niveauxProposes;
    return groupesNiveaux(contexte?.cycles ?? [], n => !proposes || proposes.includes(codeTarif(n)));
  });
  readonly allowedNiveaux = computed(() => this.groupesCreation().flatMap(g => g.niveaux));

  // Les anciennes classes restent consultables après un changement de cursus.
  readonly visibleNiveauFilterGroups = computed(() => {
    const visibles = new Set(this.sections().map(s => this.niveauCanonique(s.niveau)));
    if (this.utiliseCursusMalien()) {
      return CURRICULUM_ML.cycles
        .map(cycle => ({
          cycle: cycle.code,
          niveaux: cycle.levels.map(level => level.code).filter(code => visibles.has(code)),
        }))
        .filter(group => group.niveaux.length > 0);
    }
    const maliGroups = CURRICULUM_ML.cycles
      .map(cycle => ({
        cycle: cycle.code,
        niveaux: cycle.levels.map(level => level.code).filter(code => visibles.has(code)),
      }))
      .filter(group => group.niveaux.length > 0);
    const niveauxMali = new Set(maliGroups.flatMap(group => group.niveaux));
    const autresNiveaux = [...visibles].filter(niveau => !niveauxMali.has(niveau));
    return [
      ...maliGroups,
      ...groupesNiveaux(this.contexte()?.cycles ?? [], n => autresNiveaux.includes(n)),
    ];
  });

  private readonly niveauxAffiches = computed(() =>
    niveauxVisiblesSections(
      this.sections().map((section) => section.niveau),
      this.contexte()?.cycles ?? [],
      this.utiliseCursusMalien(),
      this.niveauxCurriculumMali,
    ),
  );

  readonly filterNiveau = linkedSignal({
    source: this.niveauxAffiches,
    computation: (niveaux, previous): string => {
      const selection = previous?.value ?? '';
      return niveaux.has(selection) ? selection : '';
    },
  });

  filteredSections = computed(() => {
    const n = this.filterNiveau();
    const visibles = filtrerSectionsVisibles(
      this.sections(),
      this.contexte()?.cycles ?? [],
      this.utiliseCursusMalien(),
      this.niveauxCurriculumMali,
    );
    const byNiveau = n
      ? visibles.filter((section) => this.niveauCanonique(section.niveau) === n)
      : visibles;
    return orderRows(smartFilter(byNiveau, this.searchSections(), ['nom', 'niveau', 'anneeScol']), this.triListe());
  });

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
  capacite = signal(25);

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  readonly localACompleter = signal<string | null>(null);

  // Détail section
  selectedSectionId = signal<string | null>(null);
  detailEleves = signal<{ _id: string; prenom: string; nom: string; genre: string }[]>([]);
  detailCompetences = signal<CompetenceRef[]>([]);
  detailStats = signal<PresenceStats | null>(null);
  detailLoading = signal(false);
  presenceDate = signal(new Date().toISOString().slice(0, 10));
  detailPresences = signal<PresenceRecord[]>([]);
  presencesLoading = signal(false);

  readonly serieOptions = SERIES_LYCEE;
  readonly libelleSerie = libelleSerie;

  // Enseignants / ATSEM pour affectation
  staff = signal<UtilisateurStaff[]>([]);

  enseignantNom(enseignantId: string | null): string {
    if (!enseignantId) return '—';
    const u = this.staff().find((s) => s._id === enseignantId);
    return u ? `${u.prenom ?? ''} ${u.nom ?? ''}`.trim() || u.email : '—';
  }

  niveauTarifable(niveau: NiveauSection): boolean {
    return ['maternelle', 'primaire'].includes(NIVEAU_TO_CYCLE[this.niveauCanonique(niveau)]);
  }

  isMaternelle(section: Section): boolean {
    return NIVEAU_TO_CYCLE[this.niveauCanonique(section.niveau)] === 'maternelle';
  }

  readonly accepteSerie = accepteSerie;

  cycleLabel(section: Section): string {
    return this.ts.t(
      `parametresEcole.types.${NIVEAU_TO_CYCLE[this.niveauCanonique(section.niveau)]}`,
    );
  }

  ngOnInit(): void {
    this.schoolsApi.getMonEcole().subscribe({
      next: (ecole) => {
        this.paysEcole.set(ecole.pays?.trim().toUpperCase() ?? null);
        this.ensureValidSectionLevel();
      },
      error: () => this.paysEcole.set(null),
    });
    this.chargerContexte();
    this.loadSections();
    this.utilisateursApi.list().subscribe({
      next: (data) =>
        this.staff.set(
          data.filter((u) => u.roles.some((r) => ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR'].includes(r))),
        ),
      error: () => {},
    });
  }

  chargerContexte(): void {
    this.sectionsApi.preparation().subscribe({
      next: (contexte) => {
        this.contexte.set(contexte);
        this.erreurForm.set('');
        const cible = this.allowedNiveaux().find((n) => codeTarif(n) === this.niveauDemande);
        if (cible && (!this.dossierId || this.lienDossier())) {
          this.niveau.set(cible);
          this.showForm.set(true);
        }
        this.ensureValidSectionLevel();
      },
      error: (e) =>
        this.erreurForm.set(messageErreurApi(e, 'Impossible de vérifier l’année active.')),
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
  async reconduireClasses(): Promise<void> {
    const source = this.contexte()?.anneeSource;
    if (!source || this.reconductionEnCours()) return;
    this.reconductionEnCours.set(true);
    const ok = await this.confirmSvc.confirm({
      title: 'Reprendre les classes de ' + source + ' ?',
      message: `Les classes manquantes compatibles avec la rentrée ${this.anneeScol()} seront créées sans leurs élèves. Les classes actuelles seront conservées.`,
    });
    if (!ok) {
      this.reconductionEnCours.set(false);
      return;
    }
    this.error.set(null);
    this.messageReconduction.set(null);
    this.sectionsApi
      .reconduire(source)
      .pipe(finalize(() => this.reconductionEnCours.set(false)))
      .subscribe({
        next: (bilan) => {
          this.loadSections();
          const parts = [
            `${bilan.creees.length} classe${bilan.creees.length > 1 ? 's' : ''} reconduite${bilan.creees.length > 1 ? 's' : ''} de ${bilan.depuis} vers ${bilan.vers}`,
          ];
          const horsCursus = bilan.horsCursus ?? [];
          const presentes = bilan.ignorees.length - horsCursus.length;
          if (presentes) parts.push(`${presentes} déjà présente(s)`);
          if (horsCursus.length) parts.push(`Classes hors cursus ignorées — ${horsCursus.join(', ')}`);
          if (bilan.enseignantsNonRepris.length) {
            parts.push(`titulaire à réaffecter : ${bilan.enseignantsNonRepris.join(', ')}`);
          }
          this.messageReconduction.set(parts.join(' · '));
        },
        error: (e: { error?: { message?: string } }) =>
          this.error.set(messageErreurApi(e, 'La reconduction n’a pas pu être effectuée.')),
      });
  }

  readonly direction = this.auth.currentUser()?.roles?.some(r => r === 'DIRECTEUR' || r === 'ADMIN');

  async lancerRentree(): Promise<void> {
    const annee = this.anneeScol();
    if (!annee || !this.direction || this.reconductionEnCours()) return;
    this.reconductionEnCours.set(true);
    const ok = await this.confirmSvc.confirm({
      title: 'Préparer la rentrée ' + annee + ' ?',
      message: 'Inscrire les dossiers acceptés qui remplissent les conditions puis faire passer les élèves de l’année précédente sans dossier en classe supérieure. Vérifiez les départs et redoublements avant de confirmer. Les classes manquantes seront créées.',
    });
    if (!ok) {
      this.reconductionEnCours.set(false);
      return;
    }
    this.messageReconduction.set('');
    this.sectionsApi.rentree(annee).pipe(finalize(() => this.reconductionEnCours.set(false))).subscribe({
      next: b => {
        this.messageReconduction.set([
          `${b.promus} passage(s) depuis ${b.depuis} · ${b.admissions} dossier(s) traité(s).`,
          b.creees.length ? 'Classes créées : ' + b.creees.join(', ') + '.' : '',
          b.aVerifier ? `${b.aVerifier} élève(s) à vérifier.` : '',
          b.dossiersBloques ? `${b.dossiersBloques} dossier(s) à revoir dans les inscriptions.` : '',
        ].filter(Boolean).join(' '));
        this.loadSections();
      },
      error: e => {
        this.loadSections();
        this.error.set(messageErreurApi(e, 'Rentrée interrompue. Vérifiez les affectations avant de relancer.'));
      },
    });
  }

  readonly messageReconduction = signal<string | null>(null);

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
    if (!this.contexte() || this.enregistrement() || this.loading()) return;
    this.erreurForm.set('');
    const nom = this.nom().trim();
    if (!nom) {
      this.erreurForm.set('Indiquez le nom de la classe.');
      return;
    }
    if (!Number.isInteger(this.capacite()) || this.capacite() < 1 || this.capacite() > 80) {
      this.erreurForm.set('La capacité doit être un nombre entier de 1 à 80 élèves.');
      return;
    }
    if (!this.isNiveauAllowed(this.niveau())) {
      this.erreurForm.set(this.ts.t('sectionsPage.errNiveauIncompatible'));
      return;
    }
    const niveau = this.niveau();
    const classe = {
      nom,
      niveau,
      capacite: this.capacite(),
      anneeScol: this.anneeScol(),
      ...(this.accepteSerie(niveau) && this.serie() ? { serie: this.serie() as SerieLycee } : {}),
    };
    this.enregistrement.set(true);
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('sections.creerSection'),
      message: `${nom} · ${niveau} · ${classe.anneeScol} · ${classe.capacite} places`,
    });
    if (!ok) {
      this.enregistrement.set(false);
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.sectionsApi
      .create(classe)
      .pipe(finalize(() => this.enregistrement.set(false)))
      .subscribe({
        next: (created) => {
          this.localACompleter.set(created.localACompleter ? created.localId ?? null : null);
          this.success.set(`Classe ${created.nom} créée pour ${created.anneeScol}.`);
          this.classeCreee.set(
            codeTarif(created.niveau) === this.niveauDemande ? created._id : null,
          );
          this.nom.set('');
          this.serie.set('');
          this.filterNiveau.set('');
          this.searchSections.set('');
          this.showForm.set(false);
          this.sections.update((list) =>
            [...list, created].sort(
              (a, b) => a.niveau.localeCompare(b.niveau) || a.nom.localeCompare(b.nom),
            ),
          );
        },
        error: (e) =>
          this.erreurForm.set(messageErreurApi(e, this.ts.t('sectionsPage.erreurCreer'))),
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
