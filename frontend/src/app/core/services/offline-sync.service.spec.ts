import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpParams, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { OfflineSyncService } from './offline-sync.service';
import {
  OfflineDbService,
  OfflineRequest,
  requestScope,
  requestMetadata,
} from './offline-db.service';
import { TokenStorageService } from '../auth/token-storage.service';
import { AuthService } from '../auth/auth.service';
import { offlineInterceptor } from '../interceptors/offline.interceptor';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { lastValueFrom } from 'rxjs';

const token = (sub: string, school = 'school-A', version = 1) =>
  `header.${btoa(JSON.stringify({ sub, ecole_id: school, iat: version }))}.signature`;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('OfflineSyncService — intégrité des saisies', () => {
  let service: OfflineSyncService;
  let http: HttpClient;
  let requests: HttpTestingController;
  let currentToken: string;
  let online: boolean;
  let items: OfflineRequest[];
  let db: {
    getPendingMetadata: jest.Mock;
    getRequest: jest.Mock;
    withSyncLock: jest.Mock;
    getAll: jest.Mock;
    enqueue: jest.Mock;
    remove: jest.Mock;
    markFailed: jest.Mock;
  };

  beforeEach(async () => {
    currentToken = token('A');
    online = true;
    items = [];
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
    let locked = false;
    db = {
      getPendingMetadata: jest.fn(async (scope) =>
        items.filter((item) => requestScope(item) === scope).map(requestMetadata),
      ),
      getRequest: jest.fn(async (id) => items.find((item) => item.id === id)),
      withSyncLock: jest.fn(async (work) => {
        if (locked) return;
        locked = true;
        try {
          await work();
        } finally {
          locked = false;
        }
      }),
      getAll: jest.fn(async () => items.slice()),
      enqueue: jest.fn(async (item) => {
        items.push({ ...item, id: items.length + 1, retries: 0, queuedAt: Date.now() });
      }),
      remove: jest.fn(async (id) => {
        items = items.filter((item) => item.id !== id);
      }),
      markFailed: jest.fn(async (id, message) => {
        const item = items.find((item) => item.id === id)!;
        item.retries++;
        item.lastError = message;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineInterceptor, jwtInterceptor])),
        provideHttpClientTesting(),
        { provide: OfflineDbService, useValue: db },
        TokenStorageService,
        { provide: AuthService, useValue: {} },
      ],
    });
    jest
      .spyOn(TestBed.inject(TokenStorageService), 'getAccessToken')
      .mockImplementation(() => currentToken);
    service = TestBed.inject(OfflineSyncService);
    http = TestBed.inject(HttpClient);
    requests = TestBed.inject(HttpTestingController);
    await settle();
  });

  afterEach(() => {
    requests.verify();
    service.ngOnDestroy();
  });

  it('efface le compteur dès la déconnexion locale sans supprimer la file', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    expect(service.pendingCount()).toBe(1);
    currentToken = '';
    TestBed.inject(TokenStorageService).clearTokens();
    expect(service.pendingCount()).toBe(0);
    expect(items).toHaveLength(1);
  });

  it('masque immédiatement le résumé en erreur quand un autre onglet change de compte', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    items[0].lastError = 'Erreur du compte A';
    await service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    expect(service.failedRequest()).not.toBeNull();
    currentToken = token('B');
    window.dispatchEvent(new StorageEvent('storage', { key: 'ent_access_token' }));
    expect(service.pendingCount()).toBe(0);
    expect(service.failedRequest()).toBeNull();
    expect(service.syncError()).toBeNull();
    expect(items).toHaveLength(2);
  });

  it('ignore une lecture IndexedDB terminée après un changement de compte', async () => {
    let finish!: (value: unknown) => void;
    db.getPendingMetadata.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const write = service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    await settle();
    currentToken = token('B');
    finish([{ ...requestMetadata(items[0]), lastError: 'Erreur privée de A' }]);
    await write;
    expect(service.failedRequest()).toBeNull();
    expect(service.syncError()).toBeNull();
    expect(service.pendingCount()).toBe(0);
  });

  it('ne rejoue pas les saisies de A quand B se connecte, même dans la même école', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', { competence: 'lecture' }, currentToken);
    currentToken = token('B');
    await service.sync();
    requests.expectNone('/api/v1/acquis');
    expect(items).toHaveLength(1);
    expect(service.pendingCount()).toBe(0);
    currentToken = token('A', 'school-A', 2);
    const replay = service.sync();
    await settle();
    const req = requests.expectOne('/api/v1/acquis');
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${currentToken}`);
    req.flush({});
    await replay;
    expect(items).toHaveLength(0);
    expect(db.enqueue.mock.calls[0][0].headers).toBe('{}');
  });

  it('isole également deux écoles et les anciennes files contenant un jeton', async () => {
    items.push({
      id: 1,
      url: '/api/v1/acquis',
      method: 'POST',
      body: '{}',
      headers: JSON.stringify({ Authorization: `Bearer ${currentToken}` }),
      queuedAt: 1,
      retries: 0,
    });
    currentToken = token('A', 'school-B');
    await service.sync();
    expect(items).toHaveLength(1);
    requests.expectNone('/api/v1/acquis');
  });

  it('conserve la date des pointages dans la requête mise en file puis rejouée', async () => {
    online = false;
    await lastValueFrom(
      http.patch('/api/v1/pointage/eleve/arrivee', null, {
        params: new HttpParams().set('date', '2026-12-01'),
      }),
    );
    expect(items[0].url).toBe('/api/v1/pointage/eleve/arrivee?date=2026-12-01');
    online = true;
    const replay = service.sync();
    await settle();
    requests.expectOne('/api/v1/pointage/eleve/arrivee?date=2026-12-01').flush({});
    await replay;
    expect(items).toHaveLength(0);
  });

  it('conserve les champs, le fichier et son nom dans un justificatif multipart', async () => {
    online = false;
    const form = new FormData();
    form.append('eleveId', 'enfant-A');
    form.append('note', 'Malade');
    form.append('piece', new File(['certificat'], 'certificat.pdf', { type: 'application/pdf' }));
    await lastValueFrom(http.post('/api/v1/presences/justifications', form));
    expect(items[0].multipart).toHaveLength(3);
    online = true;
    const replay = service.sync();
    await settle();
    const req = requests.expectOne('/api/v1/presences/justifications');
    const body = req.request.body as FormData;
    expect(body.get('eleveId')).toBe('enfant-A');
    expect(body.get('note')).toBe('Malade');
    const file = body.get('piece') as File;
    expect(file.name).toBe('certificat.pdf');
    expect(file.size).toBe(10);
    expect(file.type).toBe('application/pdf');
    expect(req.request.headers.has('Content-Type')).toBe(false);
    req.flush({});
    await replay;
    expect(items).toHaveLength(0);
  });

  it('conserve les actions après six échecs et permet une nouvelle tentative réussie', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', { competence: 'lecture' }, currentToken);
    for (let i = 0; i < 6; i++) {
      const replay = service.sync();
      await settle();
      requests
        .expectOne('/api/v1/acquis')
        .flush('Indisponible', { status: 503, statusText: 'Indisponible' });
      await replay;
    }
    expect(items).toHaveLength(1);
    expect(items[0].retries).toBe(6);
    expect(service.pendingCount()).toBe(1);
    expect(service.syncError()).toContain('503');
    expect(db.remove).not.toHaveBeenCalled();
    const replay = service.sync();
    await settle();
    requests.expectOne('/api/v1/acquis').flush({});
    await replay;
    expect(service.pendingCount()).toBe(0);
    expect(service.syncError()).toBeNull();
  });

  it('arrête le lot après une erreur pour préserver l’ordre des mutations', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', { niveau: 'en_cours' }, currentToken);
    await service.enqueue('/api/v1/acquis', 'POST', { niveau: 'acquis' }, currentToken);
    const replay = service.sync();
    await settle();
    requests.expectOne('/api/v1/acquis').flush('Conflit', { status: 409, statusText: 'Conflit' });
    await replay;
    expect(items).toHaveLength(2);
    requests.expectNone('/api/v1/acquis');
  });

  it('réinitialise le verrou même lorsque la lecture de la base échoue', async () => {
    db.getPendingMetadata.mockRejectedValue(new Error('IndexedDB indisponible'));
    await service.sync();
    expect(service.isSyncing()).toBe(false);
    expect(service.syncError()).toBeTruthy();
  });

  it('garde une ancienne saisie incomplète puis permet son abandon explicite par son auteur', async () => {
    items.push({
      id: 1,
      url: '/api/v1/pointage/eleve/arrivee',
      method: 'PATCH',
      body: 'null',
      headers: JSON.stringify({ Authorization: `Bearer ${currentToken}` }),
      queuedAt: 1,
      retries: 0,
    });
    await service.sync();
    requests.expectNone('/api/v1/pointage/eleve/arrivee');
    expect(items).toHaveLength(1);
    const failure = service.failedRequest()!;
    expect(failure.label).toBe('Pointage');
    currentToken = token('B');
    await service.discardFailedRequest(failure);
    expect(items).toHaveLength(1);
    currentToken = token('A');
    await service.discardFailedRequest(failure);
    expect(items).toHaveLength(0);
    expect(service.failedRequest()).toBeNull();
  });

  it('ne lance pas deux synchronisations quand la lecture IndexedDB est concurrente', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    const first = service.sync();
    const second = service.sync();
    await settle();
    requests.expectOne('/api/v1/acquis').flush({});
    await Promise.all([first, second]);
    expect(db.remove).toHaveBeenCalledTimes(1);
  });
  it('deux instances partagent le verrou et n’envoient qu’une fois la même saisie', async () => {
    const other = TestBed.runInInjectionContext(() => new OfflineSyncService());
    try {
      await service.enqueue('/api/v1/acquis', 'POST', { competence: 'Lecture' }, currentToken);
      const first = service.sync(),
        second = other.sync();
      await settle();
      requests.expectOne('/api/v1/acquis').flush({});
      await Promise.all([first, second]);
      expect(db.remove).toHaveBeenCalledTimes(1);
    } finally {
      other.ngOnDestroy();
    }
  });

  it('une réponse perdue conserve le même identifiant lors de la nouvelle tentative', async () => {
    await service.enqueue('/api/v1/acquis', 'POST', {}, currentToken);
    let replay = service.sync();
    await settle();
    const first = requests.expectOne('/api/v1/acquis');
    const key = first.request.headers.get('Idempotency-Key');
    expect(key).toBeTruthy();
    first.error(new ProgressEvent('error'));
    await replay;
    replay = service.sync();
    await settle();
    const second = requests.expectOne('/api/v1/acquis');
    expect(second.request.headers.get('Idempotency-Key')).toBe(key);
    second.flush({});
    await replay;
    expect(db.getAll).not.toHaveBeenCalled();
  });
});
