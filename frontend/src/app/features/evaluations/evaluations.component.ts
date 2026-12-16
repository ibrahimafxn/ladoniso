import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DecimalPipe, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, catchError, finalize, forkJoin, of, type Observable } from 'rxjs';
import {
  EvaluationsApiService,
  Evaluation,
  TypeEvaluation,
  Trimestre,
  TRIMESTRE_LABELS,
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
  imports: [CommonModule, FormsModule, DecimalPipe, RouterLink, ActionButtonDirective],
  templateUrl: './evaluations.component.html',
  styleUrls: ['./evaluations.component.scss'],
})
export class EvaluationsComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private api = inject(EvaluationsApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private refCiApi = inject(ReferentielCiApiService);
  private confirm = inject(ConfirmService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly auth = inject(AuthService);
  private readonly alphaSorter = new Intl.Collator('fr', {
    sensitivity: 'base',
    ignorePunctuation: true,
  });

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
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

  readonly trimestres: Trimestre[] = ['T1', 'T2', 'T3'];
  readonly types: TypeEvaluation[] = [
    'interrogation',
    'devoir',
    'composition',
    'participation',
    'examen_blanc',
  ];
  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  trimestreLabel(t: Trimestre): string {
    return this.tOr(`trimestres.${t}`, TRIMESTRE_LABELS[t]);
  }

  typeLabel(t: TypeEvaluation): string {
    return this.tOr(`typesEval.${t}`, TYPE_EVAL_LABELS[t]);
  }

  genreLabel(e: Eleve): string {
    return this.tOr(`eleveDetail.genres.${this.genreClasse(e)}`, e.genre);
  }

  /** Sections filtrées : un enseignant ne voit que les siennes. */
  visibleSections = computed(() => {
    const all = this.sections();
    const scoped =
      this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')
        ? all
        : all.filter((s) => s.enseignantId === this.currentUserId);
    return scoped.filter((s) => s.active && s.anneeScol === this.anneeScol());
  });

  /** Élèves de la section sélectionnée. */
  elevesSection = computed(() => {
    const sid = this.selectedSection();
    if (!sid) return [];
    return this.eleves()
      .filter((e) => e.sectionId === sid)
      .sort((a, b) => this.compareEleves(a, b));
  });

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
    this.anneeScol.set(annee.trim());
    this.onSectionChange('');
    this.loadStatutPeriode();
    this.loadReferentiels();
  }

  private loadStatutPeriode(): void {
    this.requeteStatut?.unsubscribe();
    this.requeteStatut = this.api
      .statutPeriode(this.anneeScol(), this.selectedTrimestre())
      .pipe(
        catchError(() =>
          of({ anneeScol: this.anneeScol(), trimestre: this.selectedTrimestre(), cloturee: false }),
        ),
      )
      .subscribe((statut) => this.periodeCloturee.set(statut.cloturee));
  }

  async toggleCloturePeriode(): Promise<void> {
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
    this.cloturePending.set(true);
    this.error.set(null);
    const action$: Observable<unknown> = this.periodeCloturee()
      ? this.api.rouvrirPeriode(this.anneeScol(), this.selectedTrimestre())
      : this.api.cloturerPeriode(this.anneeScol(), this.selectedTrimestre());
    action$.pipe(finalize(() => this.cloturePending.set(false))).subscribe({
      next: () => {
        this.periodeCloturee.set(!this.periodeCloturee());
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
    this.requeteClasses = forkJoin({
      sections: this.sectionsApi
        .getByEcole(this.ecoleId, this.anneeScol())
        .pipe(catchError(() => of<Section[]>([]))),
      eleves: this.elevesApi.getEleves(this.ecoleId).pipe(catchError(() => of<Eleve[]>([]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ sections, eleves }) => {
          this.sections.set(sections);
          this.eleves.set(eleves);
          const first = this.visibleSections()[0];
          if (first && !this.selectedSection()) {
            this.selectedSection.set(first._id);
            this.loadMatieresForSection(first._id);
          }
        },
        error: () => this.error.set(this.ts.t('evaluations.erreurSections')),
      });
  }

  readonly maternelle = computed(() => {
    const section = this.sections().find((s) => s._id === this.selectedSection());
    return !!section && NIVEAU_TO_CYCLE[section.niveau] === 'maternelle';
  });

  onSectionChange(sid: string): void {
    this.requeteNotes?.unsubscribe();
    this.closeForm();
    this.selectedSection.set(sid);
    this.selectedEleve.set('');
    this.evaluations.set([]);
    this.loadMatieresForSection(sid);
  }

  private loadMatieresForSection(sid: string): void {
    const section = this.sections().find((s) => s._id === sid);
    if (!section || this.maternelle()) {
      this.matieresDisponibles.set([]);
      this.sourceMatieres.set(null);
      return;
    }
    this.refCiApi.resolveMatieres(section.niveau, section.serie ?? null).subscribe({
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
  onMatiereChange(code: string): void {
    const m = this.matieresDisponibles().find((mat) => mat.code === code);
    this.form.update((f) => ({
      ...f,
      matiere: m?.libelle ?? code,
      coefficient: m?.coefficient ?? f.coefficient,
    }));
  }

  onTrimestreChange(t: Trimestre): void {
    this.selectedTrimestre.set(t);
    this.loadStatutPeriode();
    if (this.selectedEleve()) this.loadEvaluations();
  }

  selectEleve(eleveId: string): void {
    this.selectedEleve.set(eleveId);
    this.loadEvaluations();
  }

  private loadEvaluations(): void {
    this.requeteNotes?.unsubscribe();
    this.evaluations.set([]);
    const eleveId = this.selectedEleve();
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

  openForm(): void {
    if (!this.selectedEleve() || this.periodeCloturee()) return;
    this.form.set({
      eleveId: this.selectedEleve(),
      matiere: this.suggestedMatiere(),
      type: this.maternelle() ? 'participation' : 'devoir',
      note: null,
      bareme: this.maternelle() ? 4 : 20,
      coefficient: 1,
      commentaire: '',
    });
    this.showForm.set(true);
    this.success.set(null);
    this.error.set(null);
  }

  closeForm(): void {
    this.showForm.set(false);
  }

  /** Suggère une matière par défaut selon le cycle de la section. */
  private suggestedMatiere(): string {
    const section = this.sections().find((s) => s._id === this.selectedSection());
    if (!section) return '';
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    return cycle === 'maternelle' ? 'Langage' : 'Mathématiques';
  }

  cycleLabel(): string {
    const section = this.sections().find((s) => s._id === this.selectedSection());
    if (!section) return '';
    return NIVEAU_TO_CYCLE[section.niveau];
  }

  saveEvaluation(): void {
    const f = this.form();
    if (!f.eleveId || !f.matiere || f.note === null) {
      this.error.set(this.ts.t('evaluations.errObligatoires'));
      return;
    }
    if (f.note < 0 || f.note > f.bareme) {
      this.error.set(`${this.ts.t('evaluations.errNoteBornes')} ${f.bareme}.`);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api
      .create({
        eleveId: f.eleveId,
        sectionId: this.selectedSection(),
        matiere: f.matiere.trim(),
        type: f.type,
        note: f.note,
        bareme: f.bareme,
        coefficient: f.coefficient,
        trimestre: this.selectedTrimestre(),
        anneeScol: this.anneeScol(),
        commentaire: f.commentaire.trim() || undefined,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('evaluations.succesEnregistree'));
          this.showForm.set(false);
          this.loadEvaluations();
        },
        error: () => this.error.set("Échec de l'enregistrement de la note."),
      });
  }

  async deleteEvaluation(ev: Evaluation): Promise<void> {
    if (this.periodeCloturee()) return;
    const ok = await this.confirm.confirm({
      title: this.ts.t('evaluations.supprimerNote'),
      message: `${this.ts.t('evaluations.confirmSupprimer')} ${ev.note}/${ev.bareme} ${this.ts.t('evaluations.enMatiere')} ${ev.matiere} ?`,
      type: 'danger',
    });
    if (!ok) return;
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

  eleveLabel(eleveId: string): string {
    const e = this.eleves().find((x) => x._id === eleveId);
    return e ? `${e.prenom} ${e.nom}` : eleveId;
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
