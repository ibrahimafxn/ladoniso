import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { estEcoleIvoirienne } from '../../shared/utils/entete-officielle';
import { niveauSectionCanonique } from '../../shared/utils/sections-visibles';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { ClassPickerComponent } from '../../shared/class-picker/class-picker.component';
import { createClassRoster } from '../../core/services/class-roster';
import { PeriodPickerComponent, termLabel } from '../../shared/period-picker/period-picker.component';
import { Component, computed, inject, OnInit, signal, viewChild, ElementRef } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, finalize, forkJoin, type Observable } from 'rxjs';
import {
  ProgrammeCours,
  EvaluationsApiService,
  Evaluation,
  TypeEvaluation,
  Trimestre,
  TYPE_EVAL_LABELS,
} from '../../core/services/evaluations-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  SectionsApiService,
  Section,
  NIVEAU_TO_CYCLE,
} from '../../core/services/sections-api.service';
import {
  MatiereProgramme,
  ReferentielCiApiService,
} from '../../core/services/referentiel-ci-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { formatDateNumerique } from '../../shared/utils/date-format';
import { ConfirmService } from '../../core/services/confirm.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Module Évaluations — saisie de notes (système ivoirien /20, par trimestre).
 * Réservé ENSEIGNANT / DIRECTEUR / ADMIN.
 */
@Component({
  selector: 'app-evaluations',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, ModuleBannerComponent, ClassPickerComponent, PeriodPickerComponent, CommonModule, FormsModule, DecimalPipe, RouterLink, ActionButtonDirective],
  templateUrl: './evaluations.component.html',
  styleUrls: ['./evaluations.component.scss'],
})
export class EvaluationsComponent implements OnInit {
  readonly triEvaluationsValeurs = { sur20: (ev: Evaluation) => this.noteSur20(ev) };

  readonly ts = inject(TranslationService);

  private api = inject(EvaluationsApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private refCiApi = inject(ReferentielCiApiService);
  private confirm = inject(ConfirmService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly auth = inject(AuthService);
  readonly profilCI = () => estEcoleIvoirienne(this.auth.currentUser());
  private readonly alphaSorter = new Intl.Collator('fr', {
    sensitivity: 'base',
    ignorePunctuation: true,
  });

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly niveauDemande = signal<string | null>(null);
  readonly mali = this.auth.currentUser()?.ecolePays === 'ML';
  readonly programme = signal<ProgrammeCours | null>(null);
  readonly coursClasse = computed(() => this.programme()?.cours.filter(c => c.sectionId === this.selectedSection()) ?? []);
  readonly niveau = computed(() => this.sections().find(s => s._id === this.selectedSection())?.niveau);
  readonly currentUserId = this.auth.currentUser()?.userId ?? '';

  readonly canEdit = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN'),
  );

  /** Seul le directeur/admin peut clôturer ou rouvrir un trimestre. */
  readonly canGererCloture = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );

  /** Trimestre courant clôturé : plus aucune saisie/correction possible. */
  periodeCloturee = signal(false);
  cloturePending = signal(false);

  // Référentiels
  sections = signal<Section[]>([]);
  eleves = signal<Eleve[]>([]);

  /** Matières disponibles pour la section courante (résolues école → catalogue). */
  matieresDisponibles = signal<MatiereProgramme[]>([]);
  sourceMatieres = signal<'ecole' | 'catalogue' | null>(null);

  // Filtres
  selectedSection = signal('');
  selectedTrimestre = signal<Trimestre>('T1');
  anneeScol = signal(currentSchoolYearForContext(this.auth.currentUser()));

  // Données
  evaluations = signal<Evaluation[]>([]);
  selectedEleve = signal<string>('');

  // UI
  loading = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  showForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly statutDisponible = signal(false);
  private requeteMatieres?: Subscription;
  private canWriteGrade(pupil: string): boolean {
    return !!pupil && this.canEdit() && !this.saving() && this.statutDisponible() &&
      !this.periodeCloturee() && pupil === this.roster.validPupil(this.selectedEleve());
  }

  editEvaluation(ev: Evaluation): void {
    if (!this.canWriteGrade(ev.eleveId)) return;
    const { eleveId, matiere, type, note, bareme, coefficient, commentaire } = ev;
    this.form.set({
      eleveId,
      matiere,
      type,
      note,
      bareme,
      coefficient,
      commentaire: commentaire ?? '',
    });
    this.editingId.set(ev._id);
    this.showForm.set(true);
    this.error.set(null);
    this.success.set(null);
  }

  // Formulaire saisie
  form = signal<{
    eleveId: string;
    matiere: string;
    type: TypeEvaluation;
    note: number | null;
    bareme: number;
    coefficient: number;
    commentaire: string;
  }>({
    eleveId: '',
    matiere: '',
    type: 'devoir',
    note: null,
    bareme: 20,
    coefficient: 1,
    commentaire: '',
  });

  readonly types: TypeEvaluation[] = [
    'interrogation',
    'devoir',
    'composition',
    'participation',
    'examen_blanc',
    'exercice',
    'examen',
  ];
  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  trimestreLabel(t: Trimestre): string {
    return termLabel(this.ts, t);
  }

  typeLabel(t: TypeEvaluation): string {
    return this.tOr(`typesEval.${t}`, TYPE_EVAL_LABELS[t]);
  }

  genreLabel(e: Eleve): string {
    return this.tOr(`eleveDetail.genres.${this.genreClasse(e)}`, e.genre);
  }

  private readonly roster = createClassRoster({
    auth: this.auth,
    assignedCourses: computed(() => this.mali
      ? new Set(this.programme()?.cours.map(c => c.sectionId)) : null),
    school: this.ecoleId,
    year: this.anneeScol,
    sections: this.sections,
    pupils: this.eleves,
    selected: this.selectedSection,
    compare: (a, b) => this.compareEleves(a, b),
  });
  readonly teacherView = this.roster.teacherView;
  readonly visibleSections = this.roster.visibleSections;
  readonly elevesSection = this.roster.currentPupils;
  readonly eleveLabel = this.roster.pupilLabel;

  /** Homonymes stricts prénom + nom dans la classe courante. */
  homonymeKeys = computed(() => {
    const counts = new Map<string, number>();
    for (const e of this.elevesSection()) {
      const key = this.eleveIdentityKey(e);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, count]) => count > 1)
        .map(([key]) => key),
    );
  });

  /** Évaluations regroupées par matière pour la section + trimestre courant. */
  parMatiere = computed(() => {
    const groupes = new Map<string, Evaluation[]>();
    for (const e of this.evaluations()) {
      if (!groupes.has(e.matiere)) groupes.set(e.matiere, []);
      groupes.get(e.matiere)!.push(e);
    }
    return Array.from(groupes.entries())
      .map(([matiere, evals]) => ({
        matiere,
        evals: evals.sort((a, b) => +new Date(b.dateEval) - +new Date(a.dateEval)),
      }))
      .sort((a, b) => a.matiere.localeCompare(b.matiere));
  });

  ngOnInit(): void {
    if (this.mali && this.canGererCloture() && this.params.get('ajoutMatiere') === '1') {
      this.niveauDemande.set(this.params.get('niveau'));
    }
    this.anneeActive.resolve().subscribe((code) => {
      this.anneeScol.set(code);
      this.loadStatutPeriode();
      this.loadReferentiels();
    });
  }

  private requeteNotes?: Subscription;
  private requeteStatut?: Subscription;
  private requeteClasses?: Subscription;

  changerAnnee(annee: string): void {
    if (!annee.trim() || annee.trim() === this.anneeScol()) return;
    this.sections.set([]);
    this.eleves.set([]);
    this.anneeScol.set(annee.trim());
    this.onSectionChange('');
    this.loadStatutPeriode();
    this.loadReferentiels();
  }

  loadStatutPeriode(): void {
    this.requeteStatut?.unsubscribe();
    this.statutDisponible.set(false);
    this.requeteStatut = this.api
      .statutPeriode(this.anneeScol(), this.selectedTrimestre())
      .subscribe({
        next: (statut) => {
          this.periodeCloturee.set(statut.cloturee);
          this.statutDisponible.set(true);
        },
        error: () =>
          this.error.set('Statut du trimestre indisponible. Réessayez avant de saisir une note.'),
      });
  }

  async toggleCloturePeriode(): Promise<void> {
    if (!this.canGererCloture() || !this.statutDisponible() || this.cloturePending()) return;
    const annee = this.anneeScol(),
      trimestre = this.selectedTrimestre(),
      fermer = !this.periodeCloturee();
    if (!this.periodeCloturee()) {
      const ok = await this.confirm.confirm({
        title: this.tOr('evaluations.cloturerTrimestre', 'Clôturer le trimestre'),
        message: this.tOr(
          'evaluations.confirmCloture',
          "Clôturer ce trimestre bloquera la saisie et la correction des notes pour TOUS les enseignants de l'école, jusqu'à réouverture. Confirmer ?",
        ),
        type: 'danger',
      });
      if (!ok) return;
    }
    if (annee !== this.anneeScol() || trimestre !== this.selectedTrimestre()) return;
    this.cloturePending.set(true);
    this.error.set(null);
    const action$: Observable<unknown> = this.periodeCloturee()
      ? this.api.rouvrirPeriode(this.anneeScol(), this.selectedTrimestre())
      : this.api.cloturerPeriode(this.anneeScol(), this.selectedTrimestre());
    action$.pipe(finalize(() => this.cloturePending.set(false))).subscribe({
      next: () => {
        if (annee !== this.anneeScol() || trimestre !== this.selectedTrimestre()) return;
        this.periodeCloturee.set(fermer);
        if (fermer) this.closeForm();
        this.success.set(
          this.periodeCloturee()
            ? this.tOr(
                'evaluations.trimestreCloture',
                'Trimestre clôturé : les notes ne sont plus modifiables.',
              )
            : this.tOr(
                'evaluations.trimestreRouvert',
                'Trimestre rouvert : la saisie des notes est de nouveau possible.',
              ),
        );
      },
      error: () =>
        this.error.set(
          this.tOr('evaluations.erreurCloture', 'Impossible de modifier le statut du trimestre.'),
        ),
    });
  }

  private loadReferentiels(): void {
    this.requeteClasses?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    if (this.mali) {
      this.programme.set(null);
      this.requeteClasses = this.api.programme(this.anneeScol())
        .pipe(finalize(() => this.loading.set(false))).subscribe({
          next: data => {
            this.programme.set(data);
            const niveau = this.niveauDemande();
            const classes = niveau ? data.sections.filter(s => niveauSectionCanonique(s.niveau) === niveau) : data.sections;
            this.sections.set(classes);
            this.eleves.set(data.eleves);
            this.onSectionChange(niveau && classes.length > 1 && !this.selectedSection()
              ? '' : this.roster.initialClass());
          },
          error: () => this.error.set('Impossible de charger les cours de cette année.'),
        });
      return;
    }
    this.requeteClasses = forkJoin({
      sections: this.sectionsApi.getByEcole(this.ecoleId, this.anneeScol()),
      eleves: this.elevesApi.getEleves(this.ecoleId),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ sections, eleves }) => {
          this.sections.set(sections);
          this.eleves.set(eleves);
          const first = this.roster.initialClass();
          if (first !== this.selectedSection()) this.onSectionChange(first);
        },
        error: () => this.error.set(this.ts.t('evaluations.erreurSections')),
      });
  }

  afficherToutesLesClasses() {
    this.niveauDemande.set(null);
    this.sections.set(this.programme()?.sections ?? []);
    this.onSectionChange('');
  }

  readonly maternelle = computed(() => {
    const section = this.roster.currentClass();
    return !!section && NIVEAU_TO_CYCLE[section.niveau] === 'maternelle';
  });

  onSectionChange(sid: string): void {
    this.requeteNotes?.unsubscribe();
    this.closeForm();
    this.choisirCours('');
    this.selectedSection.set(this.roster.validClass(sid));
    this.selectedEleve.set('');
    this.evaluations.set([]);
    this.loadMatieresForSection();
  }


  private loadMatieresForSection(): void {
    this.requeteMatieres?.unsubscribe();
    const section = this.roster.currentClass();
    if (this.mali) {
      this.sourceMatieres.set('ecole');
      this.matieresDisponibles.set(this.coursClasse().map(c => ({
        code: c._id, libelle: c.libelle, coefficient: c.coefficient, obligatoire: true,
      })));
      return;
    }
    if (!section || this.maternelle()) {
      this.matieresDisponibles.set([]);
      this.sourceMatieres.set(null);
      return;
    }
    this.matieresDisponibles.set([]);
    this.requeteMatieres = this.refCiApi
      .resolveMatieres(section.niveau, section.serie ?? null)
      .subscribe({
        next: (res) => {
          this.matieresDisponibles.set(res.matieres);
          this.sourceMatieres.set(res.source);
        },
        error: () => {
          this.matieresDisponibles.set([]);
          this.sourceMatieres.set(null);
        },
      });
  }

  /** Auto-remplit le coefficient quand l'utilisateur choisit une matière. */
  codeMatiere(): string {
    return this.matieresDisponibles().find((m) => m.libelle === this.form().matiere)?.code ?? '';
  }
  onMatiereChange(code: string): void {
    const m = this.matieresDisponibles().find((mat) => mat.code === code);
    this.form.update((f) => ({
      ...f,
      matiere: m?.libelle ?? code,
      coefficient: m?.coefficient ?? f.coefficient,
    }));
  }

  onTrimestreChange(t: Trimestre): void {
    this.closeForm();
    this.selectedTrimestre.set(t);
    this.loadStatutPeriode();
    if (this.selectedEleve()) this.loadEvaluations();
  }

  selectEleve(eleveId: string): void {
    this.closeForm();
    this.selectedEleve.set(this.roster.validPupil(eleveId));
    this.loadEvaluations();
  }

  private loadEvaluations(): void {
    this.requeteNotes?.unsubscribe();
    this.evaluations.set([]);
    const eleveId = this.roster.validPupil(this.selectedEleve());
    if (!eleveId) return;
    this.loading.set(true);
    this.error.set(null);
    this.requeteNotes = this.api
      .findByEleve(eleveId, this.anneeScol(), this.selectedTrimestre())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (evals) => this.evaluations.set(evals),
        error: () => this.error.set(this.ts.t('evaluations.erreurEvaluations')),
      });
  }

  private readonly editeur = viewChild<ElementRef<HTMLDetailsElement>>('editeur');
  ouvrirEditeur() {
    const details = this.editeur()?.nativeElement;
    if (details) details.open = true;
  }

  libelleCours = '';
  poidsCours: number | null = null;
  profs: string[] = [];
  affectationEnCours = signal(false);

  choisirCours(libelle: string) {
    const row = this.coursClasse().find(c => c.libelle === libelle);
    this.libelleCours = libelle;
    this.poidsCours = row?.coefficient ?? null;
    this.profs = [...(row?.enseignants ?? [])];
  }

  cocherProf(id: string, checked: boolean) {
    this.profs = checked ? [...this.profs, id] : this.profs.filter(p => p !== id);
  }

  async enregistrerCours() {
    const sectionId = this.selectedSection(), anneeScol = this.anneeScol();
    const libelle = this.libelleCours.trim(), coefficient = this.poidsCours;
    if (!sectionId || !libelle || !coefficient || coefficient < 0.01 || !this.canGererCloture() || this.affectationEnCours()) return;
    const enseignants = [...this.profs];
    if (!await this.confirm.confirm({ title: 'Enregistrer la matière',
      message: libelle + ' · coefficient ' + coefficient + ' · ' + enseignants.length + ' enseignant(s). Confirmer cette affectation ?',
      type: 'primary' })) return;
    const current = () => sectionId === this.selectedSection() && anneeScol === this.anneeScol();
    if (!current() || this.affectationEnCours()) return;
    this.affectationEnCours.set(true);
    this.api.affecter({ sectionId, anneeScol, libelle, coefficient, enseignants })
      .pipe(finalize(() => this.affectationEnCours.set(false))).subscribe({
        next: () => {
          if (!current()) return;
          this.success.set('Matière enregistrée.');
          this.loadReferentiels();
        },
        error: err => {
          if (current()) this.error.set(err.error?.message ?? 'Enregistrement impossible.');
        },
      });
  }

  openForm(): void {
    if (!this.canWriteGrade(this.selectedEleve())) return;
    this.editingId.set(null);
    this.form.set({
      eleveId: this.selectedEleve(),
      matiere: this.mali ? this.coursClasse()[0]?.libelle ?? '' : this.suggestedMatiere(),
      type: this.maternelle() ? 'participation' : 'devoir',
      note: null,
      bareme: this.maternelle() ? 4 : 20,
      coefficient: this.mali ? this.coursClasse()[0]?.coefficient ?? 1 : 1,
      commentaire: '',
    });
    this.showForm.set(true);
    this.success.set(null);
    this.error.set(null);
  }

  closeForm(): void {
    this.editingId.set(null);
    this.showForm.set(false);
  }

  /** Suggère une matière par défaut selon le cycle de la section. */
  private suggestedMatiere(): string {
    const section = this.roster.currentClass();
    if (!section) return '';
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    return cycle === 'maternelle' ? 'Langage' : 'Mathématiques';
  }

  cycleLabel(): string {
    const section = this.roster.currentClass();
    if (!section) return '';
    return NIVEAU_TO_CYCLE[section.niveau];
  }

  saveEvaluation(): void {
    const f = this.form();
    if (!this.canWriteGrade(f.eleveId)) return;
    if (
      !f.eleveId ||
      !f.matiere.trim() ||
      f.note === null ||
      !Number.isFinite(f.note) ||
      !Number.isFinite(f.bareme) ||
      f.bareme < 1 ||
      !Number.isFinite(f.coefficient) ||
      f.coefficient < 0
    ) {
      this.error.set(this.ts.t('evaluations.errObligatoires'));
      return;
    }
    if (f.note < 0 || f.note > f.bareme) {
      this.error.set(`${this.ts.t('evaluations.errNoteBornes')} ${f.bareme}.`);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const id = this.editingId();
    const champs = {
      matiere: f.matiere.trim(),
      type: f.type,
      note: f.note,
      bareme: f.bareme,
      coefficient: f.coefficient,
      commentaire: f.commentaire.trim(),
    };
    const trimestre = this.selectedTrimestre(),
      anneeScol = this.anneeScol();
    const action = id
      ? this.api.update(id, champs)
      : this.api.create({
          ...champs,
          eleveId: f.eleveId,
          sectionId: this.selectedSection(),
          trimestre,
          anneeScol,
        });
    action.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        if (
          f.eleveId !== this.selectedEleve() ||
          trimestre !== this.selectedTrimestre() ||
          anneeScol !== this.anneeScol()
        )
          return;
        this.success.set(id ? 'Note corrigée.' : this.ts.t('evaluations.succesEnregistree'));
        this.showForm.set(false);
        this.loadEvaluations();
      },
      error: (err) => {
        if (err?.status === 403) this.loadStatutPeriode();
        this.error.set(
          "Échec de l'enregistrement de la note. Vérifiez le trimestre et les valeurs saisies.",
        );
      },
    });
  }

  async deleteEvaluation(ev: Evaluation): Promise<void> {
    const canDelete = () => this.canGererCloture() && this.canWriteGrade(ev.eleveId) &&
      ev.anneeScol === this.anneeScol() && ev.trimestre === this.selectedTrimestre() &&
      this.evaluations().some((row) => row._id === ev._id);
    if (!canDelete()) return;
    const ok = await this.confirm.confirm({
      title: this.ts.t('evaluations.supprimerNote'),
      message: `${this.ts.t('evaluations.confirmSupprimer')} ${ev.note}/${ev.bareme} ${this.ts.t('evaluations.enMatiere')} ${ev.matiere} ?`,
      type: 'danger',
    });
    if (!ok || !canDelete()) return;
    this.api.remove(ev._id).subscribe({
      next: () => {
        this.success.set(this.ts.t('evaluations.succesSupprimee'));
        this.loadEvaluations();
      },
      error: () => this.error.set(this.ts.t('evaluations.erreurSupprimer')),
    });
  }

  /** Note ramenée sur 20 — utile quand barème différent. */
  noteSur20(ev: Evaluation): number {
    return Math.round((ev.note / ev.bareme) * 20 * 10) / 10;
  }

  eleveInitiales(e: Eleve): string {
    return [e.prenom, e.nom]
      .filter(Boolean)
      .map((part) => part.trim().charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  genreClasse(e: Eleve): 'fille' | 'garcon' {
    return e.genre === 'Fille' ? 'fille' : 'garcon';
  }

  isHomonyme(e: Eleve): boolean {
    return this.homonymeKeys().has(this.eleveIdentityKey(e));
  }

  homonymeDetail(e: Eleve): string {
    return `${this.ts.t('bulletin.naissance')} ${this.formatDateNaissance(e.dateNaissance)} · ${this.ts.t('evaluations.code')} #${this.eleveCodeCourt(e)}`;
  }

  private compareEleves(a: Eleve, b: Eleve): number {
    const label = this.alphaSorter.compare(`${a.prenom} ${a.nom}`, `${b.prenom} ${b.nom}`);
    if (label !== 0) return label;
    const naissance = this.alphaSorter.compare(a.dateNaissance, b.dateNaissance);
    if (naissance !== 0) return naissance;
    return this.alphaSorter.compare(this.eleveCodeCourt(a), this.eleveCodeCourt(b));
  }

  private eleveIdentityKey(e: Eleve): string {
    return `${e.prenom.trim()} ${e.nom.trim()}`
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/\s+/g, ' ');
  }

  private formatDateNaissance(date: string): string {
    return formatDateNumerique(date, 'date inconnue');
  }

  private eleveCodeCourt(e: Eleve): string {
    return e._id.slice(-6).toUpperCase();
  }
}
