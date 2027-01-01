import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { DashboardFrais, Frais, FraisApiService } from '../../core/services/frais-api.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { FraisComponent } from './frais.component';

describe('Bilan financier', () => {
  const vide = { count: 0, totalDu: 0, totalPaye: 0 };
  const bilan: DashboardFrais = {
    anneeScol: '2026-2027',
    totalDu: 9360000,
    totalEncaisse: 8100000,
    tauxRecouvrement: 86.54,
    SOLDE: vide,
    IMPAYE: vide,
    PARTIEL: { count: 1, totalDu: 9360000, totalPaye: 8100000 },
    integrite: { fiable: true, anomaliesDetectees: 0, verifieLe: '2026-10-31' },
    encaissements: [{ _id: 'ESPECES', nombre: 2, montant: 8100000 }],
    totalRecus: 8100000,
    ecartRecus: 0,
    exigible: {
      au: '2026-10-31',
      du: 9360000,
      paye: 8100000,
      taux: 86.54,
      reste: 1260000,
      avances: 0,
      sansDate: 0,
    },
  };
  const api = {
    getDashboard: jest.fn(),
    listEcole: jest.fn(),
    listPaiements: jest.fn(() => of([])),
    enregistrerPaiement: jest.fn(),
    getImpayes: jest.fn(() => of([])),
    listElevesPourFrais: () =>
      of([
        { actif: true, sectionId: 's1', classe: '9e A' },
        { actif: true, sectionId: 's1', classe: '9e A' },
      ]),
    sendRappels: jest.fn(),
  };
  const confirm = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    api.listEcole.mockReturnValue(of([]));
    api.getDashboard.mockReturnValue(of(bilan));
    await TestBed.configureTestingModule({
      imports: [FraisComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleId: 'a' }) } },
        { provide: AnneeScolaireActiveService, useValue: { resolve: () => of('2026-2027') } },
        { provide: TranslationService, useValue: { t: (key: string) => key, lang: () => 'fr' } },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: ToastService, useValue: { show: jest.fn() } },
        { provide: FraisApiService, useValue: api },
      ],
    }).compileComponents();
  });

  function setup() {
    const fixture = TestBed.createComponent(FraisComponent);
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance, page: fixture.nativeElement as HTMLElement };
  }

  it('combine les filtres à l’écran et les réinitialise', () => {
    const { comp, fixture, page } = setup();
    expect(page.querySelector('.echu strong')?.textContent).toContain('86,54 %');
    expect(page.querySelector('.kpi-info .kpi-value')?.textContent).toContain('86,54 %');
    expect(page.querySelector('.ledger-total')?.textContent?.replace(/\s/g, '')).toContain(
      '8100000FCFA',
    );
    const selects = page.querySelectorAll<HTMLSelectElement>('.finance-fields select');
    expect(selects[0].options).toHaveLength(2);
    ['s1', 'MENSUALITE', 'PARTIEL'].forEach((value, i) => {
      selects[i].value = value;
      selects[i].dispatchEvent(new Event('change'));
      fixture.detectChanges();
    });
    expect(api.getDashboard).toHaveBeenLastCalledWith('2026-2027', {
      sectionId: 's1',
      type: 'MENSUALITE',
      statut: 'PARTIEL',
    });
    page.querySelector<HTMLButtonElement>('.finance-filter-head button')!.click();
    expect(comp.nbFiltres()).toBe(0);
    expect(api.getDashboard).toHaveBeenLastCalledWith('2026-2027', {});
  });

  it('garde le bilan en place pendant la requête puis après une réponse courte', () => {
    const { comp, fixture, page } = setup();
    const zone = page.querySelector<HTMLElement>('.frais-page')!;
    jest.spyOn(zone, 'getBoundingClientRect').mockReturnValue({
      top: -240,
      height: window.innerHeight + 1200,
    } as DOMRect);
    const reponse = new Subject<DashboardFrais>();
    api.getDashboard.mockReturnValueOnce(reponse);
    const grille = page.querySelector('.kpi-grid');
    comp.appliquerFiltres({ statut: 'SOLDE' });
    fixture.detectChanges();
    expect(zone.style.minHeight).toBe(`${window.innerHeight + 240}px`);
    expect(page.querySelector('.kpi-grid')).toBe(grille);
    expect(page.querySelector('.finance-results [inert]')).not.toBeNull();
    reponse.next({ ...bilan, encaissements: [], exigible: undefined });
    fixture.detectChanges();
    expect(page.querySelector('.finance-results [inert]')).toBeNull();
    expect(zone.style.minHeight).toBe(`${window.innerHeight + 240}px`);
    comp.setTab('frais');
    fixture.detectChanges();
    expect(zone.style.minHeight).toBe(`${window.innerHeight + 240}px`);
    comp.setFiltreStatut('IMPAYE');
    fixture.detectChanges();
    expect(zone.style.minHeight).toBe(`${window.innerHeight + 240}px`);
  });

  it('préserve la position au clic sur les onglets, même pendant le chargement à vide', () => {
    const { fixture, page } = setup();
    const zone = page.querySelector<HTMLElement>('.frais-page')!;
    const mesure = jest.spyOn(zone, 'getBoundingClientRect');
    const onglets = page.querySelectorAll<HTMLButtonElement>('.tabs .tab-btn');
    const frais = new Subject<never[]>();
    const impayes = new Subject<never[]>();
    api.listEcole.mockReturnValueOnce(frais);
    api.getImpayes.mockReturnValueOnce(impayes);

    for (const [index, decalage, reponse] of [
      [1, 180, frais],
      [2, 95, impayes],
    ] as const) {
      mesure.mockReturnValue({ top: -decalage, height: window.innerHeight + 400 } as DOMRect);
      onglets[index].click();
      fixture.detectChanges();
      const hauteur = `${window.innerHeight + decalage}px`;
      expect(zone.style.minHeight).toBe(hauteur);
      expect(page.querySelector('.loading')).not.toBeNull();
      reponse.next([]);
      fixture.detectChanges();
      expect(page.querySelector('.loading')).toBeNull();
      expect(zone.style.minHeight).toBe(hauteur);
    }

    mesure.mockReturnValue({ top: 50, height: window.innerHeight } as DOMRect);
    onglets[0].click();
    fixture.detectChanges();
    expect(zone.style.minHeight).toBe(`${window.innerHeight - 50}px`);
  });

  it('ignore les réponses tardives et signale les dates inversées', () => {
    const { comp } = setup();
    const ancien = new Subject<DashboardFrais>();
    api.getDashboard.mockReturnValueOnce(ancien);
    comp.appliquerFiltres({ debut: '2026-10-10' });
    comp.appliquerFiltres({ fin: '2026-10-01' });
    ancien.next(bilan);
    expect(comp.dashboard()).toBeNull();
    expect(comp.dashboardError()).toBe('frais.periodeInvalide');
    expect(api.getDashboard).toHaveBeenCalledTimes(2);
    comp.onAnneeChange('2027-2028');
    expect(api.getDashboard).toHaveBeenLastCalledWith('2027-2028', {});
  });

  it('distingue un taux nul d’un taux indéfini et rend les écarts visibles', () => {
    const { comp, fixture, page } = setup();
    expect(comp.formatTaux(0)).toBe('0,00 %');
    comp.dashboard.set({ ...bilan, tauxRecouvrement: null, ecartRecus: 500 });
    fixture.detectChanges();
    expect(page.querySelector('.kpi-info .kpi-value')?.textContent).toBe('—');
    expect(page.querySelector('.integrite-banner--ok')).toBeNull();
    expect(page.querySelector('.ledger-alert')?.textContent).toContain('500 FCFA');
  });

  it('ne lance aucune relance si la direction décline la confirmation', async () => {
    const { comp } = setup();
    comp.impayes.set([{ eleveId: 'e1', eleveNom: 'Test', restant: 100 }]);
    confirm.mockResolvedValueOnce(false);
    await comp.sendRappels();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.sendRappels).not.toHaveBeenCalled();
  });
  it('passe de 386 à 387 soldés après la réponse du serveur', () => {
    const { comp, fixture, page } = setup();
    const frais: Frais = {
      _id: 'reste',
      eleveId: 'e',
      eleveNom: 'Test',
      libelle: 'Frais',
      type: 'MENSUALITE',
      montantDu: 1000,
      montantPaye: 0,
      statut: 'IMPAYE',
      anneeScol: '2026-2027',
      dateEcheance: null,
      createdAt: '2026-10-01',
    };
    const solde: Frais = { ...frais, montantPaye: 1000, statut: 'SOLDE' };
    const anciens = Array.from({ length: 386 }, (_, i) => ({ ...solde, _id: String(i) }));
    api.listEcole.mockClear();
    api.listEcole.mockReturnValueOnce(of([...anciens, frais]));
    comp.setTab('frais');
    comp.setFiltreStatut('IMPAYE');
    fixture.detectChanges();
    expect(comp.effectifsFrais().SOLDE).toBe(386);
    expect(page.querySelector('th[dnSortKey="montantDu"] button')).toBeTruthy();
    comp.openPaiement(frais);
    comp.pMontant.set(1000);
    const recharge = new Subject<Frais[]>();
    api.listEcole.mockReturnValueOnce(recharge);
    api.enregistrerPaiement.mockReturnValueOnce(of({ fraisId: 'reste', numeroRecu: 'R1' }));
    comp.submitPaiement();
    comp.setFiltreStatut('SOLDE');
    fixture.detectChanges();
    expect(page.querySelector('[aria-pressed="true"] b')).toBeNull();
    recharge.next([...anciens, solde]);
    expect(comp.filteredFrais()).toHaveLength(387);
    expect(comp.dernierFrais()?.statut).toBe('SOLDE');
    comp.setFiltreStatut('IMPAYE');
    fixture.detectChanges();
    expect(page.textContent).toContain('387');
    expect(api.listEcole).toHaveBeenCalledTimes(2);
  });
});
