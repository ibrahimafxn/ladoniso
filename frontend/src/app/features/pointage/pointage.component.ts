import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ClassLabelPipe } from '../../shared/class-picker/class-label.pipe';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { messageErreurApi } from '../../core/http/message-erreur';
import { finalize, Subscription } from 'rxjs';
import { activeClasses, chooseClass } from '../../core/services/class-selection';
import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import {
  PointageApiService,
  PointageEntry,
  PointageHistoriqueEntry,
} from '../../core/services/pointage-api.service';
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-pointage',
  standalone: true,
  imports: [ListSort, SortHeader, ClassLabelPipe, ModuleBarComponent, ModuleBannerComponent, CommonModule, ActionButtonDirective],
  templateUrl: './pointage.component.html',
  styleUrl: './pointage.component.scss',
})
export class PointageComponent implements OnInit, OnDestroy {
  readonly triPointageValeurs = { duree: (r: PointageHistoriqueEntry) => this.duree(r) };

  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private sectionsApi = inject(SectionsApiService);
  private pointageApi = inject(PointageApiService);

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  entries = signal<PointageEntry[]>([]);
  search = signal('');
  loading = signal(false);
  error = signal<string | null>(null);

  today = signal(this.todayStr());
  clock = signal(this.currentTime());

  activeTab = signal<'pointage' | 'historique'>('pointage');

  // ── Historique ────────────────────────────────────────────────────────────
  hDateDebut = signal(this.dateStr(this.addDays(new Date(), -6)));
  hDateFin = signal(this.todayStr());
  hRecords = signal<PointageHistoriqueEntry[]>([]);
  hLoading = signal(false);
  hError = signal<string | null>(null);

  readonly classesReady = signal(false);
  private attendanceRequest?: Subscription;
  private historyRequest?: Subscription;
  private clockTimer?: ReturnType<typeof setInterval>;
  private saving = new Set<string>();

  filteredEntries = computed(() => {
    const query = this.normalize(this.search());
    if (!query) return this.entries();
    return this.entries().filter((entry) =>
      this.normalize(`${entry.prenom} ${entry.nom}`).includes(query),
    );
  });

  ngOnInit(): void {
    this.clockTimer = setInterval(() => this.clock.set(this.currentTime()), 30_000);
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => {
        this.sections.set(activeClasses(list, ecoleId));
        this.classesReady.set(true);
        const first = chooseClass(this.sections(), this.selectedSectionId());
        if (this.isGateAgent) {
          this.selectSection(null);
        } else if (first) {
          this.selectSection(first._id);
        }
      },
      error: () => this.error.set(this.ts.t('pointage.erreurChargement')),
    });
  }

  ngOnDestroy(): void {
    this.attendanceRequest?.unsubscribe();
    this.historyRequest?.unsubscribe();
    clearInterval(this.clockTimer);
  }

  selectSection(sectionId: string | null): void {
    this.selectedSectionId.set(sectionId);
    this.entries.set([]);
    this.hRecords.set([]);
    this.historyRequest?.unsubscribe();
    this.hLoading.set(false);
    this.load();
    if (this.activeTab() === 'historique') this.loadHistorique();
  }

  load(): void {
    const sectionId = this.selectedSectionId();
    if (!sectionId && !this.isGateAgent) return;
    this.loading.set(true);
    this.error.set(null);
    this.attendanceRequest?.unsubscribe();
    this.attendanceRequest = this.pointageApi.getBySection(sectionId, this.today()).subscribe({
      next: (list) => {
        this.entries.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(this.ts.t('pointage.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  private nomEleve(id: string): string | undefined {
    const eleve = this.entries().find((entry) => entry.eleveId === id);
    return eleve ? `${eleve.prenom} ${eleve.nom}` : undefined;
  }

  pointerArrivee(eleveId: string): void {
    this.pointer(eleveId, 'A');
  }

  pointerDepart(eleveId: string): void {
    this.pointer(eleveId, 'D');
  }

  private pointer(eleveId: string, type: 'A' | 'D'): void {
    const key = eleveId + type;
    if (this.saving.has(key)) return;
    this.saving.add(key);
    const action = type === 'A' ? 'pointerArrivee' : 'pointerDepart';
    this.pointageApi[action](eleveId, this.today(), this.nomEleve(eleveId))
      .pipe(finalize(() => this.saving.delete(key)))
      .subscribe({
        next: () => this.load(),
        error: (err) => {
          this.error.set(
            err.status === 409
              ? messageErreurApi(err, 'Pointage à vérifier.')
              : 'Pointage non enregistré. Vérifiez la connexion et réessayez.',
          );
        },
      });
  }

  reset(eleveId: string): void {
    this.pointageApi.reset(eleveId, this.today()).subscribe({ next: () => this.load() });
  }

  isSaving(eleveId: string, type: 'A' | 'D'): boolean {
    return this.saving.has(eleveId + type);
  }

  initiales(e: PointageEntry): string {
    return `${e.prenom?.[0] ?? ''}${e.nom?.[0] ?? ''}`.toUpperCase();
  }

  statut(e: PointageEntry): 'absent' | 'present' | 'parti' {
    if (!e.heureArrivee) return 'absent';
    if (e.heureDepart) return 'parti';
    return 'present';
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

  private currentTime(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  get canReset(): boolean {
    return this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
  }

  get isGateAgent(): boolean {
    return this.auth.hasRole('SURVEILLANT');
  }

  get canViewHistory(): boolean {
    return !this.isGateAgent;
  }

  get backRoute(): string {
    return this.isGateAgent ? '/surveillance' : '/tableau-de-bord-enseignant';
  }

  // Stats
  get nbPresents(): number {
    return this.entries().filter((e) => e.heureArrivee && !e.heureDepart).length;
  }
  get nbPartis(): number {
    return this.entries().filter((e) => !!e.heureDepart).length;
  }
  get nbAbsents(): number {
    return this.entries().filter((e) => !e.heureArrivee).length;
  }

  loadHistorique(): void {
    this.hLoading.set(true);
    this.hError.set(null);
    this.historyRequest?.unsubscribe();
    this.historyRequest = this.pointageApi
      .getHistorique(this.hDateDebut(), this.hDateFin(), this.selectedSectionId() ?? undefined)
      .subscribe({
        next: (records) => {
          this.hRecords.set(records);
          this.hLoading.set(false);
        },
        error: () => {
          this.hError.set(this.ts.t('pointage.erreurHistorique'));
          this.hLoading.set(false);
        },
      });
  }

  duree(e: PointageHistoriqueEntry): string {
    if (!e.heureArrivee || !e.heureDepart) return '—';
    const [ha, ma] = e.heureArrivee.split(':').map(Number);
    const [hd, md] = e.heureDepart.split(':').map(Number);
    const mins = hd * 60 + md - (ha * 60 + ma);
    if (mins <= 0) return '—';
    return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
  }

  exportHistorique(): void {
    const t = (k: string) => this.ts.t(k);
    const rows = this.hRecords().map((r) => ({
      [t('presences.colDate')]: r.date,
      [t('presences.csvPrenom')]: r.prenom,
      [t('presences.csvNom')]: r.nom,
      [t('pointage.heureArrivee')]: r.heureArrivee ?? '',
      [t('pointage.heureDepart')]: r.heureDepart ?? '',
      [t('parentAideMaison.duree')]: this.duree(r),
    }));
    exportCsv(`pointage_${this.hDateDebut()}_${this.hDateFin()}.csv`, rows);
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}
