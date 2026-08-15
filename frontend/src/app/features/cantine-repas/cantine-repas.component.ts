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
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-cantine-repas',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './cantine-repas.component.html',
  styleUrl: './cantine-repas.component.scss',
})
export class CantineRepasComponent implements OnInit {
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
  loading = signal(false);
  error = signal<string | null>(null);

  today = signal(this.todayStr());
  activeTab = signal<'saisie' | 'historique'>('saisie');

  // ── Historique ────────────────────────────────────────────────────────────
  hDateDebut = signal(this.dateStr(this.addDays(new Date(), -6)));
  hDateFin = signal(this.todayStr());
  hRecords = signal<CantineRepasHistoriqueEntry[]>([]);
  hLoading = signal(false);
  hError = signal<string | null>(null);
  hHasLoaded = signal(false);

  private saving = new Set<string>();
  private notesDraft = new Map<string, string>();
  private loadSeq = 0;
  private historiqueLoadSeq = 0;
  markingAll = signal(false);

  filteredEntries = computed(() => {
    const query = this.normalize(this.search());
    if (!query) return this.entries();
    return this.entries().filter((entry) =>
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
    this.notesDraft.clear();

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

  noteFor(eleveId: string): string {
    return (
      this.notesDraft.get(eleveId) ?? this.entries().find((e) => e.eleveId === eleveId)?.notes ?? ''
    );
  }

  setNote(eleveId: string, value: string): void {
    this.notesDraft.set(eleveId, value);
  }

  saisir(eleveId: string, etat: EtatRepas): void {
    if (this.saving.has(eleveId)) return;
    this.saving.add(eleveId);
    // Toujours envoyer la note effective (brouillon en cours, sinon celle déjà
    // enregistrée) : un simple changement de statut ne doit jamais effacer une
    // note existante que l'utilisateur n'a pas touchée.
    const notes = this.noteFor(eleveId).trim() || null;
    this.repasApi.saisir(eleveId, this.today(), etat, notes).subscribe({
      next: () => {
        this.saving.delete(eleveId);
        this.notesDraft.delete(eleveId);
        this.error.set(null);
        if (this.activeTab() === 'historique') {
          this.loadHistorique();
        } else {
          this.load();
        }
      },
      error: () => {
        this.saving.delete(eleveId);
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
  async marquerTousMange(): Promise<void> {
    const sectionId = this.selectedSectionId();
    if (!sectionId || this.markingAll()) return;
    const nb = this.nbNonSaisis;
    if (nb === 0) return;

    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('cantineRepas.confirmMarquerTitre'),
      message: `${this.ts.t('cantineRepas.confirmMarquerAvant')} ${nb} ${this.ts.t('cantineRepas.confirmMarquerApres')}`,
    });
    if (!ok) return;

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
    if (!etat) return '—';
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
    return this.dateStr(new Date());
  }

  private dateStr(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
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
