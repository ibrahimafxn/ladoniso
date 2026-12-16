import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { FraisApiService, Frais } from '../../core/services/frais-api.service';
import { PaiementsMobileApiService } from '../../core/services/paiements-mobile-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { MesPaiementsComponent } from './mes-paiements.component';

const fee = (id: string) =>
  ({ _id: id, eleveId: id, statut: 'PARTIEL', montantDu: 11001, montantPaye: 1000 }) as Frais;

describe('Paiements des familles', () => {
  const tarif = { fraisSupportesParParents: false, tauxCommission: 2, arrondiMultiple: 5 };
  const getTarification = jest.fn();
  const listEleve = jest.fn();
  const initier = jest.fn();
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    listEleve.mockImplementation((id: string) => of([fee(id)]));
    initier.mockReturnValue(throwError(() => new Error('offline')));
    getTarification.mockReturnValue(of(tarif));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ userId: 'p', ecoleId: 's' }) } },
        { provide: TranslationService, useValue: { t: (key: string) => key, lang: () => 'fr' } },
        {
          provide: ElevesApiService,
          useValue: {
            getEleves: () =>
              of([
                { _id: 'a', prenom: 'Awa', nom: 'Keita' },
                { _id: 'b', prenom: 'Yao', nom: 'Kone' },
              ]),
          },
        },
        { provide: SectionsApiService, useValue: { getByEcole: () => of([]) } },
        { provide: FraisApiService, useValue: { listEleve } },
        {
          provide: PaiementsMobileApiService,
          useValue: { getTarification, initier, listForParent: () => of([]) },
        },
      ],
    });
  });

  function setup() {
    const component = TestBed.createComponent(MesPaiementsComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  it('annule les anciens frais, y compris lors d’un aller-retour rapide', () => {
    const first = new Subject<Frais[]>();
    listEleve.mockReturnValueOnce(first);
    const page = setup();
    page.onSelectEleve('b');
    page.onSelectEleve('a');
    first.next([fee('obsolete')]);
    expect(first.observed).toBe(false);
    expect(page.fraisList()).toEqual([fee('a')]);
  });

  it('ne présente pas une erreur comme un solde réglé', () => {
    listEleve.mockReturnValueOnce(throwError(() => new Error('offline')));
    const page = setup();
    expect(page.feesFailed()).toBe(true);
    page.loadFrais();
    expect(page.feesFailed()).toBe(false);
  });

  it('respecte le montant exact sans commission et arrondit seulement avec commission', () => {
    const page = setup();
    page.toggleFrais('a');
    expect(page.devisPaiement().totalParent).toBe(10001);
    page.tarification.set({ ...tarif, fraisSupportesParParents: true, tauxCommission: 0 });
    expect(page.devisPaiement().totalParent).toBe(10001);
    page.tarification.set({ ...tarif, fraisSupportesParParents: true });
    expect(page.devisPaiement()).toEqual({
      montantEcole: 10001,
      totalParent: 10210,
      fraisPaiement: 209,
    });
  });

  it('ne confirme rien si le tarif du serveur est indisponible', async () => {
    getTarification.mockReturnValueOnce(throwError(() => new Error('offline')));
    const page = setup();
    page.toggleFrais('a');
    page.telephone.set('0700000000');
    await page.payerMobile();
    expect(page.tariffFailed()).toBe(true);
    expect(TestBed.inject(ConfirmService).modal()).toBeNull();
    expect(initier).not.toHaveBeenCalled();
  });

  it('ne transmet qu’une demande et fige le choix pendant la confirmation', async () => {
    const page = setup();
    page.toggleFrais('a');
    page.telephone.set('0700000000');
    const pending = page.payerMobile();
    page.onSelectEleve('b');
    page.toggleFrais('a');
    await page.payerMobile();
    TestBed.inject(ConfirmService).accept();
    await pending;
    expect(initier).toHaveBeenCalledTimes(1);
    expect(initier).toHaveBeenCalledWith({
      eleveId: 'a',
      fraisIds: ['a'],
      telephone: '0700000000',
    });
    expect(page.busy()).toBe(false);
  });
});
