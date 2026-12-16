import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaiementsMobileApiService } from '../../core/services/paiements-mobile-api.service';
import { PaiementRetourComponent } from './paiement-retour.component';

describe('Retour du prestataire de paiement', () => {
  const verifierRetour = jest.fn();
  function open(transaction_id = 'T-1') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ transaction_id }) } },
        },
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleSlug: 'ecole' }) } },
        { provide: PaiementsMobileApiService, useValue: { verifierRetour } },
      ],
    });
    const page = TestBed.createComponent(PaiementRetourComponent).componentInstance;
    page.ngOnInit();
    return page;
  }
  beforeEach(() => {
    verifierRetour.mockReset();
  });
  it('ne signale pas une attente sans référence', () => {
    expect(open(' ').statut()).toBe('missing');
    expect(verifierRetour).not.toHaveBeenCalled();
  });
  it('autorise un nouvel essai après une erreur et évite les appels en double', () => {
    const result = new Subject<{ statut: string }>();
    verifierRetour
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(result);
    const page = open();
    expect(page.statut()).toBe('unavailable');
    page.reverifier();
    page.reverifier();
    expect(verifierRetour).toHaveBeenCalledTimes(2);
    expect(page.statut()).toBe('checking');
    result.next({ statut: 'success' });
    result.complete();
    expect(page.statut()).toBe('success');
  });
  it('refuse un statut inconnu', () => {
    verifierRetour.mockReturnValueOnce(of({ statut: 'inconnu' }));
    expect(open().statut()).toBe('unavailable');
  });
});
