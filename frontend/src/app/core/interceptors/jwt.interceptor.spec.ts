import { GalerieApiService } from '../services/galerie-api.service';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { of } from 'rxjs';
import { OFFLINE_REQUEST_SCOPE, offlineSessionScope } from '../services/offline-request-context';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { jwtInterceptor } from './jwt.interceptor';
import { TokenStorageService } from '../auth/token-storage.service';
import { AuthService } from '../auth/auth.service';

@Component({ template: '', standalone: true })
class StubComponent {}

const MOCK_JWT =
  'eyJhbGciOiJIUzI1NiJ9.' +
  btoa(
    JSON.stringify({
      sub: 'uid1',
      ecole_id: 'school-A',
      email: 'a@b.com',
      realm_access: { roles: ['ENSEIGNANT'] },
    }),
  ).replace(/=/g, '') +
  '.sig';

describe('jwtInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let tokenStorage: TokenStorageService;
  let authService: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: StubComponent },
          { path: 'login/ministere', component: StubComponent },
          { path: 'eleves', component: StubComponent },
        ]),
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        TokenStorageService,
        AuthService,
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    tokenStorage = TestBed.inject(TokenStorageService);
    authService = TestBed.inject(AuthService);
    tokenStorage.clearTokens();
  });

  afterEach(() => {
    httpMock.verify();
    tokenStorage.clearTokens();
  });

  it.each([true, false])(
    'galerie : envoie le fichier après renouvellement (anticipé = %s)',
    (expired) => {
      const payload = JSON.parse(atob(MOCK_JWT.split('.')[1]));
      const oldToken = expired
        ? 'header.' + btoa(JSON.stringify({ ...payload, exp: 1 })) + '.sig'
        : MOCK_JWT;
      tokenStorage.setTokens(oldToken, 'ref');
      const body = new FormData();
      body.append('photo', new File(['image'], 'classe.jpg', { type: 'image/jpeg' }));
      TestBed.inject(GalerieApiService).addPhoto(body).subscribe();
      const isGallery = (r: { url: string }) => r.url.endsWith('/galerie');
      if (expired) {
        httpMock.expectNone(isGallery);
      } else {
        httpMock
          .expectOne(isGallery)
          .flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });
      }
      httpMock
        .expectOne((r) => r.url.endsWith('/auth/refresh'))
        .flush({
          access_token: MOCK_JWT,
          refresh_token: 'new-ref',
          expires_in: 3600,
        });
      const upload = httpMock.expectOne(isGallery);
      expect(upload.request.headers.get('Authorization')).toBe('Bearer ' + MOCK_JWT);
      expect(upload.request.body).toBe(body);
      expect(upload.request.method).toBe('POST');
      upload.flush({ _id: 'media' }, { status: 201, statusText: 'Created' });
    },
  );

  it.each([
    'https://media.example.org/api/v1/photo',
    '//cdn.example.org/document',
    '/assets/i18n/fr.json',
  ])('ne transmet jamais la session à %s', (url) => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    http.get(url).subscribe();
    const request = httpMock.expectOne(url);
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.headers.has('X-Doniso-Space')).toBe(false);
    request.flush({});
  });

  it.each([false, true])(
    'écarte une lecture tardive de A après connexion de B (rejeu %s)',
    (retry) => {
      tokenStorage.setTokens(MOCK_JWT, 'ref');
      const next = jest.fn();
      const error = jest.fn();
      http.get('/api/v1/eleves').subscribe({ next, error });
      if (retry) {
        httpMock.expectOne('/api/v1/eleves').flush(null, { status: 401, statusText: 'Expiré' });
        httpMock
          .expectOne((r) => r.url.endsWith('/auth/refresh'))
          .flush({
            access_token: MOCK_JWT,
            refresh_token: 'new-ref',
            expires_in: 900,
          });
      }
      const pending = httpMock.expectOne('/api/v1/eleves');
      tokenStorage.setTokens(
        'h.' + btoa(JSON.stringify({ sub: 'uid2', ecole_id: 'school-A' })) + '.s',
        'B',
      );
      pending.flush([{ nom: 'Élève de A' }]);
      expect(next).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
    },
  );

  it('refuse la lecture précédente si le même utilisateur a perdu son rôle', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    const error = jest.fn();
    http.get('/api/v1/eleves').subscribe({ error });
    const claims = JSON.parse(atob(MOCK_JWT.split('.')[1]));
    claims.realm_access.roles = ['PARENT'];
    tokenStorage.setTokens('h.' + btoa(JSON.stringify(claims)) + '.s', 'new-ref');
    httpMock.expectOne('/api/v1/eleves').flush([]);
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
  });

  it('conserve une lecture pendant une rotation ordinaire du même compte', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    const next = jest.fn();
    http.get('/api/v1/eleves').subscribe(next);
    const claims = JSON.parse(atob(MOCK_JWT.split('.')[1]));
    claims.iat = 42;
    tokenStorage.setTokens('h.' + btoa(JSON.stringify(claims)) + '.s', 'new-ref');
    httpMock.expectOne('/api/v1/eleves').flush([]);
    expect(next).toHaveBeenCalledWith([]);
  });

  it('un changement d’école interdit de rejouer une lecture ordinaire après un 401', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    let status: number | undefined;
    http.get('/api/v2/sections').subscribe({ error: (e) => (status = e.status) });
    const read = httpMock.expectOne('/api/v2/sections');
    tokenStorage.setTokens(
      'header.' + btoa(JSON.stringify({ sub: 'uid1', ecole_id: 'B' })) + '.sig',
      'refB',
    );
    read.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(status).toBe(409);
    httpMock.expectNone('/api/v2/sections');
  });

  it('ajoute le header Authorization sur les requêtes protégées', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');

    http.get('/api/v1/eleves').subscribe();

    const req = httpMock.expectOne('/api/v1/eleves');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${MOCK_JWT}`);
    req.flush([]);
  });

  it('refuse un replay appartenant à une autre session avant tout appel réseau', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    let status: number | undefined;
    http
      .post(
        '/api/v1/acquis',
        {},
        {
          context: new HttpContext().set(OFFLINE_REQUEST_SCOPE, 'autre utilisateur'),
        },
      )
      .subscribe({
        error: (error) => {
          status = error.status;
        },
      });
    expect(status).toBe(409);
    httpMock.expectNone('/api/v1/acquis');
  });

  it('ne rejoue pas avec B si le compte change pendant un refresh de A', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    const otherToken = `header.${btoa(JSON.stringify({ sub: 'uid2', ecole_id: 'school-A' }))}.sig`;
    jest.spyOn(authService, 'refreshToken').mockImplementation(() => {
      tokenStorage.setTokens(otherToken, 'ref-B');
      return of({ access_token: otherToken, refresh_token: 'ref-B', expires_in: 3600 });
    });
    let status: number | undefined;
    http
      .post(
        '/api/v1/acquis',
        {},
        {
          context: new HttpContext().set(OFFLINE_REQUEST_SCOPE, offlineSessionScope(MOCK_JWT)),
        },
      )
      .subscribe({
        error: (error) => {
          status = error.status;
        },
      });
    httpMock.expectOne('/api/v1/acquis').flush('Expiré', { status: 401, statusText: 'Expiré' });
    expect(status).toBe(409);
    httpMock.expectNone('/api/v1/acquis');
  });

  it("n'ajoute pas de header si pas de token", () => {
    http.get('/api/v1/eleves').subscribe();

    const req = httpMock.expectOne('/api/v1/eleves');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush([]);
  });

  it("ne modifie pas les requêtes vers les endpoints d'auth", () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');

    http.post('http://localhost:3000/api/v1/auth/login', {}).subscribe();

    const req = httpMock.expectOne('http://localhost:3000/api/v1/auth/login');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('propage les erreurs non-401', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');
    let error: unknown;

    http.get('/api/v1/eleves').subscribe({ error: (e) => (error = e) });

    const req = httpMock.expectOne('/api/v1/eleves');
    req.flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect((error as { status: number }).status).toBe(403);
  });

  it('tente un refresh sur 401 puis rejoue la requête', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');

    http.get('/api/v1/eleves').subscribe();

    // Première requête → 401
    const req1 = httpMock.expectOne('/api/v1/eleves');
    req1.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // Appel refresh
    const refreshReq = httpMock.expectOne((r) => r.url.includes('/auth/refresh'));
    refreshReq.flush({
      access_token: MOCK_JWT,
      refresh_token: 'new-ref',
      expires_in: 3600,
    });

    // Requête rejouée
    const req2 = httpMock.expectOne('/api/v1/eleves');
    req2.flush([]);
  });

  it("propage l'erreur si le refresh échoue sur 401", (done) => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');

    http.get('/api/v1/eleves').subscribe({
      error: () => done(),
    });

    // Première requête → 401
    const req1 = httpMock.expectOne('/api/v1/eleves');
    req1.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // Refresh échoue → logout déclenché
    const refreshReq = httpMock.expectOne((r) => r.url.includes('/auth/refresh'));
    refreshReq.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // logout envoie une requête de déconnexion — il faut la consommer
    const logoutReq = httpMock.expectOne((r) => r.url.includes('/auth/logout'));
    logoutReq.flush({});
  });

  /**
   * SEC/UX — Déconnexions intempestives.
   *
   * Le backend fait TOURNER le refresh token et blocklist l'ancien JTI dès le
   * premier appel. Sans mutualisation, N requêtes parallèles expirant ensemble
   * (le cas nominal au retour sur l'app) déclenchaient N appels /auth/refresh
   * avec le MÊME token : le premier passait, les suivants recevaient
   * « Refresh token révoqué » et déconnectaient un utilisateur dont la session
   * était pourtant saine.
   */
  it('ne déclenche QU’UN SEUL refresh pour plusieurs 401 concurrents', () => {
    tokenStorage.setTokens(MOCK_JWT, 'ref');

    // Trois requêtes partent en parallèle, comme au chargement d'un tableau de bord.
    http.get('/api/v1/eleves').subscribe();
    http.get('/api/v1/sections').subscribe();
    http.get('/api/v1/messages').subscribe();

    // Toutes expirent en même temps.
    httpMock.expectOne('/api/v1/eleves').flush('Unauthorized', {
      status: 401,
      statusText: 'Unauthorized',
    });
    httpMock.expectOne('/api/v1/sections').flush('Unauthorized', {
      status: 401,
      statusText: 'Unauthorized',
    });
    httpMock.expectOne('/api/v1/messages').flush('Unauthorized', {
      status: 401,
      statusText: 'Unauthorized',
    });

    // UN SEUL appel de refresh doit être parti (et non trois).
    const refreshReqs = httpMock.match((r) => r.url.includes('/auth/refresh'));
    expect(refreshReqs.length).toBe(1);

    refreshReqs[0].flush({
      access_token: MOCK_JWT,
      refresh_token: 'new-ref',
      expires_in: 900,
    });

    // Les trois requêtes sont rejouées avec le nouveau token — personne n'est
    // déconnecté, et aucun appel /auth/logout n'est parti.
    httpMock.expectOne('/api/v1/eleves').flush([]);
    httpMock.expectOne('/api/v1/sections').flush([]);
    httpMock.expectOne('/api/v1/messages').flush([]);

    httpMock.expectNone((r) => r.url.includes('/auth/logout'));
  });
});
