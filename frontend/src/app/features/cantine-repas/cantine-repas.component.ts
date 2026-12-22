import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { onVisibleRefresh } from '../../shared/utils/visible-refresh';
import { MealDayComponent } from '../../shared/meal-day/meal-day.component';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import {
  CantineRepasApiService,
  CantineRepasEntry,
  CantineRepasHistoriqueEntry,
  EtatRepas,
} from '../../core/services/cantine-repas-api.service';
import { localDateKey } from '../../shared/utils/date-format';
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-cantine-repas',
  standalone: true,
  imports: [ModuleBarComponent, MealDayComponent, CommonModule, ActionButtonDirective, PaginationComponent],
  templateUrl: './cantine-repas.component.html',
  styleUrl: './cantine-repas.component.scss',
})
export class CantineRepasComponent implements OnInit {
  private readonly destroy = inject(DestroyRef);
  readonly closed = signal(false);
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private journey = inject(UserJourneyService);
  private location = inject(Location);
  private sectionsApi = inject(SectionsApiService);
  private repasApi = inject(CantineRepasApiService);
  private confirmSvc = inject(ConfirmService);

  readonly etats: EtatRepas[] = ['mange', 'partiel', 'non_mange', 'absent'];

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  entries = signal<CantineRepasEntry[]>([]);
  search = signal('');
  statusFilter = signal<EtatRepas | 'pending' | null>(null);
  readonly historyPage = signal(1);
  readonly pageSize = 10;
  readonly visibleRecords = computed(() => {
    const start = (this.historyPage() - 1) * this.pageSize;
    return this.hRecords().slice(start, start + this.pageSize);
  });

  changePage(page: number, container: HTMLElement): void {
    this.historyPage.set(page);
    container.focus({ preventScroll: true });
    container.scrollIntoView({ block: 'start' });
  }

  toggleFilter(status: EtatRepas | 'pending'): void {
    this.statusFilter.update((current) => (current === status ? null : status));
  }

  loading = signal(false);
  error = signal<string | null>(null);

  today = signal(this.todayStr());
  activeTab = signal<'saisie' | 'historique'>('saisie');

  // ── Historique ────────────────────────────────────────────────────────────
  hDateDebut = signal(localDateKey(this.addDays(new Date(), -6)));
  hDateFin = signal(this.todayStr());
  hRecords = signal<CantineRepasHistoriqueEntry[]>([]);
  hLoading = signal(false);
  hError = signal<string | null>(null);
  hHasLoaded = signal(false);

  private readonly saving = new Set<string>();
  private readonly notesDraft = new Map<string, string>();
  private loadSeq = 0;
  private historiqueLoadSeq = 0;
  markingAll = signal(false);

  filteredEntries = computed(() => {
    const query = this.normalize(this.search());
    const filter = this.statusFilter();
    return this.entries().filter(
      (entry) =>
        (!filter || (entry.etat ?? 'pending') === filter) &&
        this.normalize(`${entry.prenom} ${entry.nom}`).includes(query),
    );
  });
  selectedSection = computed(
    () => this.sections().find((section) => section._id === this.selectedSectionId()) ?? null,
  );
  totalEntries = computed(() => this.entries().length);
  nbSaisis = computed(() => this.entries().filter((entry) => entry.etat).length);
  completionPercent = computed(() => {
    const total = this.totalEntries();
    if (total === 0) return 0;
    return Math.round((this.nbSaisis() / total) * 100);
  });

  ngOnInit(): void {
    onVisibleRefresh(this.destroy, () => this.sync());
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) {
      this.clearDailyState();
      this.error.set(this.ts.t('cantineRepas.erreurChargement'));
      return;
    }
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => {
        const activeSections = list.filter((s) => s.active);
        this.sections.set(activeSections);
        this.selectSection(activeSections[0]?._id ?? null);
      },
      error: () => {
        this.sections.set([]);
        this.selectSection(null);
        this.error.set(this.ts.t('cantineRepas.erreurChargement'));
      },
    });
  }

  selectSection(sectionId: string | null): void {
    this.selectedSectionId.set(sectionId);
    this.search.set('');
    this.statusFilter.set(null);

    if (!sectionId) {
      this.clearDailyState();
      this.clearHistoriqueState();
      return;
    }

    if (this.activeTab() === 'historique') {
      this.loadHistorique();
      return;
    }

    this.load();
  }

  setActiveTab(tab: 'saisie' | 'historique'): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);

    if (tab === 'historique') {
      this.error.set(null);
      this.loadHistorique();
      return;
    }

    this.hError.set(null);
    this.load();
  }

  load(): void {
    const sectionId = this.selectedSectionId();
    const requestSeq = ++this.loadSeq;
    if (!sectionId) {
      this.clearDailyState();
      return;
    }
    this.entries.set([]);
    this.loading.set(true);
    this.error.set(null);
    this.repasApi.getBySection(sectionId, this.today()).subscribe({
      next: (list) => {
        if (requestSeq !== this.loadSeq || sectionId !== this.selectedSectionId()) return;
        this.entries.set(list);
        this.loading.set(false);
      },
      error: () => {
        if (requestSeq !== this.loadSeq || sectionId !== this.selectedSectionId()) return;
        this.error.set(this.ts.t('cantineRepas.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  private sync(): void {
    const section = this.selectedSectionId();
    if (!section || this.loading() || this.saving.size || this.markingAll()) return;
    if (this.activeTab() === 'historique') {
      if (!this.hHasLoaded() || this.hLoading() || this.hError()) return;
      const seq = ++this.historiqueLoadSeq;
      this.repasApi
        .getHistorique(this.hDateDebut(), this.hDateFin(), section)
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: (records) => {
            if (seq !== this.historiqueLoadSeq || section !== this.selectedSectionId()) return;
            this.hRecords.set(records);
            this.historyPage.update((page) =>
              Math.min(page, Math.max(1, Math.ceil(records.length / this.pageSize))),
            );
          },
          error: () => {
            if (seq === this.historiqueLoadSeq)
              this.hError.set(this.ts.t('cantineRepas.erreurHistorique'));
          },
        });
      return;
    }
    const seq = ++this.loadSeq;
    this.repasApi
      .getBySection(section, this.today())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (list) => {
          if (seq !== this.loadSeq || section !== this.selectedSectionId() || this.saving.size)
            return;
          const old = new Map(this.entries().map((row) => [row.eleveId, row]));
          for (const row of list) {
            if (this.hasDraft(row) && old.get(row.eleveId)?.revision !== row.revision)
              this.error.set(this.ts.t('cantineRepas.stale'));
          }
          this.entries.set(list);
        },
        error: () => {
          if (seq === this.loadSeq) this.error.set(this.ts.t('cantineRepas.erreurChargement'));
        },
      });
  }

  get hasUnsaved(): boolean {
    return !!(this.notesDraft.size || this.saving.size || this.markingAll());
  }

  noteFor(eleveId: string): string {
    return (
      this.notesDraft.get(eleveId) ?? this.entries().find((e) => e.eleveId === eleveId)?.notes ?? ''
    );
  }

  setNote(eleveId: string, value: string): void {
    if (value === (this.entries().find((e) => e.eleveId === eleveId)?.notes ?? '')) {
      this.notesDraft.delete(eleveId);
    } else {
      this.notesDraft.set(eleveId, value);
    }
  }

  hasDraft(entry: CantineRepasEntry): boolean {
    return (
      this.notesDraft.has(entry.eleveId) &&
      this.notesDraft.get(entry.eleveId) !== (entry.notes ?? '')
    );
  }

  saisir(eleveId: string, etat: EtatRepas): void {
    const row = this.entries().find((entry) => entry.eleveId === eleveId);
    if (!row || this.closed() || this.saving.has(eleveId) || this.markingAll()) return;
    ++this.loadSeq;
    this.saving.add(eleveId);
    const draft = this.notesDraft.get(eleveId);
    const notes = draft === undefined ? undefined : draft.trim() || null;
    this.repasApi.saisir(eleveId, this.today(), etat, notes, row.revision).subscribe({
      next: (saved) => {
        this.saving.delete(eleveId);
        if (this.notesDraft.get(eleveId) === draft) this.notesDraft.delete(eleveId);
        this.error.set(null);
        this.entries.update((list) =>
          list.map((e) =>
            e.eleveId === eleveId
              ? {
                  ...e,
                  etat,
                  revision: saved.revision,
                  notes: notes === undefined ? e.notes : notes,
                }
              : e,
          ),
        );
        if (this.activeTab() === 'historique') this.loadHistorique();
      },
      error: (err) => {
        this.saving.delete(eleveId);
        if (err.status === 409) {
          this.error.set(this.ts.t('cantineRepas.conflict'));
          this.sync();
          return;
        }
        this.error.set(this.ts.t('cantineRepas.erreurSaisie'));
      },
    });
  }

  isSaving(eleveId: string): boolean {
    return this.saving.has(eleveId);
  }

  /**
   * Bouton « Tous ont bien mangé » : ne marque que les élèves de la
   * classe active qui n'ont pas encore de saisie aujourd'hui (`nbNonSaisis`)
   * — une saisie individuelle déjà faite (partiel, non mangé, absent...)
   * n'est jamais écrasée, quel que soit l'ordre de saisie.
   */
  get bulkBlocked(): boolean {
    return (
      this.closed() ||
      this.markingAll() ||
      this.saving.size > 0 ||
      this.entries().some((entry) => this.hasDraft(entry))
    );
  }

  async marquerTousMange(): Promise<void> {
    const sectionId = this.selectedSectionId();
    if (!sectionId || this.bulkBlocked || this.search() || this.statusFilter()) return;
    const nb = this.nbNonSaisis;
    if (nb === 0) return;

    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('cantineRepas.confirmMarquerTitre'),
      message: `${this.ts.t('cantineRepas.confirmMarquerAvant')} ${nb} ${this.ts.t('cantineRepas.confirmMarquerApres')}`,
    });
    if (
      !ok ||
      sectionId !== this.selectedSectionId() ||
      this.activeTab() !== 'saisie' ||
      this.bulkBlocked ||
      this.statusFilter() ||
      this.search()
    )
      return;

    ++this.loadSeq;
    this.markingAll.set(true);
    this.repasApi.marquerSectionMange(sectionId, this.today()).subscribe({
      next: () => {
        this.markingAll.set(false);
        this.error.set(null);
        if (this.activeTab() === 'historique') {
          this.loadHistorique();
        } else {
          this.load();
        }
      },
      error: () => {
        this.markingAll.set(false);
        this.error.set(this.ts.t('cantineRepas.erreurMarquer'));
      },
    });
  }

  initiales(e: CantineRepasEntry): string {
    return `${e.prenom?.[0] ?? ''}${e.nom?.[0] ?? ''}`.toUpperCase();
  }

  etatLabel(etat: EtatRepas | null): string {
    if (!etat) return this.ts.t('cantineRepas.pending');
    return this.ts.t(`cantineRepas.etats.${etat}`);
  }

  etatButtonLines(etat: EtatRepas): string[] {
    const words = this.etatLabel(etat).trim().split(/\s+/).filter(Boolean);
    if (words.length <= 2) return words;
    if (etat === 'non_mange') return [words.slice(0, -1).join(' '), words.at(-1) ?? ''];
    return words;
  }

  etatIcon(etat: EtatRepas): string {
    return {
      mange: '✓',
      partiel: '½',
      non_mange: '!',
      absent: '×',
    }[etat];
  }

  get nbMange(): number {
    return this.entries().filter((e) => e.etat === 'mange').length;
  }
  get nbPartiel(): number {
    return this.entries().filter((e) => e.etat === 'partiel').length;
  }
  get nbNonMange(): number {
    return this.entries().filter((e) => e.etat === 'non_mange').length;
  }
  get nbAbsent(): number {
    return this.entries().filter((e) => e.etat === 'absent').length;
  }
  get nbNonSaisis(): number {
    return this.entries().filter((e) => !e.etat).length;
  }

  loadHistorique(): void {
    const dateDebut = this.hDateDebut();
    const dateFin = this.hDateFin();
    const sectionId = this.selectedSectionId() ?? undefined;
    const requestSeq = ++this.historiqueLoadSeq;

    if (!dateDebut || !dateFin || dateDebut > dateFin) {
      this.hRecords.set([]);
      this.hLoading.set(false);
      this.hHasLoaded.set(false);
      this.hError.set(this.ts.t('cantineRepas.plageInvalide'));
      return;
    }

    this.error.set(null);
    this.historyPage.set(1);
    this.hRecords.set([]);
    this.hLoading.set(true);
    this.hError.set(null);
    this.hHasLoaded.set(false);
    this.repasApi.getHistorique(dateDebut, dateFin, sectionId).subscribe({
      next: (records) => {
        if (!this.isCurrentHistoriqueRequest(requestSeq, dateDebut, dateFin, sectionId)) return;
        this.hRecords.set(records);
        this.hHasLoaded.set(true);
        this.hLoading.set(false);
      },
      error: () => {
        if (!this.isCurrentHistoriqueRequest(requestSeq, dateDebut, dateFin, sectionId)) return;
        this.hHasLoaded.set(true);
        this.hError.set(this.ts.t('cantineRepas.erreurHistorique'));
        this.hLoading.set(false);
      },
    });
  }

  setHistoriqueDateDebut(value: string): void {
    this.hDateDebut.set(value);
    this.invalidateHistoriqueSelection();
  }

  setHistoriqueDateFin(value: string): void {
    this.hDateFin.set(value);
    this.invalidateHistoriqueSelection();
  }

  exportHistorique(): void {
    const t = (k: string) => this.ts.t(k);
    const rows = this.hRecords().map((r) => ({
      [t('presences.colDate')]: r.date,
      [t('presences.csvPrenom')]: r.prenom,
      [t('presences.csvNom')]: r.nom,
      [t('cantineRepas.titre')]: this.etatLabel(r.etat),
      [t('cantine.notes')]: r.notes ?? '',
    }));
    exportCsv(`repas_cantine_${this.hDateDebut()}_${this.hDateFin()}.csv`, rows);
  }

  /** Retour navigation (appbar mobile-first) — même pattern que CantineComponent. */
  goBack(): void {
    this.location.back();
  }

  /**
   * Vrai quand `/cantine-repas` EST la page d'accueil de l'utilisateur
   * courant (déduit de `UserJourneyService.homeRouteFor`, la même logique de
   * priorité des rôles que le routeur post-connexion — pas une réplique ad
   * hoc). `Location.back()` y renverrait vers `/login` (la navigation
   * post-connexion ne fait pas de `replaceUrl`) au lieu de sortir proprement
   * de l'app : pas de bouton retour dans ce cas.
   */
  get isLandingPage(): boolean {
    const roles = this.auth.currentUser()?.roles ?? [];
    return this.journey.homeRouteFor(roles) === '/cantine-repas';
  }

  private todayStr(): string {
    return localDateKey(new Date());
  }

  private addDays(date: Date, days: number): Date {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  private clearDailyState(): void {
    this.loadSeq++;
    this.entries.set([]);
    this.loading.set(false);
    this.error.set(null);
    this.notesDraft.clear();
  }

  private clearHistoriqueState(): void {
    this.historiqueLoadSeq++;
    this.hRecords.set([]);
    this.hLoading.set(false);
    this.hHasLoaded.set(false);
    this.hError.set(null);
  }

  private invalidateHistoriqueSelection(): void {
    this.historiqueLoadSeq++;
    this.hRecords.set([]);
    this.hLoading.set(false);
    this.hHasLoaded.set(false);
    this.hError.set(null);
  }

  private isCurrentHistoriqueRequest(
    requestSeq: number,
    dateDebut: string,
    dateFin: string,
    sectionId: string | undefined,
  ): boolean {
    return (
      requestSeq === this.historiqueLoadSeq &&
      dateDebut === this.hDateDebut() &&
      dateFin === this.hDateFin() &&
      sectionId === (this.selectedSectionId() ?? undefined)
    );
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}
