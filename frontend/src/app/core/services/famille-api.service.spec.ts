import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FamilleApiService } from './famille-api.service';

it('envoie le contact et la version du compte sans envoyer l’adresse de connexion au PUT', () => {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const http = TestBed.inject(HttpTestingController);
  const ligne = {
    id: 'r1',
    userId: 'p1',
    nom: 'Koné',
    prenom: 'Awa',
    type: 'mere' as const,
    autoriteParentale: false,
    email: 'contact@example.org',
    versionCompte: 'v1',
  };
  TestBed.inject(FamilleApiService)
    .updateResponsables('e1', [{ ...ligne, emailConnexion: 'login@example.org' }])
    .subscribe();
  const req = http.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/eleves/e1/famille'));
  expect(req.request.body).toEqual({ responsablesLegaux: [ligne] });
  req.flush([ligne]);
  http.verify();
});
