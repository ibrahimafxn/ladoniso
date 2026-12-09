import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { TokenStorageService } from '../auth/token-storage.service';
import { OfflineDbService } from '../services/offline-db.service';
import { offlineInterceptor } from './offline.interceptor';

const jwt = (claims: object = {}) =>
  `header.${btoa(JSON.stringify({ sub: 'user-a', ecole_id: 'school-a', exp: Math.floor(Date.now() / 1000) + 3600, mfa_required: false, ...claims }))}.sig`;

describe('offlineInterceptor — cache de lecture limité et isolé', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let online: boolean;
  let token: string | null;
  let db: {
    getCachedResponse: jest.Mock;
    putCachedResponse: jest.Mock;
    clearCachedResponses: jest.Mock;
  };
  const cached = {
    key: 'unused',
    url: '/api/v1/sections',
    scope: 'user-a|school-a||',
    body: JSON.stringify([{ nom: 'CP1' }]),
    status: 200,
    statusText: 'OK',
    savedAt: Date.now(),
  };

  beforeEach(() => {
    online = true;
    token = jwt();
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
    db = {
      getCachedResponse: jest.fn().mockResolvedValue(cached),
      putCachedResponse: jest.fn().mockResolvedValue(undefined),
      clearCachedResponses: jest.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineInterceptor])),
        provideHttpClientTesting(),
        { provide: TokenStorageService, useValue: { getAccessToken: () => token } },
        { provide: OfflineDbService, useValue: db },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });
  afterEach(() => httpMock.verify());

  it('préserve la lecture des classes hors ligne pour la session courante', async () => {
    online = false;
    expect(await lastValueFrom(http.get('/api/v1/sections'))).toEqual([{ nom: 'CP1' }]);
    expect(db.getCachedResponse).toHaveBeenCalledWith('user-a|school-a||::GET::/api/v1/sections');
  });
  it('ne stocke que les lectures autorisées', async () => {
    const result = lastValueFrom(http.get('/api/v1/sections'));
    httpMock.expectOne('/api/v1/sections').flush([{ nom: 'CP1' }]);
    await result;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(db.putCachedResponse).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'user-a|school-a||' }),
    );
  });
  it.each([
    '/api/v1/eleves',
    '/api/v1/eleves/id/sante',
    '/api/v1/messages',
    '/api/v1/portail-famille/dossiers',
    '/api/v1/users/me',
    '/api/v1/sections/id',
  ])('ne conserve pas %s, même si la lecture réussit', async (url) => {
    const result = lastValueFrom(http.get(url));
    httpMock.expectOne(url).flush({ secret: 'private' });
    await result;
    expect(db.putCachedResponse).not.toHaveBeenCalled();
  });
  it('ne relit jamais une ancienne fiche sensible hors ligne', async () => {
    online = false;
    const result = lastValueFrom(http.get('/api/v1/eleves/id/sante'));
    const rejected = expect(result).rejects.toBeDefined();
    httpMock.expectOne('/api/v1/eleves/id/sante').error(new ProgressEvent('error'));
    await rejected;
    expect(db.getCachedResponse).not.toHaveBeenCalled();
  });
  it.each([
    null,
    jwt({ exp: 1 }),
    jwt({ mfa_required: true, mfa_verified: false }),
    jwt({ must_change_password: true }),
  ])('refuse le cache sans session complète et valide', async (invalidToken) => {
    token = invalidToken;
    online = false;
    const result = lastValueFrom(http.get('/api/v1/sections'));
    httpMock.expectOne('/api/v1/sections').flush([]);
    await result;
    expect(db.getCachedResponse).not.toHaveBeenCalled();
  });
  it('sépare les écoles et les sessions d’incarnation', async () => {
    online = false;
    token = jwt({ ecole_id: 'school-b', impersonation_session_id: 'support-1' });
    await lastValueFrom(http.get('/api/v1/sections'));
    expect(db.getCachedResponse).toHaveBeenCalledWith(
      'user-a|school-b||support-1::GET::/api/v1/sections',
    );
  });
  it('ne met pas en cache une réponse arrivée après déconnexion', async () => {
    const result = lastValueFrom(http.get('/api/v1/sections'));
    token = null;
    httpMock.expectOne('/api/v1/sections').flush([]);
    await result;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(db.putCachedResponse).not.toHaveBeenCalled();
  });
  it('ne rend pas un ancien cache après changement de compte pendant la lecture', async () => {
    online = false;
    let release!: (value: typeof cached) => void;
    db.getCachedResponse.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const result = lastValueFrom(http.get('/api/v1/sections'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    token = jwt({ sub: 'user-b' });
    release(cached);
    await new Promise((resolve) => setTimeout(resolve, 0));
    httpMock.expectOne('/api/v1/sections').flush([{ nom: 'classe B' }]);
    expect(await result).toEqual([{ nom: 'classe B' }]);
  });
});
