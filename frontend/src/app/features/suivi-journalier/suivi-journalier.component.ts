import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { onVisibleRefresh } from '../../shared/utils/visible-refresh';
import { MealDayComponent } from '../../shared/meal-day/meal-day.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { FormsModule } from '@angular/forms';
import { CantineRepasApiService, EtatRepas } from '../../core/services/cantine-repas-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { forkJoin, finalize } from 'rxjs';
import { PostDuJourWidgetComponent } from '../post-du-jour/post-du-jour-widget.component';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import {
  VieQuotidienneApiService,
  Repas,
  Sieste,
  Humeur,
  VieQuotidienneHistoriqueItem,
} from '../../core/services/vie-quotidienne-api.service';
import { ToastService } from '../../core/services/toast.service';
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { formatDateNumerique, localDateKey } from '../../shared/utils/date-format';

interface RowState {
  sieste: Sieste | null;
  humeur: Humeur | null;
  medicamentAdministre: boolean;
  noteMedicament: string;
  commentaire: string;
  dirty: boolean;
}

const SIESTE_OPTS: { value: Sieste; icon: string; label: string }[] = [
  { value: 'aucune', icon: '😵', label: 'Aucune' },
  { value: 'courte', icon: '😴', label: 'Courte' },
  { value: 'normale', icon: '😌', label: 'Normale' },
  { value: 'longue', icon: '💤', label: 'Longue' },
];
const HUMEUR_OPTS: { value: Humeur; icon: string; label: string }[] = [
  { value: 'triste', icon: '😢', label: 'Triste' },
  { value: 'neutre', icon: '😐', label: 'Neutre' },
  { value: 'heureux', icon: '😊', label: 'Heureux' },
  { value: 'excite', icon: '🤩', label: 'Enthousiaste' },
  { value: 'fatigue', icon: '😪', label: 'Fatigué' },
];

function emptyRow(): RowState {
  return {
    sieste: null,
    humeur: null,
    medicamentAdministre: false,
    noteMedicament: '',
    commentaire: '',
    dirty: false,
  };
}

@Component({
  selector: 'app-suivi-journalier',
  standalone: true,
  imports: [ListSort, SortHeader, ClassLabelPipe,
    ModuleBarComponent,
    CommonModule,
    MealDayComponent,
    FormsModule,
    PostDuJourWidgetComponent,
    ActionButtonDirective,
    PaginationComponent,
  ],
  templateUrl: './suivi-journalier.component.html',
  styleUrls: ['./suivi-journalier.component.scss'],
})
export class SuiviJournalierComponent implements OnInit {
  readonly triSuiviValeurs = {
    repas: (e: { _id: string }) => this.meals().get(e._id),
    sieste: (e: { _id: string }) => this.rows()[e._id]?.sieste,
    humeur: (e: { _id: string }) => this.rows()[e._id]?.humeur,
    medicament: (e: { _id: string }) => this.rows()[e._id]?.medicamentAdministre,
    commentaire: (e: { _id: string }) => this.rows()[e._id]?.commentaire,
  };

  readonly ts = inject(TranslationService);

  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private vqApi = inject(VieQuotidienneApiService);
  private toast = inject(ToastService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = localDateKey(new Date());
  private readonly cantine = inject(CantineRepasApiService);
  private readonly confirm = inject(ConfirmService);
  private readonly destroy = inject(DestroyRef);
  readonly closed = signal(false);
  readonly hasUnsaved = computed(
    () => this.saving() || this.mealsBusy() || Object.values(this.rows()).some((row) => row.dirty),
  );
  readonly canCorrect = computed(
    () => this.canSeeRepas() && (this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')),
  );
  readonly mealOptions: EtatRepas[] = ['mange', 'partiel', 'non_mange', 'absent'];
  readonly meals = signal(new Map<string, EtatRepas>());
  readonly mealsBusy = signal(false);
  readonly mealsError = signal(false);
  private readonly revisions = new Map<string, number>();

  refreshMeals(): void {
    if (!this.canSeeRepas() || this.mealsBusy()) return;
    this.mealsBusy.set(true);
    this.cantine
      .states(this.today)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.mealsBusy.set(false)),
      )
      .subscribe({
        next: (entries) => {
          const meals = new Map<string, EtatRepas>();
          this.revisions.clear();
          for (const entry of entries) {
            if (entry.etat) meals.set(entry.eleveId, entry.etat);
            this.revisions.set(entry.eleveId, entry.revision);
          }
          this.meals.set(meals);
          this.mealsError.set(false);
        },
        error: () => this.mealsError.set(true),
      });
  }

  mealLabel(state?: EtatRepas): string {
    return this.ts.t(state ? 'cantineRepas.etats.' + state : 'acquis.nonSaisi');
  }

  async correctMeal(eleve: Eleve, input: HTMLSelectElement): Promise<void> {
    const state = input.value as EtatRepas;
    const previous = this.meals().get(eleve._id);
    input.value = previous ?? '';
    if (
      !this.canCorrect() ||
      this.closed() ||
      this.mealsBusy() ||
      this.mealsError() ||
      !this.mealOptions.includes(state) ||
      state === previous
    )
      return;
    this.mealsBusy.set(true);
    const ok = await this.confirm.confirm({
      title: this.ts.t('cantineRepas.correctMeal'),
      message: [
        eleve.prenom,
        eleve.nom,
        '·',
        this.mealLabel(previous),
        '→',
        this.mealLabel(state),
      ].join(' '),
      type: 'primary',
    });
    if (!ok || this.closed() || this.destroy.destroyed) {
      this.mealsBusy.set(false);
      return;
    }
    // Ne jamais renvoyer les notes de la cantine lors d'une correction du statut.
    this.cantine
      .saisir(eleve._id, this.today, state, undefined, this.revisions.get(eleve._id))
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.mealsBusy.set(false)),
      )
      .subscribe({
        next: (saved) => {
          this.meals.update((values) => new Map(values).set(eleve._id, state));
          this.revisions.set(eleve._id, saved.revision);
          if (this.historyOpen()) this.loadHistory();
          this.toast.success(this.ts.t('cantineRepas.saved'));
        },
        error: (err) => {
          if (err.status === 409) this.mealsError.set(true);
          this.toast.error(
            this.ts.t(err.status === 409 ? 'cantineRepas.conflict' : 'cantineRepas.erreurSaisie'),
          );
        },
      });
  }

  historyMeal(entry: VieQuotidienneHistoriqueItem): string {
    if (entry.cantineEtat) return this.mealLabel(entry.cantineEtat);
    if (entry.repas)
      return this.ts.t('suiviJournalier.titre') + ' · ' + this.repasLabel(entry.repas);
    return this.mealLabel();
  }

  private locale(): string {
    return { fr: 'fr-CI', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  get todayLabel(): string {
    return new Date().toLocaleDateString(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }

  readonly SIESTE_OPTS = SIESTE_OPTS;
  readonly HUMEUR_OPTS = HUMEUR_OPTS;

  /**
   * L'ENSEIGNANT ne doit pas voir/saisir le suivi des repas (information
   * relevant de la restauration scolaire, réservée à ATSEM/DIRECTEUR/ADMIN).
   * Restriction côté interface uniquement — voir
   * docs/product/06-conception/PERMISSIONS_ENSEIGNANT.md.
   */
  readonly canSeeRepas = computed(() => !this.auth.hasRole('ENSEIGNANT'));

  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  rows = signal<Record<string, RowState>>({});
  loading = signal(true);
  saving = signal(false);
  private historySeq = 0;
  historyOpen = signal(false);
  historyLoading = signal(false);
  historyError = signal<string | null>(null);
  readonly historyPageSize = 6;
  readonly historyPage = signal(1);
  readonly historyEntries = signal<VieQuotidienneHistoriqueItem[]>([]);

  readonly visibleHistory = computed(() => {
    const start = (this.historyPage() - 1) * this.historyPageSize;
    return this.historyEntries().slice(start, start + this.historyPageSize);
  });
  selectedSectionId = signal<string>('');
  historySectionId = signal('');
  historyDateDebut = signal('');
  historyDateFin = signal('');

  elevesDeSection = computed(() => {
    const sid = this.selectedSectionId();
    const all = this.eleves().filter((e) => e.actif);
    return sid ? all.filter((e) => e.sectionId === sid) : all;
  });

  remplis = computed(
    () =>
      this.elevesDeSection().filter((e) => {
        const r = this.rows()[e._id];
        return (
          r &&
          (this.meals().has(e._id) ||
            r.sieste ||
            r.humeur ||
            r.commentaire ||
            r.medicamentAdministre)
        );
      }).length,
  );

  total = computed(() => this.elevesDeSection().length);
  canViewHistory = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN') ||
      this.auth.hasRole('ATSEM'),
  );

  ngOnInit(): void {
    this.load();
    this.refreshMeals();
    onVisibleRefresh(this.destroy, () => {
      this.refreshMeals();
      if (this.historyOpen() && !this.historyError()) this.loadHistory(true);
    });
  }

  load(): void {
    this.loading.set(true);
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
      vqs: this.vqApi.getByEcoleDate(this.ecoleId, this.today),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections, vqs }) => {
          this.sections.set(sections.filter((s) => s.active));
          this.eleves.set(eleves.filter((e) => e.actif));

          if (sections.length > 0) {
            this.selectedSectionId.set(sections.find((s) => s.active)?._id ?? '');
          }

          const vqMap = new Map(vqs.map((v) => [v.eleveId, v]));
          const initial: Record<string, RowState> = {};
          eleves.forEach((e) => {
            const vq = vqMap.get(e._id);
            initial[e._id] = vq
              ? {
                  sieste: vq.sieste,
                  humeur: vq.humeur,
                  medicamentAdministre: vq.medicamentAdministre ?? false,
                  noteMedicament: vq.noteMedicament ?? '',
                  commentaire: vq.commentaire ?? '',
                  dirty: false,
                }
              : emptyRow();
          });
          this.rows.set(initial);
        },
        error: () => this.toast.error(this.ts.t('acquis.erreurDonnees')),
      });
  }

  toggleHistory(): void {
    const next = !this.historyOpen();
    this.historyOpen.set(next);
    if (next) {
      this.loadHistory();
    }
  }

  changeHistoryPage(page: number, results: HTMLElement): void {
    this.historyPage.set(page);
    results.focus({ preventScroll: true });
    results.scrollIntoView({ block: 'start' });
  }

  loadHistory(background = false): void {
    if (!this.canViewHistory()) return;
    if (this.historyLoading()) return;
    const seq = ++this.historySeq;
    if (!background) {
      this.historyPage.set(1);
      this.historyLoading.set(true);
    }
    this.historyError.set(null);
    this.vqApi
      .getHistorique(this.ecoleId, {
        dateDebut: this.historyDateDebut() || undefined,
        dateFin: this.historyDateFin() || undefined,
        sectionId: this.historySectionId() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          if (seq === this.historySeq) this.historyLoading.set(false);
        }),
      )
      .subscribe({
        next: (entries) => {
          if (seq !== this.historySeq) return;
          this.historyEntries.set(entries);
          this.historyPage.update((page) =>
            Math.min(page, Math.max(1, Math.ceil(entries.length / this.historyPageSize))),
          );
        },
        error: () => {
          if (seq !== this.historySeq || background) return;
          this.historyEntries.set([]);
          this.historyError.set("Impossible de charger l'historique complet.");
        },
      });
  }

  resetHistoryFilters(): void {
    this.historySectionId.set('');
    this.historyDateDebut.set('');
    this.historyDateFin.set('');
    this.loadHistory();
  }

  exportHistory(): void {
    const entries = this.historyEntries();
    if (entries.length === 0) {
      this.toast.error(this.ts.t('suiviJournalier.erreurExportVide'));
      return;
    }

    const t = (k: string) => this.ts.t(k);
    const seeRepas = this.canSeeRepas();
    const rows = entries.map((entry) => ({
      [t('presences.colDate')]: formatDateNumerique(entry.date),
      [t('presences.csvPrenom')]: entry.elevePrenom,
      [t('presences.csvNom')]: entry.eleveNom,
      [t('evaluations.section')]: this.sectionName(entry.sectionId),
      ...(seeRepas ? { [t('vieQuotidienne.repas')]: this.historyMeal(entry) } : {}),
      [t('vieQuotidienne.sieste')]: this.siesteLabel(entry.sieste),
      [t('vieQuotidienne.humeur')]: this.humeurLabel(entry.humeur),
      [t('suiviJournalier.medicament')]: entry.mealOnly
        ? '—'
        : entry.medicamentAdministre
          ? t('suiviJournalier.oui')
          : t('suiviJournalier.non'),
      [t('suiviJournalier.noteDuJour')]: entry.commentaire ?? '',
      [t('suiviJournalier.noteMedicament')]: entry.noteMedicament ?? '',
    }));

    const start = this.historyDateDebut() || 'debut';
    const end = this.historyDateFin() || 'aujourdhui';
    exportCsv(`historique_suivi_journalier_${start}_${end}.csv`, rows);
  }

  setSieste(eleveId: string, v: Sieste): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], sieste: v, dirty: true } }));
  }

  setHumeur(eleveId: string, v: Humeur): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], humeur: v, dirty: true } }));
  }

  toggleMedicament(eleveId: string): void {
    this.rows.update((r) => {
      const curr = r[eleveId];
      return {
        ...r,
        [eleveId]: { ...curr, medicamentAdministre: !curr.medicamentAdministre, dirty: true },
      };
    });
  }

  setNoteMed(eleveId: string, note: string): void {
    this.rows.update((r) => ({
      ...r,
      [eleveId]: { ...r[eleveId], noteMedicament: note, dirty: true },
    }));
  }

  setCommentaire(eleveId: string, c: string): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], commentaire: c, dirty: true } }));
  }

  quickFill(value: Sieste): void {
    this.rows.update((r) => {
      const updated = { ...r };
      this.elevesDeSection().forEach((e) => {
        updated[e._id] = { ...updated[e._id], sieste: value, dirty: true };
      });
      return updated;
    });
  }

  saveAll(): void {
    if (this.closed() || this.saving()) return;
    const rowsSnap = this.rows();
    const eleves = this.elevesDeSection();
    const toSave = eleves.filter((e) => rowsSnap[e._id]?.dirty);

    if (toSave.length === 0) {
      this.toast.success(this.ts.t('suiviJournalier.aucuneModification'));
      return;
    }

    this.saving.set(true);
    const calls = toSave.map((e) => {
      const row = rowsSnap[e._id];
      return this.vqApi.upsert({
        ecoleId: this.ecoleId,
        eleveId: e._id,
        date: this.today,

        sieste: row.sieste,
        humeur: row.humeur,
        commentaire: row.commentaire || null,
        medicamentAdministre: row.medicamentAdministre,
        noteMedicament: row.noteMedicament || null,
      });
    });

    forkJoin(calls)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.rows.update((r) => {
            const cleared = { ...r };
            toSave.forEach((e) => {
              if (cleared[e._id] === rowsSnap[e._id])
                cleared[e._id] = { ...cleared[e._id], dirty: false };
            });
            return cleared;
          });
          this.toast.success(
            `${toSave.length} ${this.ts.t(
              toSave.length > 1
                ? 'suiviJournalier.sauvegardesPluriel'
                : 'suiviJournalier.sauvegardeSingulier',
            )}`,
          );
        },
        error: () => this.toast.error(this.ts.t('vieQuotidienne.erreur')),
      });
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  sectionName(sectionId: string | null | undefined): string {
    if (!sectionId) return this.ts.t('suiviJournalier.sectionNonRenseignee');
    return (
      this.sections().find((section) => section._id === sectionId)?.nom ??
      this.ts.t('suiviJournalier.sectionInconnue')
    );
  }

  /** Libellés courts des pastilles ; fallback sur la constante si clé absente. */
  private optLabel(groupe: string, value: string | null): string {
    if (!value) return this.ts.t('suiviJournalier.nonRenseigne');
    const key = `suiviJournalier.${groupe}.${value}`;
    const label = this.ts.t(key);
    return label === key ? value : label;
  }

  repasLabel(value: Repas | null): string {
    return this.optLabel('repasOptions', value);
  }

  siesteLabel(value: Sieste | null): string {
    return this.optLabel('siesteOptions', value);
  }

  humeurLabel(value: Humeur | null): string {
    return this.optLabel('humeurOptions', value);
  }
}
