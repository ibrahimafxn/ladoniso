import { Component, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AgendaApiService, Evenement } from '../../core/services/agenda-api.service';
import { MessagesApiService } from '../../core/services/messages-api.service';
import { Acquis } from '../../core/services/acquis-api.service';
import {
  AbsenceJustification,
  PresenceRecord,
  PresencesApiService,
  SessionPresence,
} from '../../core/services/presences-api.service';
import { ResponsableLegal } from '../../core/services/famille-api.service';
import {
  CantineHistoryItem,
  ParentApiService,
  ParentSummary,
  TodayPresenceStatus,
} from '../../core/services/parent-api.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { AnimationsApiService, Animation } from '../../core/services/animations-api.service';
import { FraisApiService, PaiementHistorique } from '../../core/services/frais-api.service';
import {
  SectionsApiService,
  Section,
  NIVEAU_TO_CYCLE,
} from '../../core/services/sections-api.service';
import { ChildSwitcherComponent } from './child-switcher.component';
import { ParentAiAssistantComponent } from './parent-ai-assistant.component';
import { AuroreDashboardViewComponent } from './aurore-dashboard-view.component';
import { BilanSemaineComponent } from '../bilan-semaine/bilan-semaine.component';
import { PasseportEleveComponent } from '../passeport-eleve/passeport-eleve.component';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-parent-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ChildSwitcherComponent,
    ParentAiAssistantComponent,
    AuroreDashboardViewComponent,
    BilanSemaineComponent,
    PasseportEleveComponent,
    ActionButtonDirective,
  ],
  templateUrl: './parent-dashboard.component.html',
  styleUrls: ['./parent-dashboard.component.scss'],
})
export class ParentDashboardComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private readonly pwaBranding = inject(PwaBrandingService);
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private preferences = inject(PreferencesService);
  /** Mise en page dédiée (topbar/nav Aurore déjà affichés par la coque, cf. app.ts) */
  readonly auroreActive = computed(() => this.preferences.preferences().palette === 'aurore');
  private elevesApi = inject(ElevesApiService);
  private agendaApi = inject(AgendaApiService);
  private sectionsApi = inject(SectionsApiService);
  private messagesApi = inject(MessagesApiService);
  private parentApi = inject(ParentApiService);
  private presencesApi = inject(PresencesApiService);
  private notifApi = inject(NotificationsApiService);
  private animApi = inject(AnimationsApiService);
  private fraisApi = inject(FraisApiService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly periode = currentSchoolYear();

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  readonly RADAR_DOMAINS = [
    { key: 'Langage', short: 'Langage' },
    { key: 'Mathématiques', short: 'Maths' },
    { key: 'Activités artistiques', short: 'Arts' },
    { key: 'Éducation physique', short: 'Sport' },
    { key: 'Découverte du monde', short: 'Découverte' },
    { key: 'Comportement / Vie de classe', short: 'Vie de classe' },
  ];
  readonly CX = 170;
  readonly CY = 160;
  readonly R = 120;
  readonly N = 6;

  enfants = signal<Eleve[]>([]);
  selectedChildId = signal<string | null>(null);
  selectedChildSummary = signal<ParentSummary | null>(null);
  sections = signal<Section[]>([]);
  childBadges = signal<Record<string, number>>({});
  summaryLoading = signal(false);
  absenceDate = signal(new Date().toISOString().slice(0, 10));
  absenceSession = signal<SessionPresence>('matin');
  absenceNote = signal('');
  absencePieceName = signal<string | null>(null);
  absenceDemandes = signal<AbsenceJustification[]>([]);
  absenceLoading = signal(false);
  absenceError = signal<string | null>(null);
  absenceSuccess = signal<string | null>(null);
  evenements = signal<Evenement[]>([]);
  messagesNonLus = signal(0);
  notifsNonLues = this.notifApi.unreadCount;
  loading = signal(true);
  exportingBulletinId = signal<string | null>(null);

  radarLightboxId = signal<string | null>(null);
  passeportEleveId = signal<string | null>(null);
  dernieresAnimations = signal<Animation[]>([]);
  paiementsHistorique = signal<PaiementHistorique[]>([]);
  telechargementRecuId = signal<string | null>(null);
  private readonly summaryCachePrefix = 'parent-summary';
  private readonly summaryCacheTtl = 5 * 60 * 1000;
  private readonly maxPrefetchedChildren = 3;
  private absencePiece: File | null = null;
  private absenceFileInput: HTMLInputElement | null = null;

  readonly moisActuel = new Date().getMonth() + 1;
  readonly anneeActuelle = new Date().getFullYear();

  ngOnInit(): void {
    if (this.auth.hasRole('ADMIN') || this.auth.hasRole('DIRECTEUR')) {
      void this.router.navigate(['/dashboard']);
      return;
    }
    if (this.auth.hasRole('ENSEIGNANT')) {
      void this.router.navigate(['/tableau-de-bord-enseignant']);
      return;
    }
    if (!this.auth.hasRole('PARENT')) {
      void this.router.navigate(['/eleves']);
      return;
    }
    // Bascule d'enfant depuis le sélecteur de la coque Aurore (query param
    // eleveId), en plus du sélecteur propre à cette page (inchangé).
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const eleveId = params.get('eleveId');
      if (eleveId && this.enfants().some((e) => e._id === eleveId)) {
        this.selectChild(eleveId);
      }
    });
    this.load();
  }

  load(): void {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

    forkJoin({
      enfants: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId).pipe(catchError(() => of<Section[]>([]))),
    }).subscribe({
      next: ({ enfants, sections }) => {
        this.enfants.set(enfants);
        this.sections.set(sections);
        if (enfants.length > 0) {
          const queryEleveId = this.route.snapshot.queryParamMap.get('eleveId');
          const fromQuery =
            queryEleveId && enfants.some((e) => e._id === queryEleveId) ? queryEleveId : null;
          const firstChildId = fromQuery ?? this.restoreSelectedChildId(enfants) ?? enfants[0]._id;
          this.selectedChildId.set(firstChildId);
          this.saveSelectedChildId(firstChildId);
          this.loadChildSummary(firstChildId);
          this.loadPaiements(firstChildId);
          this.loadParentAbsenceJustifications(firstChildId);
          this.prefetchOtherSummaries(enfants, firstChildId);
        } else {
          this.selectedChildId.set(null);
          this.selectedChildSummary.set(null);
          this.absenceDemandes.set([]);
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    this.agendaApi.getByEcole(this.ecoleId, today, in30).subscribe({
      next: (evts) => this.evenements.set(evts.filter((e) => e.visibleParents).slice(0, 5)),
    });

    this.messagesApi.countUnread(this.ecoleId).subscribe({
      next: (r) => this.messagesNonLus.set(r.nonLus),
    });

    this.animApi.getByEcole(this.ecoleId).subscribe({
      next: (list) => this.dernieresAnimations.set(list.slice(0, 4)),
    });

    this.notifApi.refresh(this.ecoleId);
  }

  selectChild(childId: string): void {
    if (this.selectedChildId() === childId) return;
    this.selectedChildId.set(childId);
    this.saveSelectedChildId(childId);
    this.resetAbsenceJustificationForm();
    this.absenceDemandes.set([]);
    this.loadChildSummary(childId);
    this.loadPaiements(childId);
    this.loadParentAbsenceJustifications(childId);
  }

  private loadParentAbsenceJustifications(childId: string): void {
    this.presencesApi.getMesJustifications(childId).subscribe({
      next: (demandes) => {
        if (this.selectedChildId() === childId) this.absenceDemandes.set(demandes);
      },
      error: () => {
        if (this.selectedChildId() === childId) this.absenceDemandes.set([]);
      },
    });
  }

  onAbsencePieceChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.absenceFileInput = input;
    const file = input.files?.[0] ?? null;
    this.absencePiece = file;
    this.absencePieceName.set(file?.name ?? null);
  }

  submitAbsenceJustification(): void {
    const childId = this.selectedChildId();
    if (!childId || this.absenceLoading()) return;

    const note = this.absenceNote().trim();
    if (!note && !this.absencePiece) {
      this.absenceError.set(this.ts.t('parentDashboard.absenceJustifNoteOuPiece'));
      this.absenceSuccess.set(null);
      return;
    }

    const formData = new FormData();
    formData.append('eleveId', childId);
    formData.append('date', this.absenceDate());
    formData.append('session', this.absenceSession());
    if (note) formData.append('note', note);
    if (this.absencePiece) formData.append('piece', this.absencePiece);

    this.absenceLoading.set(true);
    this.absenceError.set(null);
    this.absenceSuccess.set(null);
    this.presencesApi
      .declarerAbsenceJustifiee(
        formData,
        this.selectedChild ? `${this.selectedChild!.prenom} ${this.selectedChild!.nom}` : undefined,
      )
      .pipe(finalize(() => this.absenceLoading.set(false)))
      .subscribe({
        next: () => {
          if (this.selectedChildId() !== childId) return;
          this.resetAbsenceJustificationForm(false);
          this.absenceSuccess.set(this.ts.t('parentDashboard.absenceJustifEnvoyee'));
          this.loadParentAbsenceJustifications(childId);
        },
        error: (err) => {
          if (this.selectedChildId() !== childId) return;
          this.absenceError.set(
            err?.error?.message ?? this.ts.t('parentDashboard.absenceJustifErreur'),
          );
        },
      });
  }

  private resetAbsenceJustificationForm(clearMessages = true): void {
    this.absenceNote.set('');
    this.absencePiece = null;
    this.absencePieceName.set(null);
    if (this.absenceFileInput) this.absenceFileInput.value = '';
    if (clearMessages) {
      this.absenceError.set(null);
      this.absenceSuccess.set(null);
    }
  }

  private loadPaiements(childId: string): void {
    this.fraisApi.listPaiementsEleve(childId).subscribe({
      next: (paiements) => {
        if (this.selectedChildId() === childId) this.paiementsHistorique.set(paiements);
      },
      error: () => {
        if (this.selectedChildId() === childId) this.paiementsHistorique.set([]);
      },
    });
  }

  downloadRecuPaiement(paiement: PaiementHistorique): void {
    this.telechargementRecuId.set(paiement._id);
    this.fraisApi
      .downloadRecu(paiement._id)
      .pipe(finalize(() => this.telechargementRecuId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `recu-${paiement.numeroRecu}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => {},
      });
  }

  modePaiementLabel(mode: string): string {
    const map: Record<string, string> = {
      ESPECES: this.ts.t('parentDashboard.modeEspeces'),
      MOBILE_MONEY: this.ts.t('parentDashboard.modeMobileMoney'),
      VIREMENT: this.ts.t('parentDashboard.modeVirement'),
      CHEQUE: this.ts.t('parentDashboard.modeCheque'),
    };
    return map[mode] ?? mode;
  }

  private loadChildSummary(childId: string, refreshInBackground = true): void {
    const cached = this.loadSummaryFromCache(childId);
    if (cached) {
      this.selectedChildSummary.set(cached);
      this.messagesNonLus.set(cached.unreadMessages);
      this.updateChildBadge(childId, cached.notificationCount);
      if (refreshInBackground) {
        this.fetchChildSummary(childId, false);
      }
      return;
    }

    this.fetchChildSummary(childId, true);
  }

  private fetchChildSummary(childId: string, showLoading: boolean): void {
    if (showLoading) this.summaryLoading.set(true);

    this.parentApi
      .getSummary(childId, this.anneeActuelle, this.moisActuel)
      .pipe(
        finalize(() => {
          if (showLoading) this.summaryLoading.set(false);
        }),
      )
      .subscribe({
        next: (summary) => {
          if (this.selectedChildId() === childId) {
            this.selectedChildSummary.set(summary);
            this.messagesNonLus.set(summary.unreadMessages);
          }
          this.updateChildBadge(childId, summary.notificationCount);
          this.saveSummaryToCache(childId, summary);
        },
        error: () => {
          if (this.selectedChildId() === childId && showLoading) {
            this.selectedChildSummary.set(null);
          }
        },
      });
  }

  private getSummaryCacheKey(childId: string) {
    const user = this.auth.currentUser();
    return `${this.summaryCachePrefix}:${user?.ecoleId ?? 'no-school'}:${user?.userId ?? 'anonymous'}:${childId}`;
  }

  private getSelectedChildStorageKey(): string {
    const user = this.auth.currentUser();
    return `parent-selected-child:${user?.ecoleId ?? 'no-school'}:${user?.userId ?? 'anonymous'}`;
  }

  private loadSummaryFromCache(childId: string): ParentSummary | null {
    try {
      const raw = localStorage.getItem(this.getSummaryCacheKey(childId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { summary: ParentSummary; timestamp: number };
      if (Date.now() - parsed.timestamp > this.summaryCacheTtl) {
        localStorage.removeItem(this.getSummaryCacheKey(childId));
        return null;
      }
      return parsed.summary;
    } catch {
      localStorage.removeItem(this.getSummaryCacheKey(childId));
      return null;
    }
  }

  private saveSummaryToCache(childId: string, summary: ParentSummary): void {
    try {
      localStorage.setItem(
        this.getSummaryCacheKey(childId),
        JSON.stringify({ summary, timestamp: Date.now() }),
      );
    } catch {
      // ignore storage failures
    }
  }

  invalidateSelectedChildSummaryCache(): void {
    const childId = this.selectedChildId();
    if (!childId) return;
    try {
      localStorage.removeItem(this.getSummaryCacheKey(childId));
    } catch {
      // ignore storage failures
    }
  }

  private restoreSelectedChildId(enfants: Eleve[]): string | null {
    try {
      const stored = localStorage.getItem(this.getSelectedChildStorageKey());
      return stored && enfants.some((e) => e._id === stored) ? stored : null;
    } catch {
      return null;
    }
  }

  private saveSelectedChildId(childId: string): void {
    try {
      localStorage.setItem(this.getSelectedChildStorageKey(), childId);
    } catch {
      // ignore storage failures
    }
  }

  private prefetchOtherSummaries(enfants: Eleve[], selectedChildId: string): void {
    const toPrefetch = enfants
      .filter((enfant) => enfant._id !== selectedChildId)
      .slice(0, this.maxPrefetchedChildren);
    for (const enfant of toPrefetch) {
      const cached = this.loadSummaryFromCache(enfant._id);
      if (cached) {
        this.updateChildBadge(enfant._id, cached.notificationCount);
        continue;
      }
      this.parentApi.getSummary(enfant._id, this.anneeActuelle, this.moisActuel).subscribe({
        next: (summary) => {
          this.saveSummaryToCache(enfant._id, summary);
          this.updateChildBadge(enfant._id, summary.notificationCount);
        },
        error: () => {},
      });
    }
  }

  private updateChildBadge(childId: string, count: number): void {
    this.childBadges.update((badges) => ({ ...badges, [childId]: count }));
  }

  get selectedChild(): Eleve | undefined {
    return this.enfants().find((e) => e._id === this.selectedChildId());
  }

  sectionFor(enfantId: string): Section | null {
    const enfant = this.enfants().find((e) => e._id === enfantId);
    if (!enfant?.sectionId) return null;
    return this.sections().find((s) => s._id === enfant.sectionId) ?? null;
  }

  sectionBadgeLabel(section: Section | null): string {
    if (!section) return '';
    return `${section.niveau}${section.serie ? ` · ${section.serie}` : ''}`;
  }

  isSecondaryChild(enfantId: string): boolean {
    const section = this.sectionFor(enfantId);
    if (!section) return false;
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    return cycle === 'college' || cycle === 'lycee';
  }

  bulletinLabel(enfantId: string): string {
    return this.isSecondaryChild(enfantId)
      ? this.ts.t('parentDashboard.bulletinTrimestriel')
      : this.ts.t('parentDashboard.bulletinSimple');
  }

  bulletinRoute(enfant: Eleve): string | unknown[] {
    return this.isSecondaryChild(enfant._id) ? '/bulletin-trimestre' : ['/bulletin', enfant._id];
  }

  getAcquisFor(enfantId: string): Acquis[] {
    if (this.isSecondaryChild(enfantId)) {
      return [];
    }
    if (this.selectedChildId() === enfantId) {
      return this.selectedChildSummary()?.acquis ?? [];
    }
    return [];
  }

  getPresencesFor(enfantId: string): PresenceRecord[] {
    if (this.selectedChildId() === enfantId) {
      return this.selectedChildSummary()?.presences ?? [];
    }
    return [];
  }

  getResponsablesFor(enfantId: string): ResponsableLegal[] {
    if (this.selectedChildId() === enfantId) {
      return this.selectedChildSummary()?.responsables ?? [];
    }
    return [];
  }

  animCover(anim: Animation): string {
    const photo = anim.medias.find((m) => m.type === 'photo');
    return photo?.url ?? '';
  }

  // ── KPI par enfant ────────────────────────────────────────────────
  acquisCount(enfantId: string): number {
    return this.getAcquisFor(enfantId).filter((a) => a.niveau === 'acquis').length;
  }

  presentsCountFor(enfantId: string): number {
    return this.getPresencesFor(enfantId).filter((p) => this.isPresenceEffective(p.statut)).length;
  }

  absentsCountFor(enfantId: string): number {
    return this.getPresencesFor(enfantId).filter((p) => this.isAbsenceLike(p.statut)).length;
  }

  tauxPresenceFor(enfantId: string): number {
    const list = this.getPresencesFor(enfantId);
    return list.length > 0 ? Math.round((this.presentsCountFor(enfantId) / list.length) * 100) : 0;
  }

  // ── Badges de progression ────────────────────────────────────────
  progressBadge(enfantId: string): { icon: string; label: string } | null {
    const n = this.acquisCount(enfantId);
    if (n >= 30) return { icon: '🏆', label: this.ts.t('parentDashboard.badgeChampion') };
    if (n >= 20) return { icon: '🥇', label: this.ts.t('parentDashboard.badge20') };
    if (n >= 10) return { icon: '🥈', label: this.ts.t('parentDashboard.badge10') };
    if (n >= 5) return { icon: '⭐', label: this.ts.t('parentDashboard.badge5') };
    return null;
  }

  // ── Semaine en un coup d'œil ─────────────────────────────────────
  readonly weekDays = (() => {
    const today = new Date();
    const dayOfWeek = today.getDay(); // 0=dim
    const monday = new Date(today);
    monday.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    return Array.from({ length: 5 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return {
        iso: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 2),
        isToday: d.toDateString() === today.toDateString(),
      };
    });
  })();

  presenceStatusFor(enfantId: string, dateIso: string): 'present' | 'absent' | 'justifie' | 'none' {
    const record = this.getPresencesFor(enfantId).find((p) => p.date.slice(0, 10) === dateIso);
    if (!record) return 'none';
    if (record.statut === 'absent') return 'absent';
    if (record.statut === 'justifie') return 'justifie';
    return 'present';
  }

  todayPresenceStatus(): TodayPresenceStatus {
    return this.selectedChildSummary()?.todayPresence?.status ?? 'unknown';
  }

  todayPresenceClass(): 'present' | 'absent' | 'justifie' | 'none' {
    const status = this.todayPresenceStatus();
    if (status === 'cantine') return 'present';
    if (status === 'present' || status === 'absent' || status === 'justifie') return status;
    return 'none';
  }

  todayPresenceLabel(): string {
    const map: Record<TodayPresenceStatus, string> = {
      present: this.ts.t('parentDashboard.presentAujourdhui'),
      absent: this.ts.t('parentDashboard.absentAujourdhui'),
      justifie: this.ts.t('parentDashboard.absenceJustifiee'),
      cantine: this.ts.t('parentDashboard.presenceCantine'),
      unknown: this.ts.t('parentDashboard.pasEncorePointe'),
    };
    return map[this.todayPresenceStatus()];
  }

  absenceJustificationStatusLabel(statut: AbsenceJustification['statut']): string {
    const map: Record<AbsenceJustification['statut'], string> = {
      en_attente: this.ts.t('parentDashboard.absenceJustifEnAttente'),
      acceptee: this.ts.t('parentDashboard.absenceJustifAcceptee'),
      rejetee: this.ts.t('parentDashboard.absenceJustifRejetee'),
    };
    return map[statut];
  }

  absenceJustificationStatusClass(statut: AbsenceJustification['statut']): string {
    const map: Record<AbsenceJustification['statut'], string> = {
      en_attente: 'pending',
      acceptee: 'accepted',
      rejetee: 'rejected',
    };
    return map[statut];
  }

  recentAbsenceDemandes(): AbsenceJustification[] {
    return this.absenceDemandes().slice(0, 3);
  }

  cantineHistory(): CantineHistoryItem[] {
    return this.selectedChildSummary()?.cantineHistory ?? [];
  }

  repasLabel(value: CantineHistoryItem['repas']): string {
    const map: Record<NonNullable<CantineHistoryItem['repas']>, string> = {
      rien: this.ts.t('parentDashboard.repasRien'),
      peu: this.ts.t('parentDashboard.repasPeu'),
      bien: this.ts.t('parentDashboard.repasBien'),
      tout: this.ts.t('parentDashboard.repasTout'),
    };
    return value ? map[value] : this.ts.t('parentDashboard.repasNonRenseigne');
  }

  menuLabel(item: CantineHistoryItem): string {
    const menuCantine = this.normalizeMenuCantine(item.menuCantine);
    if (menuCantine.length > 0) return menuCantine.join(' · ');
    return (
      [item.platPrincipal, item.accompagnement, item.dessert, item.boisson]
        .filter(Boolean)
        .join(' · ') || 'Menu non renseigné'
    );
  }

  private normalizeMenuCantine(value: CantineHistoryItem['menuCantine']): string[] {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'string') {
      return value
        .split(/\s*(?:[·|,-]| - )\s*/g)
        .map((part) => part.trim())
        .filter(Boolean);
    }
    return [];
  }

  // ── Getters globaux (widget présences) ───────────────────────────
  get presentsCount(): number {
    return this.getPresencesFor(this.selectedChildId() ?? '').filter((p) =>
      this.isPresenceEffective(p.statut),
    ).length;
  }

  get absentsCount(): number {
    return this.getPresencesFor(this.selectedChildId() ?? '').filter((p) =>
      this.isAbsenceLike(p.statut),
    ).length;
  }

  get tauxPresence(): number {
    const all = this.getPresencesFor(this.selectedChildId() ?? '');
    return all.length > 0 ? Math.round((this.presentsCount / all.length) * 100) : 0;
  }

  get prenomLabel(): string {
    const u = this.auth.currentUser();
    if (u?.prenom) return u.prenom;
    const local = (u?.email ?? '').split('@')[0];
    const parts = local.split(/[._-]/);
    return parts[0] ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : local;
  }

  get dateLabel(): string {
    const localeMap: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-SA' };
    const locale = localeMap[this.ts.lang()] ?? 'fr-FR';
    return new Date().toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  exportBulletinPdf(enfant: Eleve): void {
    this.exportingBulletinId.set(enfant._id);
    this.elevesApi
      .exportDossierPdf(enfant._id)
      .pipe(finalize(() => this.exportingBulletinId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `bulletin-${enfant.prenom}-${enfant.nom}.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => {},
      });
  }

  formatDate(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
  }

  formatDateDay(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric' });
  }

  formatDateMonth(d: string): string {
    return new Date(d).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  }

  typeLabel(type: string): string {
    const known = [
      'ACTIVITE',
      'SORTIE',
      'REUNION',
      'RAPPEL',
      'CONGE',
      'INTERVENANT',
      'RYTHME',
      'AUTRE',
    ];
    return known.includes(type) ? this.ts.t(`eventTypes.${type}`) : type;
  }

  moisLabel(): string {
    return new Date(this.anneeActuelle, this.moisActuel - 1, 1).toLocaleDateString('fr-FR', {
      month: 'long',
      year: 'numeric',
    });
  }

  niveauLabel(n: string): string {
    const map: Record<string, string> = {
      acquis: 'acquis.acquis',
      en_cours: 'acquis.enCours',
      non_evalue: 'acquis.nonEvalue',
    };
    return map[n] ? this.ts.t(map[n]) : n;
  }

  genreLabel(g: string): string {
    return g === 'Fille' ? this.ts.t('genre.fille') : this.ts.t('genre.garcon');
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  typeResponsable(t: string): string {
    const key = (
      {
        pere: 'responsable.pere',
        mere: 'responsable.mere',
        tuteur: 'responsable.tuteur',
      } as Record<string, string>
    )[t];
    return key ? this.ts.t(key) : t;
  }

  respInitiales(r: ResponsableLegal): string {
    return `${r.prenom[0] ?? ''}${r.nom[0] ?? ''}`.toUpperCase();
  }

  typeColor(type: string): string {
    const map: Record<string, string> = {
      SORTIE: '#1565c0',
      REUNION: '#6a1b9a',
      CONGE: '#e53935',
      ACTIVITE: '#2e7d32',
      RAPPEL: '#fb8c00',
      INTERVENANT: '#00838f',
      RYTHME: '#546e7a',
      AUTRE: '#757575',
    };
    return map[type] ?? '#757575';
  }

  private isPresenceEffective(statut: string): boolean {
    return statut === 'present' || statut === 'cantine';
  }

  private isAbsenceLike(statut: string): boolean {
    return statut === 'absent' || statut === 'justifie';
  }

  // ── Radar SVG ────────────────────────────────────────────────────
  radarDataFor(acquis: Acquis[]) {
    return this.RADAR_DOMAINS.map(({ key, short }) => {
      const all = acquis.filter((a) => a.domaine === key);
      const acquired = all.filter((a) => a.niveau === 'acquis').length;
      return {
        key,
        short,
        pct: all.length > 0 ? acquired / all.length : 0,
        acquired,
        total: all.length,
      };
    });
  }

  radarPolygonFor(acquis: Acquis[]): string {
    return this.radarDataFor(acquis)
      .map((d, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / this.N;
        const r = this.R * d.pct;
        return `${this.CX + r * Math.cos(a)},${this.CY + r * Math.sin(a)}`;
      })
      .join(' ');
  }

  radarGrid(level: number): string {
    return Array.from({ length: this.N }, (_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / this.N;
      return `${this.CX + this.R * level * Math.cos(a)},${this.CY + this.R * level * Math.sin(a)}`;
    }).join(' ');
  }

  radarAxisEnd(i: number) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / this.N;
    return { x: this.CX + this.R * Math.cos(a), y: this.CY + this.R * Math.sin(a) };
  }

  radarLabel(i: number) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / this.N;
    const x = this.CX + (this.R + 28) * Math.cos(a);
    const y = this.CY + (this.R + 28) * Math.sin(a);
    const anchor = Math.cos(a) > 0.1 ? 'start' : Math.cos(a) < -0.1 ? 'end' : 'middle';
    return { x, y, anchor };
  }

  readonly GRID_LEVELS = [0.25, 0.5, 0.75, 1];
}
