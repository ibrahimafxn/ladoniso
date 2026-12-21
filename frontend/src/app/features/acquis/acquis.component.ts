import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { acquisPeriodesAnnee } from '../../shared/utils/acquis-periode';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, DecimalPipe, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../shared/utils/smart-filter';
import {
  AcquisApiService,
  Acquis,
  NiveauMaitrise,
  SyntheseSection,
  SyntheseEleveRow,
} from '../../core/services/acquis-api.service';
import {
  EvaluationsApiService,
  ClassementRow,
  Trimestre,
  TRIMESTRE_LABELS,
  mentionKey,
} from '../../core/services/evaluations-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  ReferentielApiService,
  NiveauSection,
  CompetenceRef,
} from '../../core/services/referentiel-api.service';
import {
  NIVEAU_TO_CYCLE,
  SectionsApiService,
  Section,
} from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/** Périodes propres à une année scolaire, sans collision avec la suivante. */
function acquisPeriodesPourAnnee(annee: string): { value: string; label: string }[] {
  const ranges = ['septembre à novembre', 'décembre à février', 'mars à mai'];
  return acquisPeriodesAnnee(annee).map((value, i) => ({
    value,
    label: `T${i + 1} ${annee} - ${ranges[i]}`,
  }));
}

function premierePeriodeAcquis(annee: string): string {
  return acquisPeriodesAnnee(annee)[0];
}

export interface ChildCard {
  eleve: Eleve;
  section: Section | null;
  acquisList: Acquis[];
  competences: CompetenceRef[]; // filtrées par niveau (pour stats)
  allCompetences: CompetenceRef[]; // toutes (pour lookup photo)
  photoMap: Record<string, string>; // minioPath → signed URL
  expanded: boolean;
}

/** Ligne de synthèse de classe pour le secondaire (collège / lycée). */
export interface SyntheseSecondaireRow {
  eleveId: string;
  prenom: string;
  nom: string;
  rang: ClassementRow['rang'];
  moyenne: number;
  nbNotes: number;
  evalue: boolean;
  mention: string;
}

/** Synthèse de classe orientée notes — collège / lycée. */
export interface SyntheseSecondaire {
  rows: SyntheseSecondaireRow[];
  effectif: number; // élèves de la classe
  nbEvalues: number; // élèves ayant au moins une note
  moyenneClasse: number; // moyenne des moyennes des élèves évalués
  tauxReussite: number; // % d'élèves évalués avec moyenne ≥ 10
  meilleure: number;
  plusBasse: number;
}

@Component({
  selector: 'app-acquis',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, DecimalPipe, RouterLink, PaginationComponent, ActionButtonDirective],
  templateUrl: './acquis.component.html',
  styleUrls: ['./acquis.component.scss'],
})
export class AcquisComponent implements OnInit {
  private acquisApi = inject(AcquisApiService);
  private evaluationsApi = inject(EvaluationsApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private confirmSvc = inject(ConfirmService);
  private elevesApi = inject(ElevesApiService);
  private referentielApi = inject(ReferentielApiService);
  private sectionsApi = inject(SectionsApiService);

  private anneeActive = inject(AnneeScolaireActiveService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  /** Année scolaire courante (config école, repli contexte) — pilote les périodes. */
  readonly anneeScolaire = signal(this.anneeActive.fallback());
  /** Options de période recalculées quand l'année courante est résolue. */
  readonly acquisPeriodesOptions = computed(() => acquisPeriodesPourAnnee(this.anneeScolaire()));
  readonly currentUserId = this.auth.currentUser()?.userId ?? '';
  readonly isParent = computed(
    () =>
      this.auth.hasRole('PARENT') &&
      !this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR'),
  );
  readonly isEnseignantOnly = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR') &&
      !this.auth.hasRole('ADMIN'),
  );

  // Vue staff
  selectedEleveId = signal('');
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  acquisList = signal<Acquis[]>([]);
  sectionCompetences = signal<CompetenceRef[]>([]);
  allCompetencesStaff = signal<CompetenceRef[]>([]); // toutes niveaux, pour photos

  // Vue parent
  childCards = signal<ChildCard[]>([]);

  statsSection = computed(() => {
    const referentiel = this.sectionCompetences();
    const acquis = this.acquisList();
    if (referentiel.length === 0) return null;
    return this.computeStats(acquis, referentiel);
  });
  selectedEleve = computed(
    () => this.eleves().find((e) => e._id === this.selectedEleveId()) ?? null,
  );
  selectedSection = computed(() => {
    const eleve = this.selectedEleve();
    return eleve?.sectionId
      ? (this.sections().find((s) => s._id === eleve.sectionId) ?? null)
      : null;
  });
  isSelectedSecondary = computed(() => this.isSecondarySection(this.selectedSection()));

  visibleAcquisEleves = computed(() => {
    const all = this.eleves();
    const scoped = all.filter((e) => {
      const section = e.sectionId ? this.sections().find((s) => s._id === e.sectionId) : null;
      return section ? this.isAcquisSection(section) : false;
    });
    return scoped.sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`));
  });

  photoUrls = signal<Record<string, string>>({});
  lightboxUrl = signal<string | null>(null);

  acquisPeriode = signal<string>(premierePeriodeAcquis(this.anneeActive.fallback()));
  loading = signal(false);
  exportingPdf = signal(false);
  exportingPdfId = signal<string | null>(null);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  editingId = signal<string | null>(null);
  refNiveau = signal<NiveauSection>('PS');
  applyLoading = signal(false);

  // Recherche + pagination sur la liste des acquis (vue staff)
  searchAcquis = signal('');
  filterNiveauAcquis = signal<NiveauMaitrise | ''>('');
  acquisPage = signal(1);
  readonly ACQUIS_PAGE_SIZE = 15;

  acquisFiltered = computed(() => {
    const n = this.filterNiveauAcquis();
    const byNiveau = n ? this.acquisList().filter((a) => a.niveau === n) : this.acquisList();
    return smartFilter(byNiveau, this.searchAcquis(), ['competence']);
  });
  acquisPaged = computed(() =>
    paginate(this.acquisFiltered(), this.acquisPage(), this.ACQUIS_PAGE_SIZE),
  );

  onSearchAcquis(q: string): void {
    this.searchAcquis.set(q);
    this.acquisPage.set(1);
  }
  onNiveauFilter(n: string): void {
    this.filterNiveauAcquis.set(n as NiveauMaitrise | '');
    this.acquisPage.set(1);
  }

  // Onglet synthèse
  activeTab = signal<'eleve' | 'synthese'>('eleve');
  synthSection = signal<SyntheseSection | null>(null);
  synthSecondaire = signal<SyntheseSecondaire | null>(null);
  synthSectionId = signal('');
  synthAcquisPeriode = signal<string>(premierePeriodeAcquis(this.anneeActive.fallback()));
  synthAnneeScol = signal(this.anneeActive.fallback());
  synthTrimestre = signal<Trimestre>('T1');
  synthLoading = signal(false);
  synthSortField = signal<keyof SyntheseEleveRow>('nom');
  synthSortAsc = signal(true);

  readonly trimestreOptions: Trimestre[] = ['T1', 'T2', 'T3'];
  trimestreLabel(t: Trimestre): string {
    const key = `trimestres.${t}`;
    const label = this.ts.t(key);
    return label === key ? TRIMESTRE_LABELS[t] : label;
  }

  synthRows = computed(() => {
    const rows = [...(this.synthSection()?.eleves ?? [])];
    const field = this.synthSortField();
    const asc = this.synthSortAsc() ? 1 : -1;
    return rows.sort((a, b) => {
      const va = a[field] ?? 0;
      const vb = b[field] ?? 0;
      if (typeof va === 'string') return (va as string).localeCompare(vb as string) * asc;
      return ((va as number) - (vb as number)) * asc;
    });
  });

  /** Classe sélectionnée dans l'onglet synthèse (null = « toutes les sections »). */
  synthSelectedSection = computed(
    () => this.sections().find((s) => s._id === this.synthSectionId()) ?? null,
  );
  /** Vrai si la classe sélectionnée relève du secondaire (collège / lycée). */
  isSynthSecondary = computed(() => this.isSecondarySection(this.synthSelectedSection()));
  /** Vrai si l'établissement ne comporte que des classes du secondaire. */
  allSectionsSecondary = computed(() =>
    (() => {
      const all = this.sections();
      const scoped =
        this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')
          ? all
          : all.filter((s) => s.enseignantId === this.currentUserId);
      const visible = scoped.filter((s) => this.isAcquisSection(s));
      return visible.length > 0 && visible.every((s) => this.isSecondarySection(s));
    })(),
  );

  visibleAcquisSections = computed(() => {
    const all = this.sections();
    const scoped =
      this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')
        ? all
        : all.filter((s) => s.enseignantId === this.currentUserId);
    return scoped.filter((s) => this.isAcquisSection(s));
  });

  readonly niveauxSection: NiveauSection[] = ['TPS', 'PS', 'MS', 'GS'];
  readonly niveauOptions: NiveauMaitrise[] = ['non_evalue', 'en_cours', 'acquis'];
  niveauLabel(n: NiveauMaitrise): string {
    return this.ts.t(`bulletin.niveaux.${n}`);
  }

  readonly AVATAR_COLORS = ['#1565c0', '#2e7d32', '#6a1b9a', '#e65100', '#00838f', '#c62828'];

  ngOnInit(): void {
    // L'année ACTIVE configurée fait foi (ex. 2026-2027 après clôture) :
    // les sélecteurs de période sont recalés dessus avant tout usage.
    this.anneeActive.resolve().subscribe((annee) => {
      if (annee !== this.anneeScolaire()) {
        this.anneeScolaire.set(annee);
        this.acquisPeriode.set(premierePeriodeAcquis(annee));
        this.synthAcquisPeriode.set(premierePeriodeAcquis(annee));
        this.synthAnneeScol.set(annee);
      }
    });
    this.loadEleves();
  }

  loadEleves(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId).pipe(catchError(() => of<Section[]>([]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections }) => {
          // Un enseignant ne voit que sa section et ses élèves
          if (this.isEnseignantOnly()) {
            const mySections = sections.filter((s) => s.enseignantId === this.currentUserId);
            const mySectionIds = new Set(mySections.map((s) => s._id));
            this.sections.set(mySections);
            this.eleves.set(eleves.filter((e) => e.sectionId && mySectionIds.has(e.sectionId)));
            if (mySections.length > 0) {
              this.synthSectionId.set(mySections[0]._id);
            }
          } else {
            this.eleves.set(eleves);
            this.sections.set(sections);
            // Établissement 100 % secondaire : la synthèse de classe se fait
            // par classe (pas d'agrégat « toutes sections ») → pré-sélection.
            const visibleSections = this.visibleAcquisSections();
            const currentSynth = visibleSections.find((s) => s._id === this.synthSectionId());
            const firstVisibleSection = currentSynth ?? visibleSections[0] ?? null;
            this.synthSectionId.set(firstVisibleSection?._id ?? '');
          }
          if (!this.isParent()) {
            const visibleAcquisEleves = this.visibleAcquisEleves();
            const currentSelected = visibleAcquisEleves.find(
              (e) => e._id === this.selectedEleveId(),
            );
            const firstAcquisEleve = currentSelected ?? visibleAcquisEleves[0];
            if (firstAcquisEleve) {
              this.selectEleve(firstAcquisEleve._id);
            } else {
              this.selectedEleveId.set('');
            }
          }
          if (this.isParent()) {
            this.loadChildCards(eleves, sections);
          }
        },
        error: () => this.error.set(this.ts.t('presences.erreurEleves')),
      });
  }

  private loadChildCards(eleves: Eleve[], sections: Section[]): void {
    // Côté parent, on ne montre que les enfants en classe de maternelle :
    // les acquis ne concernent pas le primaire/collège/lycée.
    const maternelleEleves = eleves.filter((e) => {
      if (!e.sectionId) return false;
      const section = sections.find((s) => s._id === e.sectionId);
      return section ? NIVEAU_TO_CYCLE[section.niveau] === 'maternelle' : false;
    });
    if (maternelleEleves.length === 0) {
      this.childCards.set([]);
      return;
    }
    eleves = maternelleEleves;
    this.loading.set(true);

    // 1. Charger toutes les compétences (tous niveaux) pour matcher les photos
    this.referentielApi
      .getAll(this.ecoleId)
      .pipe(
        catchError(() => of<CompetenceRef[]>([])),
        switchMap((allCompetences) => {
          // 2. Résoudre les URLs de toutes les photos avant de créer les cards
          const photoEntries = allCompetences.flatMap((c) =>
            (c.photos ?? []).map((p) => ({ refId: c._id, path: p })),
          );
          const urlRequests$ =
            photoEntries.length > 0
              ? forkJoin(
                  photoEntries.map(({ refId, path }) =>
                    this.referentielApi.getPhotoUrl(refId, path).pipe(
                      map((r) => ({ path, url: r.url })),
                      catchError(() => of({ path, url: '' })),
                    ),
                  ),
                )
              : of<Array<{ path: string; url: string }>>([]);

          return urlRequests$.pipe(
            switchMap((urlResults) => {
              // 3. Construire photoMap : minioPath → URL
              const photoMap: Record<string, string> = {};
              for (const { path, url } of urlResults) {
                if (url) photoMap[path] = url;
              }
              // 4. Charger les acquis de chaque enfant et créer les cards
              const cardRequests = eleves.map((eleve) => {
                const section = eleve.sectionId
                  ? (sections.find((s) => s._id === eleve.sectionId) ?? null)
                  : null;
                return this.acquisApi.getByEleve(eleve._id).pipe(
                  catchError(() => of<Acquis[]>([])),
                  map(
                    (acquisList): ChildCard => ({
                      eleve,
                      section,
                      acquisList,
                      competences: section
                        ? allCompetences.filter((c) => c.niveau === section.niveau)
                        : allCompetences,
                      allCompetences,
                      photoMap,
                      expanded: eleves.length === 1,
                    }),
                  ),
                );
              });
              return forkJoin(cardRequests);
            }),
          );
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (cards) => this.childCards.set(cards),
        error: () => this.error.set(this.ts.t('acquis.erreurDonnees')),
      });
  }

  computeStats(acquis: Acquis[], competences: CompetenceRef[]) {
    const total = competences.length;
    const acquisCount = acquis.filter((a) => a.niveau === 'acquis').length;
    const enCoursCount = acquis.filter((a) => a.niveau === 'en_cours').length;
    const nonEvalue = acquis.filter((a) => a.niveau === 'non_evalue').length;
    const nonSaisi = Math.max(0, total - acquis.length);
    const pct = total > 0 ? Math.round((acquisCount / total) * 100) : 0;
    return { total, acquis: acquisCount, enCours: enCoursCount, nonEvalue, nonSaisi, pct };
  }

  /** Résout les URLs des photos de compétences depuis MinIO/R2 */
  private resolvePhotos(competences: CompetenceRef[]): void {
    for (const c of competences) {
      for (const p of c.photos ?? []) {
        if (this.photoUrls()[p]) continue;
        this.referentielApi.getPhotoUrl(c._id, p).subscribe((res) => {
          this.photoUrls.update((m) => ({ ...m, [p]: res.url }));
        });
      }
    }
  }

  /** Retourne les URLs résolues des photos d'une compétence (par libelle) */
  competencePhotos(
    competences: CompetenceRef[],
    libelle: string,
    photoMap: Record<string, string>,
  ): string[] {
    // Chercher dans toutes les compétences passées (évite les exclusions par niveau)
    const ref = competences.find((c) => c.libelle === libelle);
    return (ref?.photos ?? []).map((p) => photoMap[p]).filter(Boolean) as string[];
  }

  toggleCard(index: number): void {
    this.childCards.update((cards) =>
      cards.map((c, i) => (i === index ? { ...c, expanded: !c.expanded } : c)),
    );
  }

  avatarColor(eleve: Eleve): string {
    return this.AVATAR_COLORS[(eleve.prenom.charCodeAt(0) ?? 0) % this.AVATAR_COLORS.length];
  }

  initiales(eleve: Eleve): string {
    return (eleve.prenom[0] ?? '') + (eleve.nom[0] ?? '');
  }

  age(dateNaissance: string): string {
    const diff = Date.now() - new Date(dateNaissance).getTime();
    const ans = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
    return `${ans} ans`;
  }

  sectionLabel(eleve: Eleve): string {
    if (!eleve.sectionId) return '';
    const s = this.sections().find((sec) => sec._id === eleve.sectionId);
    return s ? s.nom : '';
  }

  cycleLabel(section: Section | null): string {
    if (!section) return this.ts.t('acquis.cycleNonDefini');
    return this.ts.t(`parametresEcole.types.${NIVEAU_TO_CYCLE[section.niveau]}`);
  }

  isSecondarySection(section: Section | null): boolean {
    if (!section) return false;
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    return cycle === 'college' || cycle === 'lycee';
  }

  /**
   * Détermine si une section relève du suivi par « acquis ».
   * Les acquis sont une évaluation par compétences propre à la maternelle (TPS → GS).
   * Les autres cycles (primaire / collège / lycée) sont évalués par notes/20
   * via le bulletin trimestriel — ils n'apparaissent pas sur cette page.
   */
  private isAcquisSection(section: Section): boolean {
    return NIVEAU_TO_CYCLE[section.niveau] === 'maternelle';
  }

  loadAcquis(): void {
    const id = this.selectedEleveId();
    if (!id) return;
    this.loading.set(true);
    this.error.set(null);
    const periode = this.acquisPeriode() || undefined;
    this.acquisApi
      .getByEleve(id, periode)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.acquisList.set(data),
        error: () => this.error.set('Impossible de charger les acquis.'),
      });
  }

  selectEleve(eleveId: string): void {
    const eleve = this.eleves().find((e) => e._id === eleveId);
    const section = eleve?.sectionId
      ? this.sections().find((s) => s._id === eleve.sectionId)
      : null;
    if (!eleve || !section || !this.isAcquisSection(section)) {
      this.selectedEleveId.set('');
      this.sectionCompetences.set([]);
      this.acquisList.set([]);
      return;
    }
    this.selectedEleveId.set(eleveId);
    this.sectionCompetences.set([]);
    this.loadAcquis();
    // Charger toutes les compétences (tous niveaux) pour les photos
    this.referentielApi.getAll(this.ecoleId).subscribe({
      next: (comps) => {
        const filtered = section ? comps.filter((c) => c.niveau === section.niveau) : comps;
        this.sectionCompetences.set(filtered);
        this.allCompetencesStaff.set(comps);
        this.resolvePhotos(comps);
      },
      error: () => {},
    });
  }

  /** Change la classe de l'onglet synthèse et invalide les résultats affichés. */
  onSynthSectionChange(sectionId: string): void {
    this.synthSectionId.set(sectionId);
    this.synthSection.set(null);
    this.synthSecondaire.set(null);
  }

  loadSynthese(): void {
    // Collège / lycée → synthèse orientée notes ; sinon synthèse de compétences.
    if (this.isSynthSecondary()) {
      this.loadSyntheseSecondaire();
      return;
    }
    this.synthSecondaire.set(null);
    this.synthLoading.set(true);
    this.synthSection.set(null);
    this.error.set(null);
    const periode = this.isSynthSecondary() ? this.synthAnneeScol() : this.synthAcquisPeriode();
    this.acquisApi
      .getSyntheseSection(this.ecoleId, periode, this.synthSectionId() || undefined)
      .pipe(finalize(() => this.synthLoading.set(false)))
      .subscribe({
        next: (data) => this.synthSection.set(data),
        error: () => this.error.set(this.ts.t('acquis.erreurSynthese')),
      });
  }

  /**
   * Synthèse de classe pour le secondaire : moyennes générales, rangs et
   * indicateurs de réussite, à partir du classement trimestriel des notes.
   */
  loadSyntheseSecondaire(): void {
    const sectionId = this.synthSectionId();
    if (!sectionId) {
      this.error.set(this.ts.t('acquis.errSelectionnerClasse'));
      return;
    }
    this.synthSection.set(null);
    this.synthSecondaire.set(null);
    this.synthLoading.set(true);
    this.error.set(null);
    this.evaluationsApi
      .classement(sectionId, this.synthAnneeScol(), this.synthTrimestre())
      .pipe(finalize(() => this.synthLoading.set(false)))
      .subscribe({
        next: (rows) => this.synthSecondaire.set(this.buildSyntheseSecondaire(rows)),
        error: () => this.error.set(this.ts.t('acquis.erreurSyntheseClasse')),
      });
  }

  /** Agrège le classement en lignes nominatives + indicateurs de classe. */
  private buildSyntheseSecondaire(rows: ClassementRow[]): SyntheseSecondaire {
    const elevesMap = new Map(this.eleves().map((e) => [e._id, e]));
    const mapped: SyntheseSecondaireRow[] = rows.map((row) => {
      const eleve = elevesMap.get(row.eleveId);
      const nbNotes = row.nbNotes ?? 0;
      const evalue = nbNotes > 0;
      return {
        eleveId: row.eleveId,
        prenom: eleve?.prenom ?? '—',
        nom: eleve?.nom ?? '',
        rang: row.rang,
        moyenne: row.moyenne,
        nbNotes,
        evalue,
        mention: evalue ? this.ts.t(`mentions20.${mentionKey(row.moyenne)}`) : '—',
      };
    });

    // Les indicateurs ne portent que sur les élèves réellement notés.
    const evalues = mapped.filter((r) => r.evalue);
    const moyennes = evalues.map((r) => r.moyenne);
    const somme = moyennes.reduce((acc, m) => acc + m, 0);
    const reussite = evalues.filter((r) => r.moyenne >= 10).length;

    return {
      rows: mapped,
      effectif: mapped.length,
      nbEvalues: evalues.length,
      moyenneClasse: moyennes.length ? Math.round((somme / moyennes.length) * 100) / 100 : 0,
      tauxReussite: evalues.length ? Math.round((reussite / evalues.length) * 100) : 0,
      meilleure: moyennes.length ? Math.max(...moyennes) : 0,
      plusBasse: moyennes.length ? Math.min(...moyennes) : 0,
    };
  }

  sortSynthese(field: keyof SyntheseEleveRow): void {
    if (this.synthSortField() === field) {
      this.synthSortAsc.update((v) => !v);
    } else {
      this.synthSortField.set(field);
      this.synthSortAsc.set(true);
    }
  }

  sectionNom(sectionId: string | null): string {
    if (!sectionId) return '—';
    return this.sections().find((s) => s._id === sectionId)?.nom ?? '—';
  }

  startEditNiveau(acquis: Acquis): void {
    if (!/^\d{4}-\d{4}-T[123]$/.test(acquis.periode)) return;
    this.editingId.set(acquis._id);
  }

  async saveNiveau(acquis: Acquis, niveau: NiveauMaitrise): Promise<void> {
    if (!/^\d{4}-\d{4}-T[123]$/.test(acquis.periode)) return;
    if (niveau === acquis.niveau) {
      this.editingId.set(null);
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: 'Modifier le niveau',
      message: `${this.ts.t('acquis.confirmPasser')} "${acquis.competence}" ${this.ts.t('acquis.de')} ${this.niveauLabel(acquis.niveau)} ${this.ts.t('acquis.a')} ${this.niveauLabel(niveau)} ?`,
    });
    if (!ok) return;
    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);
    this.acquisApi
      .upsert({
        eleveId: this.selectedEleveId(),
        competence: acquis.competence,
        domaine: acquis.domaine ?? undefined,
        niveau,
        periode: acquis.periode,
        ecoleId: this.ecoleId,
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.editingId.set(null);
          this.success.set(this.ts.t('acquis.succesNiveau'));
          this.loadAcquis();
        },
        error: () => this.error.set('Impossible de modifier le niveau.'),
      });
  }

  async deleteAcquis(acquis: Acquis): Promise<void> {
    if (this.acquisPeriode() === 'legacy') return;
    const eleve = this.eleves().find((e) => e._id === this.selectedEleveId());
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('acquis.supprimerTitre'),
      message: `Supprimer "${acquis.competence}" du dossier de ${eleve?.prenom ?? ''} ?`,
      confirmLabel: this.ts.t('common.supprimer'),
      type: 'danger',
    });
    if (!ok) return;
    this.loading.set(true);
    this.error.set(null);
    this.acquisApi
      .delete(acquis._id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('acquis.supprime'));
          this.loadAcquis();
        },
        error: () => this.error.set(this.ts.t('acquis.erreurSuppression')),
      });
  }

  async applyReferentiel(): Promise<void> {
    if (this.acquisPeriode() === 'legacy') return;
    const eleveId = this.selectedEleveId();
    if (!eleveId) return;
    const niveau = this.refNiveau();
    const eleve = this.eleves().find((e) => e._id === eleveId);
    const nom = eleve ? `${eleve.prenom} ${eleve.nom}` : eleveId;
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('acquis.appliquerReferentiel'),
      message: `${this.ts.t('acquis.confirmReferentiel1')} ${niveau} ${this.ts.t('acquis.confirmReferentiel2')} ${nom} ${this.ts.t('acquis.confirmReferentiel3')} ${this.acquisPeriode()} ?`,
    });
    if (!ok) return;
    this.applyLoading.set(true);
    this.error.set(null);
    this.success.set(null);
    this.referentielApi
      .apply({ ecoleId: this.ecoleId, eleveId, niveau, periode: this.acquisPeriode() })
      .pipe(finalize(() => this.applyLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.success.set(`${res.inserted} compétence(s) ajoutée(s) sur ${res.total}.`);
          this.loadAcquis();
        },
        error: () => this.error.set(this.ts.t('acquis.erreurReferentiel')),
      });
  }

  exportAcquisPdfParent(eleveId: string, prenom: string, nom: string): void {
    this.exportingPdfId.set(eleveId);
    this.elevesApi
      .exportAcquisPdf(eleveId)
      .pipe(finalize(() => this.exportingPdfId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `acquis-${prenom}-${nom}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => this.error.set(this.ts.t('acquis.erreurExport')),
      });
  }

  exportAcquisPdf(): void {
    const eleveId = this.selectedEleveId();
    if (!eleveId) return;
    this.exportingPdf.set(true);
    const eleve = this.eleves().find((e) => e._id === eleveId);
    this.elevesApi
      .exportAcquisPdf(eleveId, this.acquisPeriode() || undefined)
      .pipe(finalize(() => this.exportingPdf.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          const name = eleve ? `${eleve.prenom}-${eleve.nom}` : eleveId;
          a.download = `acquis-${name}-${this.acquisPeriode() || 'tous'}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => this.error.set(this.ts.t('acquis.erreurExport')),
      });
  }
}
