import {
  Component,
  computed,
  inject,
  signal,
  OnInit,
  OnDestroy,
  ElementRef,
  HostListener,
} from '@angular/core';
import { RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { CommonModule } from '@angular/common';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { AgendaBadgeService } from '../../core/services/agenda-badge.service';
import { TranslationService } from '../../core/services/translation.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { RoleUiService } from '../../core/services/role-ui.service';
import {
  UserJourneyService,
  type JourneyBadgeKind,
  type JourneyNavGroup,
  type JourneyNavLink,
} from '../../core/services/user-journey.service';
import {
  NIVEAU_TO_CYCLE,
  SectionsApiService,
  Section,
} from '../../core/services/sections-api.service';

const ROLE_I18N_KEYS: Record<string, string> = {
  ADMIN: 'roles.admin',
  DIRECTEUR: 'roles.directeur',
  ENSEIGNANT: 'roles.enseignant',
  ATSEM: 'roles.atsem',
  SURVEILLANT: 'roles.surveillant',
  PARENT: 'roles.parent',
};

// Labels « en dur » pour les rôles institutionnels (pas d'i18n nécessaire).
const ROLE_TUTELLE_LABELS: Record<string, string> = {
  SUPERVISEUR_MENA: 'Cabinet Ministériel MENA-CI',
  SUPERVISEUR_DRENA: 'Direction Régionale (DRENA)',
  SUPERVISEUR_IEPP: 'Inspection (IEPP)',
  MINISTRE: 'Ministre',
  DGPE: 'DGPE',
  DPS: 'DPS / STATMEN',
  DISI: 'DISI',
  DREN: 'Direction Régionale (DREN)',
  DRH: 'DRH',
  DAFP: 'DAFP',
  DESPS: 'DESPS',
  DPFC: 'DPFC',
  DECO: 'DECO',
  DELC: 'DELC',
  DOB: 'DOB',
  DMOSS: 'DMOSS',
  DVS: 'DVS',
  DTSI: 'DTSI',
  SUPER_ADMIN: 'Administration plateforme DONISO',
};

const DIRECTION_CENTRALE_ROLES = [
  'DRH',
  'DAFP',
  'DESPS',
  'DPFC',
  'DECO',
  'DELC',
  'DOB',
  'DMOSS',
  'DVS',
  'DTSI',
];

@Component({
  selector: 'app-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, CommonModule],
  templateUrl: './nav.component.html',
})
export class NavComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private elementRef = inject(ElementRef<HTMLElement>);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private unreadMessages = inject(UnreadMessagesService);
  private agendaBadge = inject(AgendaBadgeService);
  private notifApi = inject(NotificationsApiService);
  private router = inject(Router);
  private journey = inject(UserJourneyService);
  readonly preferences = inject(PreferencesService);
  private readonly pwaBranding = inject(PwaBrandingService);
  readonly roleUi = inject(RoleUiService);
  readonly ts = inject(TranslationService);
  readonly schoolBranding = this.pwaBranding.currentBranding;
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;

  readonly agendaBadgeCount = this.agendaBadge.count;
  readonly notifCount = this.notifApi.unreadCount;
  private parentSecondaryOnly = signal(false);

  navOpen = signal(this.isDesktopViewport());

  toggleNav(): void {
    this.navOpen.update((v) => !v);
  }
  closeNav(): void {
    if (!this.isDesktopViewport()) this.navOpen.set(false);
  }

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  toggleLang(): void {
    const cycle: Record<string, 'fr' | 'ar' | 'en'> = { fr: 'ar', ar: 'en', en: 'fr' };
    void this.ts.setLang(cycle[this.ts.lang()]);
  }

  openPreferences(): void {
    this.preferences.openPanel();
    this.closeNav();
  }

  isDarkModeActive(): boolean {
    return this.preferences.effectiveTheme() === 'dark';
  }

  themeToggleLabel(): string {
    return this.isDarkModeActive() ? this.ts.t('nav.modeClair') : this.ts.t('nav.modeSombre');
  }

  themeToggleIcon(): string {
    return this.isDarkModeActive() ? '☀️' : '🌙';
  }

  toggleDarkMode(): void {
    this.preferences.toggleTheme();
    this.closeNav();
  }

  // Horloge
  heureActuelle = signal('');
  dateActuelle = signal('');
  private clockInterval?: ReturnType<typeof setInterval>;
  private unreadInterval?: ReturnType<typeof setInterval>;
  private routerSub?: Subscription;

  readonly unreadCount = this.unreadMessages.count;

  get user() {
    return this.auth.currentUser();
  }

  get initiales(): string {
    const email = this.user?.email ?? '';
    const parts = email.split('@')[0].split(/[._-]/);
    return (
      parts
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || '?'
    );
  }

  get roleLabel(): string {
    const roles = this.user?.roles ?? [];
    // Priorité aux rôles institutionnels (un superviseur MENA n'est pas
    // affiché comme "PARENT" même si le label de ce dernier serait techniquement matchable).
    for (const r of [
      'SUPER_ADMIN',
      'SUPERVISEUR_MENA',
      'SUPERVISEUR_DRENA',
      'SUPERVISEUR_IEPP',
      'MINISTRE',
      'DGPE',
      'DPS',
      'DISI',
      'DREN',
      ...DIRECTION_CENTRALE_ROLES,
    ]) {
      if (roles.includes(r as never)) return ROLE_TUTELLE_LABELS[r];
    }
    for (const r of ['ADMIN', 'DIRECTEUR', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'PARENT']) {
      if (roles.includes(r as never)) return this.ts.t(ROLE_I18N_KEYS[r]);
    }
    return '';
  }

  get avatarColor(): string {
    const colors = ['#4f46e5', '#10b981', '#7c3aed', '#f59e0b', '#0891b2', '#ef4444'];
    const idx = (this.user?.email ?? '').charCodeAt(0) % colors.length;
    return colors[idx];
  }

  isDirecteurOrAdmin(): boolean {
    return this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN');
  }
  isAdmin(): boolean {
    return this.auth.hasRole('ADMIN');
  }
  isParent(): boolean {
    return this.roleUi.isParent();
  }
  isEnseignant(): boolean {
    return this.roleUi.isTeacher();
  }
  isStaff(): boolean {
    return !this.isParent();
  }
  isSuperviseur(): boolean {
    return this.roleUi.isTerritory();
  }
  isMena(): boolean {
    return this.roleUi.isMinistry();
  }
  /** Administration plateforme DONISO — accès console multi-tenant. */
  isSuperAdmin(): boolean {
    return this.roleUi.isPlatform();
  }
  /** Autorité de tutelle ou éditeur — pas attaché à une école. */
  isTutelle(): boolean {
    return this.roleUi.isInstitution();
  }

  // ── Modèle de menu ─────────────────────────────────────────────────────
  /**
   * Liens directs affichés en tête, hors groupe (tableau de bord, pilotage,
   * ou — pour les autorités de tutelle — l'intégralité de leur menu allégé).
   */
  readonly soloLinks = computed<JourneyNavLink[]>(() => {
    const roles = this.auth.currentUser()?.roles ?? [];
    return this.journey.soloLinksFor(roles);
  });

  /**
   * École purement préscolaire (crèche/maternelle) : le menu pédagogie
   * oriente vers le bulletin de compétences plutôt que le bulletin /20.
   * Dérivé du branding école déjà chargé (typeEtablissement).
   */
  private readonly preschoolOnly = computed(() => {
    const type = this.schoolBranding()?.typeEtablissement;
    return type === 'prescolaire' || type === 'maternelle';
  });

  /** Groupes repliables — vide pour les autorités de tutelle. */
  readonly menuGroups = computed<JourneyNavGroup[]>(() => {
    const roles = this.auth.currentUser()?.roles ?? [];
    return this.journey.menuGroupsFor(roles, {
      parentSecondaryOnly: this.parentSecondaryOnly(),
      preschoolOnly: this.preschoolOnly(),
    });
  });

  /** URL courante — sert à détecter le groupe actif. */
  private currentUrl = signal('/');
  /** Surcharges manuelles d'ouverture par id de groupe (clic utilisateur). */
  private openOverrides = signal<Record<string, boolean>>({});

  /**
   * Résout les routes du menu dans l'espace canonique de l'école.
   */
  navRoute(link: JourneyNavLink): string {
    const route = link.route;
    if (!route.startsWith('/')) return route;
    if (this.isTutelle() || this.isSuperAdmin()) return route;

    const slug = this.user?.ecoleSlug?.trim() || this.schoolBranding()?.slug?.trim() || '';

    if (!slug) return route;

    const prefix = `/${slug}/logiciel`;
    if (route === prefix || route.startsWith(`${prefix}/`)) return route;

    return `${prefix}${route}`;
  }

  /** Libellé final d'un lien (i18n ou littéral). */
  linkLabel(link: JourneyNavLink): string {
    return link.labelKey ? this.ts.t(link.labelKey) : (link.label ?? '');
  }

  /** Compteur de pastille pour un type de badge donné. */
  badgeCount(kind: JourneyBadgeKind | undefined): number {
    if (kind === 'messages') return this.unreadCount();
    if (kind === 'notifications') return this.notifCount();
    if (kind === 'agenda') return this.isParent() ? this.agendaBadgeCount() : 0;
    return 0;
  }

  /** Somme des pastilles d'un groupe — affichée quand il est replié. */
  groupBadge(group: JourneyNavGroup): number {
    return group.links.reduce((sum, l) => sum + this.badgeCount(l.badge), 0);
  }

  /** Vrai si la page courante appartient au groupe. */
  isGroupActive(group: JourneyNavGroup): boolean {
    const url = this.currentUrl();
    return group.links.some((link) => {
      const route = this.navRoute(link);
      return url === route || url.startsWith(route + '/');
    });
  }

  /** Un groupe est ouvert s'il a été déplié, ou (par défaut) s'il est actif. */
  isGroupOpen(group: JourneyNavGroup): boolean {
    const override = this.openOverrides()[group.id];
    return override === undefined ? this.isGroupActive(group) : override;
  }

  toggleGroup(group: JourneyNavGroup): void {
    const open = this.isGroupOpen(group);
    this.openOverrides.update((m) => ({ ...m, [group.id]: !open }));
  }

  ngOnInit(): void {
    this.tickClock();
    this.clockInterval = setInterval(() => this.tickClock(), 1000);
    this.loadUnread();
    this.unreadInterval = setInterval(() => this.loadUnread(), 60_000);
    if (this.isParent()) {
      this.loadParentSecondaryVisibility();
    }

    this.currentUrl.set(this.router.url);
    this.routerSub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe((e) => this.currentUrl.set((e as NavigationEnd).urlAfterRedirects));
  }

  ngOnDestroy(): void {
    clearInterval(this.clockInterval);
    clearInterval(this.unreadInterval);
    this.routerSub?.unsubscribe();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.navOpen() || this.isDesktopViewport()) return;
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.closeNav();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.syncNavWithViewport();
  }

  private tickClock(): void {
    const localeMap: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-SA' };
    const locale = localeMap[this.ts.lang()] ?? 'fr-FR';
    const now = new Date();
    this.heureActuelle.set(
      now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    );
    this.dateActuelle.set(
      now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    );
  }

  private loadUnread(): void {
    const ecoleId = this.user?.ecoleId;
    if (!ecoleId) return;
    this.unreadMessages.refresh(ecoleId);
    this.notifApi.refresh(ecoleId);
    if (this.isParent()) this.agendaBadge.refresh(ecoleId);
  }

  private loadParentSecondaryVisibility(): void {
    const ecoleId = this.user?.ecoleId;
    if (!ecoleId) return;

    forkJoin({
      enfants: this.elevesApi.getEleves(ecoleId).pipe(catchError(() => of<Eleve[]>([]))),
      sections: this.sectionsApi.getByEcole(ecoleId).pipe(catchError(() => of<Section[]>([]))),
    }).subscribe({
      next: ({ enfants, sections }) => {
        const childSections = enfants
          .map((enfant) =>
            enfant.sectionId
              ? (sections.find((section) => section._id === enfant.sectionId) ?? null)
              : null,
          )
          .filter((section): section is Section => section !== null);

        const hasChild = childSections.length > 0;
        const allSecondary =
          hasChild &&
          childSections.every((section) => {
            const cycle = NIVEAU_TO_CYCLE[section.niveau];
            return cycle === 'college' || cycle === 'lycee';
          });

        this.parentSecondaryOnly.set(allSecondary);
      },
      error: () => this.parentSecondaryOnly.set(false),
    });
  }

  goSearch(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const input = form.querySelector('input') as HTMLInputElement;
    const q = input.value.trim();
    if (q) {
      void this.router.navigate(['/recherche'], { queryParams: { q } });
      input.value = '';
      this.closeNav();
    }
  }

  logout(): void {
    this.auth.logout();
  }

  private isDesktopViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth > 768;
  }

  private syncNavWithViewport(): void {
    if (this.isDesktopViewport()) {
      this.navOpen.set(true);
    } else {
      this.navOpen.set(false);
    }
  }
}
