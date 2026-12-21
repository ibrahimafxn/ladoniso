import { messageErreurApi } from '../../core/http/message-erreur';
import { SchoolModulesService } from '../../core/services/school-modules.service';
import { onSchoolUpdate } from '../../shared/utils/school-updates';
import { todayPresenceLabelKey } from './today-presence-label';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { createRequestScope } from '../../shared/utils/request-scope';
import { mealLabel, mealMenu } from '../../shared/utils/parent-meal';
import { downloadBlob } from '../../shared/utils/download-blob';
import { Component, DestroyRef, inject, signal, computed, effect, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, Subscription, timeout } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { Acquis } from '../../core/services/acquis-api.service';
import {
  AbsenceJustification,
  PresenceRecord,
  PresencesApiService,
  SessionPresence,
} from '../../core/services/presences-api.service';
import {
  CantineHistoryItem,
  ParentApiService,
  ParentSummary,
  TodayPresenceStatus,
} from '../../core/services/parent-api.service';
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
  readonly schoolModules = inject(SchoolModulesService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private readonly pwaBranding = inject(PwaBrandingService);
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  readonly childrenError = signal(false);
  readonly summaryError = signal(false);
  readonly downloadError = signal(false);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private preferences = inject(PreferencesService);
  /** Mise en page dédiée (topbar/nav Aurore déjà affichés par la coque, cf. app.ts) */
  readonly auroreActive = computed(() => this.preferences.preferences().palette === 'aurore');
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private parentApi = inject(ParentApiService);
  private presencesApi = inject(PresencesApiService);
  private animApi = inject(AnimationsApiService);
  private fraisApi = inject(FraisApiService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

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
  readonly evenements = computed(() => this.selectedChildSummary()?.upcomingEvents ?? []);
  readonly messagesNonLus = inject(UnreadMessagesService).count;
  loading = signal(true);
  exportingDossierId = signal<string | null>(null);

  radarLightboxId = signal<string | null>(null);
  passeportEleveId = signal<string | null>(null);
  dernieresAnimations = signal<Animation[]>([]);
  paiementsHistorique = signal<PaiementHistorique[]>([]);
  telechargementRecuId = signal<string | null>(null);
  private readonly summaryCachePrefix = 'parent-summary';
  private readonly summaryCacheTtl = 5 * 60 * 1000;
  private selectionVersion = 0;
  private absencePiece: File | null = null;
  private absenceFileInput: HTMLInputElement | null = null;

  readonly moisActuel = new Date().getMonth() + 1;
  readonly anneeActuelle = new Date().getFullYear();

  constructor() {
    // Les données propres à la présentation classique ne sont demandées
    // qu’à son affichage, y compris si le parent change de thème en cours de visite.
    let classicLoaded = false;
    effect(() => {
      const childId = this.selectedChildId();
      if (!childId || this.auroreActive()) return;
      if (!classicLoaded) {
        classicLoaded = true;
        this.loadClassicData();
      }
      this.loadPaiements(childId);
    });
  }

  private loadClassicData(): void {
    this.sectionsApi
      .getByEcole(this.ecoleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sections) => this.sections.set(sections),
        error: () => this.sections.set([]),
      });
    this.animApi
      .getByEcole(this.ecoleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => this.dernieresAnimations.set(list.slice(0, 4)),
        error: () => this.dernieresAnimations.set([]),
      });
  }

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
    onSchoolUpdate(this.destroyRef, () => {
      const child = this.selectedChildId();
      if (child && !this.summaryLoading()) this.loadChildSummary(child, true);
    });
    // Prendre en compte un lien vers un enfant sans recréer la page.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const eleveId = params.get('eleveId');
      if (eleveId && this.enfants().some((e) => e._id === eleveId)) {
        this.selectChild(eleveId);
      }
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.childrenError.set(false);
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (enfants) => {
          this.enfants.set(enfants);
          if (enfants.length > 0) {
            this.selectChild(this.selection.initial(enfants));
          } else {
            this.selectedChildId.set(null);
            this.selectedChildSummary.set(null);
            this.absenceDemandes.set([]);
          }
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.childrenError.set(true);
        },
      });
  }

  selectChild(childId: string): void {
    if (this.selectedChildId() === childId || !this.enfants().some((e) => e._id === childId))
      return;
    this.selectionVersion++;
    this.childReads.cancel();
    this.radarLightboxId.set(null);
    this.passeportEleveId.set(null);
    this.downloadError.set(false);
    this.selectedChildId.set(childId);
    this.selection.remember(childId);
    this.paiementsHistorique.set([]);
    this.resetAbsenceJustificationForm();
    this.absenceDemandes.set([]);
    this.loadChildSummary(childId);
    this.loadParentAbsenceJustifications(childId);
  }

  private loadParentAbsenceJustifications(childId: string): void {
    this.presencesApi
      .getMesJustifications(childId)
      .pipe(this.childReads.untilCancelled())
      .subscribe({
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
    if (!childId || this.absenceLoading() || !this.absenceDate()) return;
    const version = this.selectionVersion;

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
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.absenceLoading.set(false)),
      )
      .subscribe({
        next: () => {
          if (this.selectedChildId() !== childId) return;
          if (version !== this.selectionVersion) {
            this.loadParentAbsenceJustifications(childId);
            return;
          }
          this.resetAbsenceJustificationForm(false);
          this.absenceSuccess.set(this.ts.t('parentDashboard.absenceJustifEnvoyee'));
          this.loadParentAbsenceJustifications(childId);
        },
        error: (err) => {
          if (version !== this.selectionVersion) return;
          this.absenceError.set(
            messageErreurApi(err, this.ts.t('parentDashboard.absenceJustifErreur')),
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
      this.absenceDate.set(new Date().toISOString().slice(0, 10));
      this.absenceSession.set('matin');
      this.absenceError.set(null);
      this.absenceSuccess.set(null);
    }
  }

  private loadPaiements(childId: string): void {
    this.fraisApi
      .listPaiementsEleve(childId)
      .pipe(this.childReads.untilCancelled())
      .subscribe({
        next: (paiements) => {
          if (this.selectedChildId() === childId) this.paiementsHistorique.set(paiements);
        },
        error: () => {
          if (this.selectedChildId() === childId) this.paiementsHistorique.set([]);
        },
      });
  }

  downloadRecuPaiement(paiement: PaiementHistorique): void {
    if (this.telechargementRecuId()) return;
    this.downloadError.set(false);
    this.telechargementRecuId.set(paiement._id);
    this.fraisApi
      .downloadRecu(paiement._id)
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.telechargementRecuId.set(null)),
      )
      .subscribe({
        next: (blob) => downloadBlob(blob, `recu-${paiement.numeroRecu}.pdf`),
        error: () => this.downloadError.set(true),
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

  retry(): void {
    const id = this.selectedChildId();
    if (id) this.loadChildSummary(id);
    else this.load();
  }

  private summaryRequest?: Subscription;
  private loadChildSummary(childId: string, background = false): void {
    this.summaryRequest?.unsubscribe();
    this.summaryError.set(false);
    const cached = background ? this.selectedChildSummary() : this.loadSummaryFromCache(childId);
    this.selectedChildSummary.set(cached);
    this.summaryLoading.set(!cached);
    if (cached) this.updateChildBadge(childId, cached.notificationCount);
    this.summaryRequest = this.parentApi
      .getSummary(childId, this.anneeActuelle, this.moisActuel)
      .pipe(
        timeout(18000),
        this.childReads.untilCancelled(),
        finalize(() => {
          if (this.selectedChildId() === childId) this.summaryLoading.set(false);
        }),
      )
      .subscribe({
        next: (summary) => {
          if (this.selectedChildId() === childId) this.selectedChildSummary.set(summary);
          this.updateChildBadge(childId, summary.notificationCount);
          if (!summary.indisponibles?.length) this.saveSummaryToCache(childId, summary);
          else this.invalidateSelectedChildSummaryCache();
        },
        error: (err) => {
          this.summaryError.set(true);
          if ([401, 403, 404].includes(err?.status)) {
            this.selectedChildSummary.set(null);
            this.invalidateSelectedChildSummaryCache();
          }
        },
      });
  }

  private getSummaryCacheKey(childId: string) {
    const user = this.auth.currentUser();
    return `${this.summaryCachePrefix}:${user?.ecoleId ?? 'no-school'}:${user?.userId ?? 'anonymous'}:${childId}`;
  }

  private loadSummaryFromCache(childId: string): ParentSummary | null {
    try {
      const raw = localStorage.getItem(this.getSummaryCacheKey(childId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { summary: ParentSummary; timestamp: number };
      if (
        parsed.summary?.eleve?._id !== childId ||
        !Number.isFinite(parsed.timestamp) ||
        Date.now() - parsed.timestamp > this.summaryCacheTtl ||
        new Date(parsed.timestamp).toDateString() !== new Date().toDateString()
      ) {
        localStorage.removeItem(this.getSummaryCacheKey(childId));
        return null;
      }
      return parsed.summary;
    } catch {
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

  animCover(anim: Animation): string {
    const photo = anim.medias.find((m) => m.type === 'photo');
    return photo?.url ?? '';
  }

  // ── KPI par enfant ────────────────────────────────────────────────
  acquisCount(enfantId: string): number {
    return this.getAcquisFor(enfantId).filter((a) => a.niveau === 'acquis').length;
  }

  private readonly attendance = computed(() => {
    const records = this.selectedChildSummary()?.presences ?? [];
    const present = records.filter((p) => p.statut === 'present' || p.statut === 'cantine').length;
    const absent = records.filter((p) => p.statut === 'absent' || p.statut === 'justifie').length;
    return {
      present,
      absent,
      rate: records.length ? Math.round((100 * present) / records.length) : 0,
    };
  });

  presentsCountFor(id: string) {
    return id === this.selectedChildId() ? this.attendance().present : 0;
  }
  absentsCountFor(id: string) {
    return id === this.selectedChildId() ? this.attendance().absent : 0;
  }
  tauxPresenceFor(id: string) {
    return id === this.selectedChildId() ? this.attendance().rate : 0;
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
    const sessions = this.getPresencesFor(enfantId).filter((p) => p.date.slice(0, 10) === dateIso);
    if (sessions.some((p) => p.statut === 'absent')) return 'absent';
    if (sessions.some((p) => p.statut === 'present')) return 'present';
    if (sessions.some((p) => p.statut === 'justifie')) return 'justifie';
    return sessions.length ? 'present' : 'none';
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
    return this.ts.t(todayPresenceLabelKey(this.selectedChildSummary()));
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
    return mealLabel(this.ts, value);
  }

  menuLabel(item: CantineHistoryItem): string {
    return mealMenu(item) || 'Menu non renseigné';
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

  exportDossierPdf(enfant: Eleve): void {
    if (this.exportingDossierId()) return;
    this.downloadError.set(false);
    this.exportingDossierId.set(enfant._id);
    this.elevesApi
      .exportDossierPdf(enfant._id)
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.exportingDossierId.set(null)),
      )
      .subscribe({
        next: (blob) => downloadBlob(blob, `dossier-${enfant.prenom}-${enfant.nom}.pdf`),
        error: () => this.downloadError.set(true),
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

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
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

  // ── Radar SVG ────────────────────────────────────────────────────
  readonly radarData = computed(() => {
    const acquis = this.getAcquisFor(this.selectedChildId() ?? '');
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
  });

  radarPolygon(): string {
    return this.radarData()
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
