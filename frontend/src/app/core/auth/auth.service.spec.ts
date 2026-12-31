import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { TokenStorageService } from './token-storage.service';
import { ChatSocketService } from '../services/chat-socket.service';
import { NotificationsRealtimeService } from '../services/notifications-realtime.service';
import { AppBadgeService } from '../services/app-badge.service';
import { OfflineDbService } from '../services/offline-db.service';

@Component({ template: '', standalone: true })
class StubComponent {}

// JWT minimal encodé (payload: { sub: 'uid1', email: 'test@test.com', realm_access: { roles: ['DIRECTEUR'] } })
const MOCK_JWT =
  'eyJhbGciOiJIUzI1NiJ9.' +
  btoa(
    JSON.stringify({ sub: 'uid1', email: 'test@test.com', realm_access: { roles: ['DIRECTEUR'] } }),
  ).replace(/=/g, '') +
  '.signature';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let chatSocket: { connect: jest.Mock; disconnect: jest.Mock };
  let notificationsSocket: { connect: jest.Mock; disconnect: jest.Mock };

  beforeEach(() => {
    chatSocket = {
      connect: jest.fn(),
      disconnect: jest.fn(),
    };
    notificationsSocket = {
      connect: jest.fn(),
      disconnect: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: StubComponent },
          { path: 'login/ministere', component: StubComponent },
          { path: 'login/ecole/:schoolId', component: StubComponent },
          { path: 'login/:slug', component: StubComponent },
          { path: 'super-admin/login', component: StubComponent },
          { path: 'eleves', component: StubComponent },
          { path: 'dashboard', component: StubComponent },
          { path: 'supervision', component: StubComponent },
        ]),
        AuthService,
        TokenStorageService,
        { provide: ChatSocketService, useValue: chatSocket },
        { provide: NotificationsRealtimeService, useValue: notificationsSocket },
        { provide: AppBadgeService, useValue: { clear: jest.fn(), refresh: jest.fn() } },
        {
          provide: OfflineDbService,
          useValue: { clearCachedResponses: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    tokenStorage.clearTokens();
  });

  afterEach(() => {
    httpMock.verify();
    tokenStorage.clearTokens();
  });

  it.each([
    [
      { mfa_required: false, mfa_verified: true, supervision_console_password_required: false },
      false,
      false,
    ],
    [{ mfa_required: true, mfa_verified: false }, true, true],
    [{ mfa_verified: false }, true, true],
  ])(
    'respecte la politique supervision signée et le repli des anciens jetons (%j)',
    (claims, mfa, consolePassword) => {
      const token = `header.${btoa(JSON.stringify({ sub: 'owner', realm_access: { roles: ['SUPER_ADMIN'] }, ...claims }))}.sig`;
      service.setSession({ access_token: token, refresh_token: 'r', expires_in: 900 });
      expect(service.currentUser()?.mfaRequired).toBe(mfa);
      expect(service.currentUser()?.supervisionConsolePasswordRequired).toBe(consolePassword);
      expect(service.isSessionComplete()).toBe(!mfa);
    },
  );

  it('isAuthenticated est false au démarrage sans token', () => {
    expect(service.isAuthenticated()).toBe(false);
  });

  describe('login', () => {
    it('ferme l’ancienne connexion si la nouvelle session attend sa MFA', () => {
      service.setSession({ access_token: MOCK_JWT, refresh_token: 'r', expires_in: 900 });
      const pending = `header.${btoa(JSON.stringify({ sub: 'other-user', mfa_required: true, mfa_verified: false }))}.sig`;
      service.setSession({ access_token: pending, refresh_token: 'r2', expires_in: 900 });
      expect(chatSocket.disconnect).toHaveBeenCalled();
      expect(notificationsSocket.disconnect).toHaveBeenCalled();
      expect(chatSocket.connect).toHaveBeenCalledTimes(1);
      expect(notificationsSocket.connect).toHaveBeenCalledTimes(1);
    });
    it.each([{ mfa_required: true, mfa_verified: false }, { must_change_password: true }])(
      'n’ouvre pas le temps réel avant la fin de l’authentification (%j)',
      (claims) => {
        const token = `header.${btoa(JSON.stringify({ sub: 'u', realm_access: { roles: ['DIRECTEUR'] }, ...claims }))}.sig`;
        service.login('test@test.com', 'pass').subscribe();
        httpMock
          .expectOne((r) => r.url.includes('/auth/login'))
          .flush({ access_token: token, refresh_token: 'r' });
        expect(chatSocket.connect).not.toHaveBeenCalled();
        expect(notificationsSocket.connect).not.toHaveBeenCalled();
      },
    );
    it('stocke les tokens et met à jour currentUser', () => {
      service.login('test@test.com', 'pass').subscribe();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/login'));
      req.flush({
        access_token: MOCK_JWT,
        refresh_token: 'ref-token',
        expires_in: 28800,
      });

      expect(tokenStorage.getAccessToken()).toBe(MOCK_JWT);
      expect(service.isAuthenticated()).toBe(true);
      expect(service.currentUser()?.email).toBe('test@test.com');
      expect(chatSocket.connect).toHaveBeenCalled();
      expect(notificationsSocket.connect).toHaveBeenCalled();
    });

    it('ne fait pas échouer le login si la socket WebSocket lève une erreur', () => {
      chatSocket.connect.mockImplementation(() => {
        throw new Error('socket failed');
      });

      service.login('test@test.com', 'pass').subscribe();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/login'));
      req.flush({
        access_token: MOCK_JWT,
        refresh_token: 'ref-token',
        expires_in: 28800,
      });

      expect(tokenStorage.getAccessToken()).toBe(MOCK_JWT);
      expect(service.isAuthenticated()).toBe(true);
      expect(service.currentUser()?.email).toBe('test@test.com');
    });
  });

  describe('logout', () => {
    it('purge les lectures locales à la déconnexion', async () => {
      service.logout();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(TestBed.inject(OfflineDbService).clearCachedResponses).toHaveBeenCalled();
    });
    it('efface les tokens et currentUser', () => {
      tokenStorage.setTokens(MOCK_JWT, 'ref-token');
      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(tokenStorage.getAccessToken()).toBeNull();
      expect(service.isAuthenticated()).toBe(false);
    });

    it('force un SUPER_ADMIN vers /super-admin/login', () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const superAdminJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-sa',
            email: 'sa@test.com',
            realm_access: { roles: ['SUPER_ADMIN'] },
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(superAdminJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](superAdminJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/super-admin/login', { replaceUrl: true });
    });

    it('force un compte école vers son portail école', () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const ecoleJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-dir',
            email: 'dir@test.com',
            realm_access: { roles: ['DIRECTEUR'] },
            ecole_id: 'ecole-abc',
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(ecoleJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](ecoleJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ecole/ecole-abc', { replaceUrl: true });
    });

    it("force une direction d'école vers le portail école par slug quand il est connu", () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const ecoleJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-dir',
            email: 'dir@ladoniso.demo',
            realm_access: { roles: ['DIRECTEUR'] },
            ecole_id: 'ecole-ladoniso',
            ecole_slug: 'ladoniso',
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(ecoleJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](ecoleJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ladoniso', { replaceUrl: true });
    });

    it('force un parent vers la page parent de son école par slug quand il est connu', () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const parentJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-parent',
            email: 'parent@ladoniso.demo',
            realm_access: { roles: ['PARENT'] },
            ecole_id: 'ecole-ladoniso',
            ecole_slug: 'ladoniso',
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(parentJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](parentJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ladoniso?audience=family', {
        replaceUrl: true,
      });
    });

    it("force un parent vers l'école mémorisée si le token ne porte pas ecole_id", () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      localStorage.setItem('doniso-pwa-school-id', 'ecole-parent');
      const parentJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-parent',
            email: 'parent@test.com',
            realm_access: { roles: ['PARENT'] },
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(parentJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](parentJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ecole/ecole-parent?audience=family', {
        replaceUrl: true,
      });
    });

    it('ne mélange pas un compte ministère avec un portail école même si ecole_id existe', () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const ministryJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-dren',
            email: 'dren@test.com',
            realm_access: { roles: ['DREN'] },
            ecole_id: 'ecole-abc',
            ecole_slug: 'ladoniso',
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(ministryJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](ministryJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ministere', { replaceUrl: true });
    });

    it('force un compte ministère vers /login/ministere', () => {
      const router = TestBed.inject(Router);
      const navigateSpy = jest.spyOn(router, 'navigateByUrl');
      const ministryJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        btoa(
          JSON.stringify({
            sub: 'uid-min',
            email: 'min@test.com',
            realm_access: { roles: ['DREN'] },
          }),
        ).replace(/=/g, '') +
        '.signature';
      tokenStorage.setTokens(ministryJwt, 'ref-token');
      service['_currentUser'].set(service['decodeUser'](ministryJwt));

      service.logout();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      req.flush({});

      expect(navigateSpy).toHaveBeenCalledWith('/login/ministere', { replaceUrl: true });
    });
  });

  describe('completeMfa', () => {
    it('envoie le code TOTP avec le refresh courant et remplace les tokens', () => {
      tokenStorage.setTokens(MOCK_JWT, 'old-refresh');
      service.completeMfa('123456').subscribe();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/mfa/verify'));
      expect(req.request.body).toEqual({
        totp_code: '123456',
        refresh_token: 'old-refresh',
      });
      req.flush({
        access_token: MOCK_JWT,
        refresh_token: 'new-refresh',
        expires_in: 900,
      });

      expect(tokenStorage.getRefreshToken()).toBe('new-refresh');
      expect(service.isAuthenticated()).toBe(true);
    });
  });

  describe('refreshToken', () => {
    it('retourne une erreur si pas de refresh token', (done) => {
      service.refreshToken().subscribe({
        error: (err: Error) => {
          expect(err.message).toBe('No refresh token');
          done();
        },
      });
    });

    it('ne restaure pas une session déconnectée pendant le renouvellement', () => {
      tokenStorage.setTokens(MOCK_JWT, 'ref-A');
      const stale = jest.fn();
      service.refreshToken().subscribe({ error: stale });
      const old = httpMock.expectOne((r) => r.url.endsWith('/auth/refresh'));
      service.logout();
      httpMock.expectOne((r) => r.url.endsWith('/auth/logout')).flush({});
      old.flush({ access_token: MOCK_JWT, refresh_token: 'late-A', expires_in: 900 });
      expect(stale).toHaveBeenCalledTimes(1);
      expect(tokenStorage.getAccessToken()).toBeNull();
      expect(service.currentUser()).toBeNull();
    });

    it.each([200, 401])('isole deux renouvellements successifs, réponse tardive %i', (status) => {
      tokenStorage.setTokens(MOCK_JWT, 'ref-A');
      const stale = jest.fn();
      service.refreshToken().subscribe({ error: stale });
      const old = httpMock.expectOne((r) => r.url.endsWith('/auth/refresh'));
      const other = 'h.' + btoa(JSON.stringify({ sub: 'uid2', ecole_id: 'school-B' })) + '.s';
      service.setSession({ access_token: other, refresh_token: 'ref-B', expires_in: 900 });
      service.refreshToken().subscribe();
      const current = httpMock.expectOne((r) => r.body.refresh_token === 'ref-B');
      old.flush({ access_token: MOCK_JWT, refresh_token: 'late-A' }, { status, statusText: 'A' });
      expect(stale).toHaveBeenCalledTimes(1);
      expect(tokenStorage.getRefreshToken()).toBe('ref-B');
      expect(service.currentUser()?.userId).toBe('uid2');
      service.refreshToken().subscribe();
      httpMock.expectNone((r) => r.url.endsWith('/auth/refresh'));
      current.flush({ access_token: other, refresh_token: 'new-B', expires_in: 900 });
      expect(tokenStorage.getRefreshToken()).toBe('new-B');
    });

    it('met à jour les tokens en cas de succès', () => {
      tokenStorage.setTokens(MOCK_JWT, 'ref-token');
      service.refreshToken().subscribe();

      const req = httpMock.expectOne((r) => r.url.includes('/auth/refresh'));
      req.flush({ access_token: MOCK_JWT, refresh_token: 'new-ref', expires_in: 3600 });

      expect(tokenStorage.getAccessToken()).toBe(MOCK_JWT);
    });

    it("appelle logout et propage l'erreur si le refresh échoue", (done) => {
      tokenStorage.setTokens(MOCK_JWT, 'ref-token');
      service.refreshToken().subscribe({
        error: () => {
          expect(tokenStorage.getAccessToken()).toBeNull();
          done();
        },
      });

      const req = httpMock.expectOne((r) => r.url.includes('/auth/refresh'));
      req.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

      // logout envoie une requête de déconnexion — il faut la consommer
      const logoutReq = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
      logoutReq.flush({});
    });
  });

  describe('hasRole', () => {
    it("retourne true si l'utilisateur a le rôle", () => {
      tokenStorage.setTokens(MOCK_JWT, 'ref');
      // Recharger le service avec le token en place
      service['_currentUser'].set(service['decodeUser'](MOCK_JWT));
      expect(service.hasRole('DIRECTEUR')).toBe(true);
    });

    it("retourne false si l'utilisateur n'a pas le rôle", () => {
      tokenStorage.setTokens(MOCK_JWT, 'ref');
      service['_currentUser'].set(service['decodeUser'](MOCK_JWT));
      expect(service.hasRole('ADMIN')).toBe(false);
    });

    it('retourne false si aucun utilisateur connecté', () => {
      expect(service.hasRole('ADMIN')).toBe(false);
    });
  });

  describe('decodeUser', () => {
    it('retourne null si le token est invalide', () => {
      const result = service['decodeUser']('not-a-valid-jwt');
      expect(result).toBeNull();
    });
  });

  describe('enterImpersonation / exitImpersonation', () => {
    const context = { schoolId: 'ecole-123', schoolName: 'École A' };

    it('bascule la session sur le token incarné et mémorise le contexte', () => {
      tokenStorage.setTokens('super-admin-token', 'super-admin-refresh');

      service.enterImpersonation(
        { access_token: MOCK_JWT, refresh_token: 'impersonated-ref', expires_in: 7200 },
        context,
      );

      expect(tokenStorage.getAccessToken()).toBe(MOCK_JWT);
      expect(service.isImpersonating()).toBe(true);
      expect(service.impersonationContext()).toEqual(context);
    });

    it("restitue la session d'origine à la sortie", () => {
      tokenStorage.setTokens('super-admin-token', 'super-admin-refresh');
      service.enterImpersonation(
        { access_token: MOCK_JWT, refresh_token: 'impersonated-ref', expires_in: 7200 },
        context,
      );

      service.exitImpersonation();

      expect(tokenStorage.getAccessToken()).toBe('super-admin-token');
      expect(service.isImpersonating()).toBe(false);
      expect(service.impersonationContext()).toBeNull();
    });

    it('se déconnecte si aucune session d’origine n’est retrouvée', () => {
      service.exitImpersonation();

      expect(service.isAuthenticated()).toBe(false);
      expect(service.isImpersonating()).toBe(false);
    });
  });
});
