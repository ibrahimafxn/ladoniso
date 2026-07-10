import { Injectable, inject, signal, computed, Injector } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap, catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenStorageService, ImpersonationContext } from './token-storage.service';
import { LoginContext, User, TokenResponse } from './auth.models';
import { jwtDecode } from 'jwt-decode';
import { ChatSocketService } from '../services/chat-socket.service';
import { NotificationsRealtimeService } from '../services/notifications-realtime.service';
import { PwaBrandingService } from '../services/pwa-branding.service';

interface JwtPayload {
  sub: string;
  email: string;
  prenom?: string | null;
  nom?: string | null;
  realm_access?: { roles: string[] };
  mfa_verified?: boolean;
  mfa_setup_required?: boolean;
  ecole_id?: string;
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

  private _currentUser = signal<User | null>(this.loadUserFromToken());
  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this._currentUser() !== null);

  private _impersonationContext = signal<ImpersonationContext | null>(
    this.tokenStorage.getImpersonationContext(),
  );
  readonly impersonationContext = this._impersonationContext.asReadonly();
  readonly isImpersonating = computed(() => this._impersonationContext() !== null);

  constructor() {
    // Reconnexion WebSocket si déjà authentifié (refresh page)
    if (this._currentUser()) {
      this.connectChatSocketSafely();
      this.connectNotificationsSocketSafely();
    }
  }

  login(email: string, password: string, context?: LoginContext) {
    return this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/login`, { email, password, ...context })
      .pipe(
        tap((tokens) => {
          this.tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
          this._currentUser.set(this.decodeUser(tokens.access_token));
          this.connectChatSocketSafely();
          this.connectNotificationsSocketSafely();
        }),
      );
  }

  refreshToken() {
    const refreshToken = this.tokenStorage.getRefreshToken();
    if (!refreshToken) return throwError(() => new Error('No refresh token'));

    return this.http
      .post<TokenResponse>(`${environment.apiUrl}/auth/refresh`, {
        refresh_token: refreshToken,
      })
      .pipe(
        tap((tokens) => {
          this.tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
          this._currentUser.set(this.decodeUser(tokens.access_token));
          this.connectNotificationsSocketSafely();
        }),
        catchError((err) => {
          this.logout();
          return throwError(() => err);
        }),
      );
  }

  logout(): void {
    const refreshToken = this.tokenStorage.getRefreshToken();
    const currentUser = this._currentUser();
    if (refreshToken) {
      this.http
        .post(`${environment.apiUrl}/auth/logout`, { refresh_token: refreshToken })
        .subscribe({ error: () => {} });
    }
    this.disconnectChatSocketSafely();
    this.disconnectNotificationsSocketSafely();
    this.tokenStorage.clearTokens();
    this._currentUser.set(null);
    if (currentUser?.roles.includes('SUPER_ADMIN')) {
      void this.router.navigate(['/super-admin/login'], { replaceUrl: true });
      return;
    }
    const schoolId = currentUser?.ecoleId || this.pwaBranding.preferredSchoolId();
    if (!schoolId) {
      void this.router.navigate(['/login/ministere'], { replaceUrl: true });
      return;
    }
    void this.router.navigate(['/login/ecole', schoolId], {
      queryParams: currentUser?.roles.includes('PARENT') ? { audience: 'family' } : undefined,
      replaceUrl: true,
    });
  }

  /**
   * Bascule la session sur un token d'incarnation (super-admin agissant en
   * tant qu'admin d'une école, sans ressaisir de mot de passe). Conserve la
   * session super-admin d'origine pour un retour en un clic.
   */
  enterImpersonation(tokens: TokenResponse, context: ImpersonationContext): void {
    this.tokenStorage.beginImpersonation(context);
    this.tokenStorage.setTokens(tokens.access_token, tokens.refresh_token);
    this._currentUser.set(this.decodeUser(tokens.access_token));
    this._impersonationContext.set(context);
    this.connectChatSocketSafely();
    this.connectNotificationsSocketSafely();
    void this.router.navigate(['/dashboard'], { replaceUrl: true });
  }

  /** Quitte l'incarnation et restitue la session super-admin d'origine. */
  exitImpersonation(): void {
    const origin = this.tokenStorage.endImpersonation();
    this._impersonationContext.set(null);
    if (!origin) {
      this.logout();
      return;
    }
    this.tokenStorage.setTokens(origin.access, origin.refresh);
    this._currentUser.set(this.decodeUser(origin.access));
    this.connectNotificationsSocketSafely();
    void this.router.navigate(['/supervision'], { replaceUrl: true });
  }

  hasRole(role: string): boolean {
    return this._currentUser()?.roles.includes(role as User['roles'][number]) ?? false;
  }

  private decodeUser(token: string): User | null {
    try {
      const payload = jwtDecode<JwtPayload>(token);
      return {
        userId: payload.sub,
        email: payload.email,
        prenom: payload.prenom ?? null,
        nom: payload.nom ?? null,
        roles: (payload.realm_access?.roles ?? []) as User['roles'],
        mfaVerified: payload.mfa_verified ?? false,
        mfaSetupRequired: payload.mfa_setup_required ?? false,
        ecoleId: payload.ecole_id ?? '',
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

  private connectChatSocketSafely(): void {
    try {
      this.injector.get(ChatSocketService).connect();
    } catch (error) {
      console.warn('[AuthService] Chat socket connection failed', error);
    }
  }

  private connectNotificationsSocketSafely(): void {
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
}
