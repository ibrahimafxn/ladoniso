import { TenantThemeService } from '../../../core/services/tenant-theme.service';
import { CommonModule, DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, skip, Subscription } from 'rxjs';
import {
  destinationAudience,
  loginAudience,
  LoginAudience,
} from '../../../core/auth/login-audience';
import {
  InscriptionsPubliquesApiService,
  CampagnePublique,
} from '../../../core/services/inscriptions-publiques-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { needsMfaChallenge } from '../../../core/auth/mfa-policy';
import { TranslationService } from '../../../core/services/translation.service';
import { SchoolLoginBranding, SchoolsApiService } from '../../../core/services/schools-api.service';
import { PwaBrandingService } from '../../../core/services/pwa-branding.service';
import { UserJourneyService } from '../../../core/services/user-journey.service';
import { sanitizeReturnUrl } from '../../../core/auth/return-url';
import { synchroniserDialogueModal } from '../../../core/model/dialogue-modal';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ActionButtonDirective],
  templateUrl: './login.component.html',
  styleUrls: [
    './login.component.scss',
    './login.school-themes.scss',
    './login.invitation-dialogue.scss',
  ],
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private document = inject(DOCUMENT);
  private destroyRef = inject(DestroyRef);
  private schoolsApi = inject(SchoolsApiService);
  private pwaBranding = inject(PwaBrandingService);
  private journey = inject(UserJourneyService);
  readonly ts = inject(TranslationService);

  email = signal('');
  password = signal('');
  loading = signal(false);
  error = signal<string | null>(null);
  showPassword = signal(false);
  audience = signal<LoginAudience>(
    loginAudience(this.route.snapshot.queryParamMap.get('audience')),
  );
  schoolBranding = signal<SchoolLoginBranding | null>(null);
  brandingLoading = signal(false);
  pwaInstalled = signal(false);
  pwaInstalling = signal(false);
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private installPromptAvailable = signal(false);
  readonly audienceIsFamily = computed(() => this.audience() === 'family');
  readonly canSubmit = computed(
    () => !this.loading() && (!this.isSchoolLogin() || !!this.schoolId()),
  );
  readonly showFamilyInstallPanel = computed(
    () => this.audienceIsFamily() && this.isSchoolLogin() && !this.pwaInstalled(),
  );
  readonly canInstallPwa = computed(() => this.installPromptAvailable() && !this.pwaInstalled());
  readonly pwaInstallHintKey = computed(() =>
    this.canInstallPwa()
      ? 'login.pwa.readyHint'
      : this.isIosDevice()
        ? 'login.pwa.iosHint'
        : 'login.pwa.manualHint',
  );
  readonly pwaManualStepKeys = computed(() =>
    this.isIosDevice()
      ? ['login.pwa.iosStepShare', 'login.pwa.iosStepHome']
      : ['login.pwa.androidStepMenu', 'login.pwa.androidStepHome'],
  );
  /** Slug lisible du portail (`/login/:slug`), le cas échéant. */
  private readonly routeSlug = signal(this.route.snapshot.paramMap.get('slug'));
  get slug(): string | null {
    return this.routeSlug();
  }
  private brandingRequest?: Subscription;
  readonly effectiveSchoolBranding = this.schoolBranding;
  private readonly tenantTheme = inject(TenantThemeService);
  readonly portalPreset = computed(() => this.tenantTheme.presetId(this.effectiveSchoolBranding()));
  readonly portalColors = computed(() => this.portalPreset() === 'cossef'
    ? this.tenantTheme.cssVariables(this.effectiveSchoolBranding())
    : {});
  readonly failedLogoUrl = signal<string | null>(null);
  readonly failedVisualUrl = signal<string | null>(null);
  /** Id d'école : issu du param `:schoolId` ou résolu depuis le branding par slug. */
  private schoolId = signal<string | null>(this.route.snapshot.paramMap.get('schoolId'));
  readonly isSchoolLogin = computed(
    () => !!this.schoolBranding() || !!this.schoolId() || !!this.slug,
  );
  readonly isLadonisoSchool = computed(() =>
    this.pwaBranding.isLadonisoSchool(this.effectiveSchoolBranding()),
  );
  readonly isJinSchool = computed(() =>
    this.pwaBranding.isJinSchool(this.effectiveSchoolBranding()),
  );
  readonly isHillsViewSchool = computed(() =>
    this.pwaBranding.isHillsViewSchool(this.effectiveSchoolBranding()),
  );
  readonly isMinistryLogin = computed(() => !this.isSchoolLogin());
  readonly loginPageClass = computed(() => (this.isSchoolLogin() ? 'school' : 'platform'));
  readonly resolvedSchoolSlug = computed(
    () => this.effectiveSchoolBranding()?.slug?.trim() || this.slug?.trim() || null,
  );
  private readonly inscriptions = inject(InscriptionsPubliquesApiService);
  private readonly campagne = signal<CampagnePublique | null>(null);
  readonly campagneInscription = computed(() => {
    const campagne = this.campagne();
    return this.audienceIsFamily() &&
      campagne?.slug === this.resolvedSchoolSlug() &&
      campagne?.typesDemandeOuverts.includes('INSCRIPTION')
      ? campagne
      : null;
  });

  // ── Invitation & Inscription ──
  readonly dialogueInvitation = viewChild<ElementRef<HTMLDialogElement>>(
    'dialogueInvitationParent',
  );
  readonly invitationModalOuverte = signal(false);
  readonly invitationCode = signal('');
  readonly invitationErreur = signal<string | null>(null);

  ouvrirModalInvitation(): void {
    this.invitationErreur.set(null);
    this.invitationCode.set('');
    this.invitationModalOuverte.set(true);
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, true);
  }

  fermerModalInvitation(): void {
    synchroniserDialogueModal(this.dialogueInvitation()?.nativeElement, false);
    this.invitationModalOuverte.set(false);
  }

  fermerInvitationParFond(evenement: MouseEvent): void {
    if (evenement.target === this.dialogueInvitation()?.nativeElement) {
      this.fermerModalInvitation();
    }
  }

  activerInvitation(): void {
    const raw = this.invitationCode().trim();
    if (!raw) {
      this.invitationErreur.set('Veuillez saisir votre code ou lien d’invitation.');
      return;
    }

    let token = raw;
    const targetSlug = this.resolvedSchoolSlug();
    if (!targetSlug) return;

    // Extraction robuste si URL ou paramètres collés
    if (raw.includes('token=')) {
      try {
        const urlObj = new URL(raw.startsWith('http') ? raw : `http://localhost/${raw}`);
        const extractedToken = urlObj.searchParams.get('token');
        if (extractedToken) {
          token = extractedToken;
        }
        const match = urlObj.pathname.match(/\/invitation\/([^/?#]+)/);
        if (match && match[1]) {
          if (match[1] !== targetSlug) {
            this.invitationErreur.set('Cette invitation concerne un autre établissement.');
            return;
          }
        }
      } catch {
        const match = raw.match(/token=([a-zA-Z0-9_-]+)/);
        if (match && match[1]) {
          token = match[1];
        }
      }
    }

    this.fermerModalInvitation();
    void this.router.navigate(['/invitation', targetSlug], {
      queryParams: { token },
    });
  }

  seConnecterPourInscription(): void {
    this.fermerModalInvitation();
    const slug = this.resolvedSchoolSlug();
    if (!slug) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { audience: 'family', returnUrl: `/${slug}/logiciel/inscription` },
      queryParamsHandling: 'merge',
    });
    const emailEl = this.document.querySelector<HTMLInputElement>('input[type="email"]');
    if (emailEl) {
      emailEl.focus();
    }
  }

  constructor() {
    effect((onCleanup) => {
      const slug = this.resolvedSchoolSlug();
      this.campagne.set(null);
      if (!slug || !this.audienceIsFamily()) return;
      const request = this.inscriptions.campagne(slug).subscribe({
        next: (campagne) => this.campagne.set(campagne),
        error: () => this.campagne.set(null),
      });
      onCleanup(() => request.unsubscribe());
    });
    this.bindPwaInstallEvents();
    this.initialiserEcole();
    // Angular réutilise le composant lorsque seuls les paramètres changent.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const audience = loginAudience(params.get('audience'));
      if (audience === this.audience()) return;
      this.reinitialiserFormulaire();
      this.audience.set(audience);
    });
    this.route.paramMap.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.brandingRequest?.unsubscribe();
      this.reinitialiserFormulaire();
      this.routeSlug.set(params.get('slug'));
      this.schoolId.set(params.get('schoolId'));
      this.schoolBranding.set(null);
      this.initialiserEcole();
    });
  }

  private reinitialiserFormulaire(): void {
    this.email.set('');
    this.password.set('');
    this.showPassword.set(false);
    this.error.set(null);
    if (this.invitationModalOuverte()) this.fermerModalInvitation();
  }

  private initialiserEcole(): void {
    const cacheKey = this.schoolId() ?? this.slug;
    if (cacheKey) {
      const cachedBranding = this.pwaBranding.getCachedLoginBranding(cacheKey);
      if (cachedBranding) {
        this.adoptSchoolBranding(cachedBranding, this.schoolId(), cacheKey);
      }
    }
    this.refreshPwaInstalledState();
    this.loadSchoolBranding();
  }

  setAudience(audience: LoginAudience): void {
    if (this.loading() || audience === this.audience()) return;
    // Un changement volontaire d’espace abandonne la destination précédente.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: audience === 'family' ? { audience: 'family' } : {},
      queryParamsHandling: 'replace',
    });
  }

  async installPwa(): Promise<void> {
    if (!this.deferredInstallPrompt || this.pwaInstalling()) return;

    const prompt = this.deferredInstallPrompt;
    this.deferredInstallPrompt = null;
    this.installPromptAvailable.set(false);
    this.pwaInstalling.set(true);

    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.markCurrentPwaInstalled();
      }
    } finally {
      this.pwaInstalling.set(false);
    }
  }

  confirmPwaInstalled(): void {
    this.markCurrentPwaInstalled();
  }

  contentKey(key: string): string {
    return this.audienceIsFamily() ? `login.family.${key}` : `login.${key}`;
  }

  displayName(): string {
    if (this.schoolBranding()?.nom) return this.schoolBranding()!.nom;
    return this.isSchoolLogin() ? this.ts.t('login.portailEcole') : this.ts.t('login.schoolName');
  }

  displayKicker(): string {
    return this.isSchoolLogin()
      ? this.ts.t('login.portailEcole')
      : this.ts.t('login.portailMinistere');
  }

  displaySubtext(): string {
    if (this.isSchoolLogin()) {
      const branding = this.schoolBranding();
      return branding?.ville ? branding.ville : this.ts.t('login.connexionDediee');
    }
    return this.ts.t('login.accesReserve');
  }

  formTitle(): string {
    if (!this.isSchoolLogin()) return this.ts.t('login.titre');
    return this.audienceIsFamily()
      ? this.ts.t('login.connexionFamille')
      : this.ts.t('login.connexionEquipe');
  }

  formNote(): string {
    if (!this.isSchoolLogin()) return this.ts.t(this.contentKey('formNote'));
    return this.audienceIsFamily() ? this.ts.t('login.noteFamille') : this.ts.t('login.noteEquipe');
  }

  visualImageUrl(): string {
    const visual = this.pwaBranding.loginVisualUrlFor(this.schoolBranding()) ?? null;
    return visual && visual !== this.failedVisualUrl()
      ? visual
      : 'assets/images/login-school-marketing.jpg';
  }

  visualBackgroundStyle(): string {
    const visual = this.pwaBranding.loginVisualUrlFor(this.effectiveSchoolBranding());
    return visual && visual !== this.failedVisualUrl() ? `url("${visual}")` : 'none';
  }

  logoUrl(): string {
    const logo = this.pwaBranding.logoUrlFor(this.effectiveSchoolBranding()) ?? null;
    return logo && logo !== this.failedLogoUrl() ? logo : 'assets/icons/doniso-logo.jpg';
  }

  schoolLogoBackground(): string {
    const logo = this.pwaBranding.logoUrlFor(this.effectiveSchoolBranding());
    return logo && logo !== this.failedLogoUrl() ? `url("${logo}")` : 'none';
  }

  onLogoLoadError(event: Event): void {
    const failed = (event.target as HTMLImageElement | null)?.currentSrc || this.logoUrl();
    if (failed.includes('assets/icons/doniso-logo.jpg')) return;
    this.failedLogoUrl.set(failed);
  }

  onVisualLoadError(event: Event): void {
    const failed = (event.target as HTMLImageElement | null)?.currentSrc || this.visualImageUrl();
    if (failed.includes('assets/images/login-school-marketing.jpg')) return;
    this.failedVisualUrl.set(failed);
  }

  onSubmit() {
    if (!this.email() || !this.password()) return;

    const context = this.loginContext();
    if (!context) {
      this.error.set(this.ts.t('login.ecoleResolutionEnCours'));
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    this.auth.login(this.email(), this.password(), context).subscribe({
      next: () => {
        const landing = this.landingRouteForUser();

        // Mot de passe imposé (création, import, réinitialisation admin) :
        // priorité sur le MFA — pas d'usage du compte avec un mot de passe
        // choisi par quelqu'un d'autre. Le retour chaîne vers le MFA si
        // celui-ci est également requis.
        if (this.needsPasswordChange()) {
          const next = this.needsMfa()
            ? `/securite/mfa?returnUrl=${encodeURIComponent(landing)}`
            : landing;
          void this.router.navigate(['/securite/mot-de-passe'], {
            queryParams: { returnUrl: next },
            replaceUrl: true,
          });
          return;
        }
        if (this.needsMfa()) {
          void this.router.navigate(['/securite/mfa'], {
            queryParams: { returnUrl: landing },
            replaceUrl: true,
          });
          return;
        }
        void this.router.navigateByUrl(landing);
      },
      error: (err: unknown) => {
        this.error.set(this.getErrorMessage(err));
        this.loading.set(false);
      },
    });
  }

  /**
   * Cible d'atterrissage après connexion.
   *
   * Priorité au lien profond demandé avant l'authentification (notification
   * push, favori, lien partagé) : sans cela l'utilisateur était systématiquement
   * déposé sur son tableau de bord et la page visée était perdue. À défaut, on
   * vise l'atterrissage canonique — déjà préfixé, donc sans rebond par le
   * filet `**`.
   */
  private needsMfa(): boolean {
    return needsMfaChallenge(this.auth.currentUser());
  }

  private needsPasswordChange(): boolean {
    const user = this.auth.currentUser();
    return !!user && user.mustChangePassword === true;
  }

  private landingRouteForUser(): string {
    const demande = sanitizeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
    const user = this.auth.currentUser();
    if (demande) {
      const cible = destinationAudience(demande, this.router.config);
      const ecole = demande.match(/^\/([^/]+)\/logiciel(?:\/|$)/)?.[1];
      const memeEcole = !ecole || !user?.ecoleSlug || ecole === encodeURIComponent(user.ecoleSlug);
      if (memeEcole && (!cible || cible === this.audience())) return demande;
    }
    if (!user) return '/login';
    return this.journey.canonicalHomeRouteFor(user);
  }

  private loginContext(): {
    portal: 'ministere' | 'ecole';
    schoolId?: string;
    audience?: LoginAudience;
  } | null {
    if (!this.isSchoolLogin()) return { portal: 'ministere' };

    const schoolId = this.schoolId();
    if (!schoolId) return null;

    return { portal: 'ecole', schoolId, audience: this.audience() };
  }

  private getErrorMessage(err: unknown): string {
    const status = this.getErrorStatus(err);

    if (status === 0) {
      return this.ts.t('login.erreurBackend');
    }

    if (status === 401) {
      return this.ts.t('login.erreurIdentifiants');
    }

    const backendMessage = this.getBackendMessage(err);
    if (backendMessage) {
      return backendMessage;
    }

    if (err instanceof Error && err.message) {
      return `${this.ts.t('login.erreurConnexion')} ${err.message}`;
    }

    const fallbackMessage = this.describeUnknownError(err);
    return fallbackMessage
      ? `${this.ts.t('login.erreurConnexion')} ${fallbackMessage}`
      : `${this.ts.t('login.erreurConnexion')} ${this.ts.t('login.erreurInattendue')}`;
  }

  private getErrorStatus(err: unknown): number | null {
    if (err instanceof HttpErrorResponse) {
      return err.status;
    }

    if (typeof err === 'object' && err !== null && 'status' in err) {
      const status = (err as { status?: unknown }).status;
      return typeof status === 'number' ? status : null;
    }

    return null;
  }

  private getBackendMessage(err: unknown): string {
    if (typeof err !== 'object' || err === null) return '';

    const maybeError = err as {
      error?: unknown;
      message?: unknown;
    };

    const directMessage = typeof maybeError.message === 'string' ? maybeError.message.trim() : '';
    if (directMessage) return directMessage;

    const nestedMessage =
      typeof maybeError.error === 'object' &&
      maybeError.error !== null &&
      'message' in maybeError.error
        ? String((maybeError.error as { message?: unknown }).message ?? '').trim()
        : '';

    return nestedMessage;
  }

  private describeUnknownError(err: unknown): string {
    if (typeof err === 'string') {
      return err.trim();
    }

    if (typeof err !== 'object' || err === null) {
      return '';
    }

    const parts: string[] = [];
    const maybeErr = err as {
      status?: unknown;
      statusText?: unknown;
      message?: unknown;
      error?: unknown;
    };

    if (typeof maybeErr.status === 'number') {
      parts.push(`status ${maybeErr.status}`);
    }

    if (typeof maybeErr.statusText === 'string' && maybeErr.statusText.trim()) {
      parts.push(maybeErr.statusText.trim());
    }

    if (typeof maybeErr.message === 'string' && maybeErr.message.trim()) {
      parts.push(maybeErr.message.trim());
    } else if (typeof maybeErr.error === 'string' && maybeErr.error.trim()) {
      parts.push(maybeErr.error.trim());
    }

    return parts.join(' - ');
  }

  private refreshPwaInstalledState(): void {
    this.pwaInstalled.set(
      this.pwaBranding.hasInstalledPwaForSchool(this.schoolId(), this.resolvedSchoolSlug()),
    );
  }

  private markCurrentPwaInstalled(): void {
    this.pwaBranding.markPwaInstalledForSchool(this.schoolId(), this.resolvedSchoolSlug());
    this.pwaInstalled.set(true);
  }

  private bindPwaInstallEvents(): void {
    const win = this.document.defaultView;
    if (!win) return;

    const beforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      this.refreshPwaInstalledState();
      if (this.pwaInstalled()) return;

      this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
      this.installPromptAvailable.set(true);
    };
    const appInstalled = () => {
      this.deferredInstallPrompt = null;
      this.installPromptAvailable.set(false);
      this.markCurrentPwaInstalled();
    };

    win.addEventListener('beforeinstallprompt', beforeInstallPrompt);
    win.addEventListener('appinstalled', appInstalled);
    this.destroyRef.onDestroy(() => {
      win.removeEventListener('beforeinstallprompt', beforeInstallPrompt);
      win.removeEventListener('appinstalled', appInstalled);
    });
  }

  private isIosDevice(): boolean {
    const ua = this.document.defaultView?.navigator.userAgent.toLowerCase() ?? '';
    return /iphone|ipad|ipod/.test(ua);
  }

  private loadSchoolBranding(): void {
    const directId = this.schoolId();
    if (directId) {
      this.pwaBranding.rememberSchoolContext(directId);
      this.fetchBranding(this.schoolsApi.getPublicLoginBranding(directId), directId);
      return;
    }
    if (this.slug) {
      // Portail par slug : on résout l'école depuis le branding (qui porte `_id`).
      this.fetchBranding(this.schoolsApi.getPublicLoginBrandingBySlug(this.slug), null);
    }
  }

  private fetchBranding(
    source: ReturnType<SchoolsApiService['getPublicLoginBranding']>,
    knownSchoolId: string | null,
  ): void {
    this.brandingLoading.set(true);
    this.brandingRequest = source
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.brandingLoading.set(false)),
      )
      .subscribe({
        next: (branding) => {
          this.failedLogoUrl.set(null);
          this.failedVisualUrl.set(null);
          this.adoptSchoolBranding(branding, knownSchoolId, knownSchoolId ?? this.slug);
        },
        error: () => {
          this.schoolBranding.set(null);
          if (knownSchoolId) this.pwaBranding.applySchoolBranding(knownSchoolId);
        },
      });
  }

  private adoptSchoolBranding(
    branding: SchoolLoginBranding | null,
    knownSchoolId: string | null,
    cacheKey?: string | null,
  ): void {
    this.schoolBranding.set(branding);

    const brandingId = branding?._id?.trim() || null;
    const resolvedId = knownSchoolId ?? brandingId;
    if (resolvedId) {
      this.schoolId.set(resolvedId);
      this.pwaBranding.rememberSchoolContext(resolvedId);
      this.pwaBranding.applySchoolBranding(resolvedId, branding ?? undefined);
      this.refreshPwaInstalledState();
    }

    if (!branding) return;

    if (cacheKey) {
      this.pwaBranding.cacheLoginBranding(cacheKey, branding);
    }
    if (brandingId && brandingId !== cacheKey) {
      this.pwaBranding.cacheLoginBranding(brandingId, branding);
    }
  }
}
