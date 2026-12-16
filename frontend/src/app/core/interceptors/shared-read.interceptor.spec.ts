import { SchoolsApiService } from '../services/schools-api.service';
import { AppBadgeService } from '../services/app-badge.service';
import { UnreadMessagesService } from '../services/unread-messages.service';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { sharedRead, sharedReadInterceptor } from './shared-read.interceptor';
import { ElevesApiService } from '../services/eleves-api.service';
import { SectionsApiService } from '../services/sections-api.service';
import { loadingInterceptor } from './loading.interceptor';
import { PageLoadingService } from '../services/page-loading.service';
import { MessagesApiService } from '../services/messages-api.service';

describe('Lectures simultanées du tableau de bord', () => {
  let http: HttpClient;
  let mock: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([loadingInterceptor, sharedReadInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    mock = TestBed.inject(HttpTestingController);
  });
  afterEach(() => mock.verify());

  it('partage les profils et le branding simultanés sans conserver de réponse après livraison', () => {
    const api = TestBed.inject(SchoolsApiService);
    for (let i = 0; i < 2; i++) {
      api.getMonEcoleProfil().subscribe();
      api.getAnneesScolaires().subscribe();
      api.getPublicLoginBranding('6b19e6a83e4bb8ed148fda2f').subscribe();
    }
    mock.expectOne((r) => r.url.endsWith('/mon-ecole/profil')).flush({});
    mock.expectOne((r) => r.url.endsWith('/annees-scolaires')).flush({});
    mock.expectOne((r) => r.url.endsWith('/login-branding')).flush({});
    api.getMonEcoleProfil().subscribe();
    mock.expectOne((r) => r.url.endsWith('/mon-ecole/profil')).flush({});
  });

  it('partage les lectures de la navigation et du tableau de bord puis recharge à la demande', () => {
    const next = jest.fn();
    const enfants = TestBed.inject(ElevesApiService);
    const sections = TestBed.inject(SectionsApiService);
    for (let i = 0; i < 2; i++) {
      enfants.getEleves('ecole').subscribe(next);
      sections.getByEcole('ecole').subscribe(next);
    }
    mock.expectOne((r) => r.url.endsWith('/eleves')).flush([]);
    mock.expectOne((r) => r.url.endsWith('/sections')).flush([]);
    expect(next).toHaveBeenCalledTimes(4);
    enfants.getEleves('ecole').subscribe();
    mock.expectOne((r) => r.url.endsWith('/eleves')).flush([]);
  });

  it('isole les sessions et les paramètres et abandonne la lecture au dernier désabonnement', () => {
    const read = (user: string, school: string) =>
      http
        .get('/read', {
          context: sharedRead(),
          headers: { Authorization: user },
          params: { school },
        })
        .subscribe();
    const a = read('a', '1'),
      b = read('a', '1'),
      c = read('b', '1'),
      d = read('a', '2');
    const reqs = mock.match((r) => r.url === '/read');
    expect(reqs).toHaveLength(3);
    a.unsubscribe();
    expect(reqs[0].cancelled).toBe(false);
    for (const subscription of [b, c, d]) subscription.unsubscribe();
    expect(reqs.every((r) => r.cancelled)).toBe(true);
    read('a', '1');
    mock.expectOne('/read?school=1').flush([]);
  });

  it('ne réutilise ni erreur ni lecture antérieure à une mutation', () => {
    const read = () => http.get('/data', { context: sharedRead() }).subscribe({ error: () => {} });
    read();
    mock.expectOne('/data').flush('', { status: 500, statusText: 'Erreur' });
    read();
    http.patch('/data', {}).subscribe();
    mock.expectOne((r) => r.method === 'PATCH').flush({});
    read();
    const reads = mock.match('/data');
    expect(reads).toHaveLength(2);
    reads.forEach((r) => r.flush([]));
  });

  it('laisse les compteurs hors du chargement global', () => {
    TestBed.inject(MessagesApiService).countUnread('ecole').subscribe();
    expect(TestBed.inject(PageLoadingService).activeCount()).toBe(0);
    mock.expectOne((r) => r.url.endsWith('/non-lus')).flush({ nonLus: 0, nonLusVocaux: 0 });
  });
  it('annule les compteurs en cours quand la session se termine', async () => {
    const badges = TestBed.inject(AppBadgeService);
    const messages = TestBed.inject(UnreadMessagesService);
    messages.increment(true);
    badges.refresh('ecole');
    const reqs = mock.match((r) => r.params.get('ecoleId') === 'ecole');
    expect(reqs).toHaveLength(2);
    await badges.clear();
    expect(reqs.every((r) => r.cancelled)).toBe(true);
    expect(messages.voiceCount()).toBe(0);
    expect(messages.count()).toBe(0);
  });
});
