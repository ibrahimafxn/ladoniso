import { Injectable, inject, signal, computed, Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  catchError,
  finalize,
  shareReplay,
  tap,
  throwError,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenStorageService, ImpersonationContext } from './token-storage.service';
import { LoginContext, User, TokenResponse } from './auth.models';
import { schoolSpace, spaceRoles, switchSpace } from './school-space';
import { jwtDecode } from 'jwt-decode';
import { ChatSocketService } from '../services/chat-socket.service';
import { NotificationsRealtimeService } from '../services/notifications-realtime.service';
import { PushNotificationsService } from '../services/push-notifications.service';
import { PwaBrandingService } from '../services/pwa-branding.service';
import { AppBadgeService } from '../services/app-badge.service';
import { INSTITUTION_ROLES } from '../services/user-journey.service';
import { needsMfaChallenge } from './mfa-policy';

interface JwtPayload {
  sub: string;
  email: string;
  prenom?: string | null;
  nom?: string | null;
  realm_access?: { roles: string[] };
  mfa_required?: boolean;
  supervision_console_password_required?: boolean;
  impersonation_read_only?: boolean;
  mfa_verified?: boolean;
  mfa_setup_required?: boolean;
  must_change_password?: boolean;
  ecole_id?: string;
  annee_scolaire_active?: string | null;
  ecole_cycles?: string[];
  cp_en_deux_ans?: boolean;
  ecole_pays?: string | null;
  ecole_slug?: string | null;
  scope_iepp?: string | null;
  scope_region?: string | null;
  institutional_profile?: string | null;
  is_demo?: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private injector = inject(Injector);
  private tokenStorage = inject(TokenStorageService);
  private pwaBranding = inject(PwaBrandingService);
  private appBadge = inject(AppBadgeService);

  private _currentUser = signal<User | null>(this.loadUserFromToken());
  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this._currentUser() !== null);

  private _impersonationContext = signal<ImpersonationContext | null>(
    this.tokenStorage.getImpersonationContext(),
  );
  readonly impersonationContext = this._impersonationContext.asReadonly();
  readonly isImpersonating = computed(() => this._impersonationContext() !== null);

  /**
   * Rafraîchissement en vol, partagé par tous les appelants concurrents.
   *
   * Le backend fait TOURNER le refresh token : dès le premier appel réussi,
   * l'ancien JTI est blocklisté. Deux appels concurrents porteurs du même
   * token voyaient donc le second échouer en « Refresh token révoqué » — et
   * son `catchError` déconnectait un utilisateur dont la session était
   * parfaitement valide. C'est le cas NOMINAL au retour sur l'application :
   * le tableau de bord lance N requêtes en parallèle qui expirent ensemble.
   *
   * On garantit donc un seul appel réseau : les suivants s'abonnent au même
   * flux (`shareReplay`) au lieu d'en émettre un nouveau.
   */
  private refreshInFlight$: Observable<TokenResponse> | null = null;
  private readonly _refreshDone$ = new BehaviorSubject<'pending' | 'success' | 'failure'>(
    'pending',
  );
  readonly refreshDone$ = this._refreshDone$.asObservable();

  isRefreshing(): boolean {
    return this.refreshInFlight$ !== null;
  }

  constructor() {
    // Restaurer la présentation connue avant le premier rendu, sans attendre HTTP.
    const user = this._currentUser();
    if (user?.ecoleId) {
      this.pwaBranding.hydrateSchoolBranding(user.ecoleId, user.ecoleSlug);
    }
    // Reconnexion WebSocket si déjà authentifié (refresh page)
    if (user) {
      this.connectChatSocketSafely();
      this.connectNotificationsSocketSafely();
    }
  }

  login(email: string, password: string, context?: LoginContext) {
    return this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/login`, { email, password, ...context })
      .pipe(tap((tokens) => this.applyTokenResponse(tokens)));
  }

  completeMfa(totpCode: string, recovery = false) {
    return this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/mfa/verify`, {
        ...(recovery ? { recovery_code: totpCode } : { totp_code: totpCode }),
        refresh_token: this.tokenStorage.getRefreshToken(),
      })
      .pipe(tap((tokens) => this.applyTokenResponse(tokens)));
  }

  /**
   * Réinitialisation obligatoire à la 1ère connexion (mot de passe imposé
   * par l'école/l'admin) OU changement volontaire. Réémet des jetons frais
   * (`must_change_password=false`) : la session en cours continue sans
   * ressaisie des identifiants.
   */
  changePassword(currentPassword: string, newPassword: string) {
    return this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/change-password`, {
        currentPassword,
        newPassword,
        refresh_token: this.tokenStorage.getRefreshToken(),
      })
      .pipe(tap((tokens) => this.applyTokenResponse(tokens)));
  }

  refreshToken(): Observable<TokenResponse> {
    // Un rafraîchissement est déjà en vol → s'y raccrocher (aucun second appel
    // réseau, donc aucun rejeu du refresh token déjà tourné).
    if (this.refreshInFlight$) return this.refreshInFlight$;

    const refreshToken = this.tokenStorage.getRefreshToken();
    if (!refreshToken) return throwError(() => new Error('No refresh token'));

    this._refreshDone$.next('pending');

    this.refreshInFlight$ = this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/refresh`, {
        refresh_token: refreshToken,
      })
      .pipe(
        tap((tokens) => {
          this.applyTokenResponse(tokens);
          this._refreshDone$.next('success');
        }),
        catchError((err) => {
          // Échec réel du refresh (token expiré ou révoqué) : la session est
          // bien terminée, on déconnecte.
          this._refreshDone$.next('failure');
          this.logout();
          return throwError(() => err);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    return this.refreshInFlight$;
  }

  logout(): void {
    const refreshToken = this.tokenStorage.getRefreshToken();
    const logoutTarget = this.logoutTargetFor(this._currentUser());

    // À lancer avant clearTokens() : le service push souscrit immédiatement
    // ses DELETE authentifiés, puis retire localement la souscription/device.
    this.releasePushDeviceSafely();

    if (refreshToken) {
      this.http
        .post(`${environment.apiUrl}/auth/logout`, { refresh_token: refreshToken })
        .subscribe({ error: () => {} });
    }
    this.disconnectChatSocketSafely();
    this.disconnectNotificationsSocketSafely();
    this.tokenStorage.clearTokens();
    this.clearReadCacheSafely();
    this._currentUser.set(null);
    this._impersonationContext.set(null);
    this.pwaBranding.reset();
    void this.appBadge.clear();

    // La déconnexion doit être immédiate côté UX : on invalide la session
    // locale sans attendre le réseau, puis on force l'atterrissage login.
    void this.router.navigateByUrl(logoutTarget, { replaceUrl: true });
  }

  /**
   * Bascule la session sur un token d'incarnation (super-admin agissant en
   * tant qu'admin d'une école, sans ressaisir de mot de passe). Conserve la
   * session super-admin d'origine pour un retour en un clic.
   */
  enterImpersonation(tokens: TokenResponse, context: ImpersonationContext): void {
    this.clearReadCacheSafely();
    this.tokenStorage.beginImpersonation(context);
    this.tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    this._currentUser.set(this.decodeUser(tokens.access_token));
    this._impersonationContext.set(context);
    // L'identité change : on force la reconnexion pour que le serveur
    // ré-authentifie et place le client dans la room du nouvel utilisateur.
    this.reconnectChatSocketSafely();
    this.reconnectNotificationsSocketSafely();
    void this.router.navigate(['/dashboard'], { replaceUrl: true });
  }

  /** Quitte l'incarnation et restitue la session super-admin d'origine. */
  exitImpersonation(): void {
    this.clearReadCacheSafely();
    const origin = this.tokenStorage.endImpersonation();
    this._impersonationContext.set(null);
    if (!origin) {
      this.logout();
      return;
    }
    this.tokenStorage.setTokens(origin.access, origin.refresh);
    this._currentUser.set(this.decodeUser(origin.access));
    // L'identité revient au super-admin : on force la reconnexion des
    // deux sockets (notifications ET chat) avec le nouveau jeton.
    this.reconnectChatSocketSafely();
    this.reconnectNotificationsSocketSafely();
    void this.router.navigate(['/supervision'], { replaceUrl: true });
  }

  changeSchoolSpace(): User | null {
    const current = this.currentUser();
    if (!current?.schoolSpace) return null;
    const token = this.tokenStorage.getAccessToken();
    if (!token) return null;
    const session = this.decodeUser(token);
    if (!session || session.userId !== current.userId || session.ecoleId !== current.ecoleId) {
      return null;
    }
    switchSpace(current.userId, current.ecoleId, current.schoolSpace === 'staff' ? 'family' : 'staff');
    return this.decodeUser(token);
  }

  hasRole(role: string): boolean {
    return this._currentUser()?.roles.includes(role as User['roles'][number]) ?? false;
  }

  setSession(tokens: TokenResponse): void {
    this.applyTokenResponse(tokens);
  }

  private applyTokenResponse(tokens: TokenResponse): void {
    this.tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    this._currentUser.set(this.decodeUser(tokens.access_token));
    if (!this.isSessionComplete()) {
      this.disconnectChatSocketSafely();
      this.disconnectNotificationsSocketSafely();
      return;
    }
    this.connectChatSocketSafely();
    this.connectNotificationsSocketSafely();
    this.syncPushDeviceSafely(this._currentUser()?.userId ?? null);
  }

  private decodeUser(token: string): User | null {
    try {
      const payload = jwtDecode<JwtPayload>(token);
      const roles = (payload.realm_access?.roles ?? []) as User['roles'];
      const space = schoolSpace(payload);
      return {
        userId: payload.sub,
        email: payload.email,
        prenom: payload.prenom ?? null,
        nom: payload.nom ?? null,
        roles: spaceRoles(roles, space),
        schoolSpace: space,
        mfaRequired:
          payload.mfa_required ?? (payload.realm_access?.roles ?? []).includes('SUPER_ADMIN'),
        supervisionConsolePasswordRequired: payload.supervision_console_password_required !== false,
        impersonationReadOnly: payload.impersonation_read_only ?? false,
        mfaVerified: payload.mfa_verified ?? false,
        mfaSetupRequired: payload.mfa_setup_required ?? false,
        mustChangePassword: payload.must_change_password ?? false,
        ecoleId: payload.ecole_id ?? '',
        anneeScolaireActive: payload.annee_scolaire_active ?? null,
        ecoleCycles: payload.ecole_cycles,
        cpEnDeuxAns: payload.cp_en_deux_ans === true,
        ecolePays: payload.ecole_pays ?? null,
        ecoleSlug: payload.ecole_slug ?? null,
        scopeIepp: payload.scope_iepp ?? null,
        scopeRegion: payload.scope_region ?? null,
        institutionalProfileCode: payload.institutional_profile ?? null,
        isDemo: payload.is_demo ?? false,
      };
    } catch {
      return null;
    }
  }

  private loadUserFromToken(): User | null {
    const token = this.tokenStorage.getAccessToken();
    return token ? this.decodeUser(token) : null;
  }

  private logoutTargetFor(user: User | null): string {
    const roles = user?.roles ?? [];
    if (roles.includes('SUPER_ADMIN')) return '/super-admin/login';

    if (this.hasAnyRole(roles, INSTITUTION_ROLES)) {
      return '/login/ministere';
    }

    if (this.isSchoolAccount(roles)) return this.schoolLogoutTargetFor(user, roles);

    return '/login';
  }

  private schoolLogoutTargetFor(user: User | null, roles: readonly string[]): string {
    // Sans ce suffixe, l'écran de login école retombe sur l'onglet "Équipe
    // école" par défaut — une famille déconnectée doit revoir son propre
    // onglet "Parents et élèves", pas celui du personnel.
    const audienceSuffix = roles.includes('PARENT') ? '?audience=family' : '';
    const schoolSlug = user?.ecoleSlug?.trim();
    if (schoolSlug) return `/login/${encodeURIComponent(schoolSlug)}${audienceSuffix}`;

    const schoolId = user?.ecoleId?.trim();
    if (schoolId) return `/login/ecole/${encodeURIComponent(schoolId)}${audienceSuffix}`;

    const preferredSchoolId = this.pwaBranding.preferredSchoolId();
    if (preferredSchoolId) {
      return `/login/ecole/${encodeURIComponent(preferredSchoolId)}${audienceSuffix}`;
    }

    return '/login';
  }

  private isSchoolAccount(roles: readonly string[]): boolean {
    return roles.some((role) =>
      ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'].includes(role),
    );
  }

  private hasAnyRole(roles: readonly string[], expected: readonly string[]): boolean {
    return expected.some((role) => roles.includes(role));
  }

  private connectChatSocketSafely(): void {
    if (!this.isSessionComplete()) return;
    try {
      this.injector.get(ChatSocketService).connect();
    } catch (error) {
      console.warn('[AuthService] Chat socket connection failed', error);
    }
  }

  private connectNotificationsSocketSafely(): void {
    if (!this.isSessionComplete()) return;
    try {
      this.injector.get(NotificationsRealtimeService).connect();
    } catch (error) {
      console.warn('[AuthService] Notifications socket connection failed', error);
    }
  }

  private disconnectChatSocketSafely(): void {
    try {
      this.injector.get(ChatSocketService).disconnect();
    } catch {
      // Ignore logout cleanup failures.
    }
  }

  private disconnectNotificationsSocketSafely(): void {
    try {
      this.injector.get(NotificationsRealtimeService).disconnect();
    } catch {
      // Ignore logout cleanup failures.
    }
  }

  private reconnectChatSocketSafely(): void {
    try {
      this.injector.get(ChatSocketService).reconnect();
    } catch (error) {
      console.warn('[AuthService] Chat socket reconnection failed', error);
    }
  }

  private reconnectNotificationsSocketSafely(): void {
    try {
      this.injector.get(NotificationsRealtimeService).reconnect();
    } catch (error) {
      console.warn('[AuthService] Notifications socket reconnection failed', error);
    }
  }

  private syncPushDeviceSafely(userId: string | null): void {
    if (!userId || !this.isSessionComplete()) return;
    try {
      void this.injector
        .get(PushNotificationsService)
        .syncForUser(userId)
        .catch((error: unknown) => {
          console.warn('[AuthService] Push device sync failed', error);
        });
    } catch (error) {
      console.warn('[AuthService] Push device sync unavailable', error);
    }
  }

  private releasePushDeviceSafely(): void {
    try {
      void this.injector
        .get(PushNotificationsService)
        .releaseCurrentDevice()
        .catch((error: unknown) => {
          console.warn('[AuthService] Push device release failed', error);
        });
    } catch (error) {
      console.warn('[AuthService] Push device release unavailable', error);
    }
  }

  private isSessionComplete(): boolean {
    const user = this._currentUser();
    return !!user && !user.mustChangePassword && !needsMfaChallenge(user);
  }

  private clearReadCacheSafely(): void {
    void import('../services/offline-db.service')
      .then(({ OfflineDbService }) => this.injector.get(OfflineDbService).clearCachedResponses())
      .catch(() => undefined);
  }
}
