import { AuthService } from '../../core/auth/auth.service';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { GrillesTarifairesComponent } from './grilles-tarifaires.component';
import {
  EditionGrille,
  GrillesTarifairesApiService,
} from '../../core/services/grilles-tarifaires-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

function edition(): EditionGrille {
  return {
    anneeScol: '2027-2028',
    historique: [],
    versionBase: 0,
    version: 0,
    niveaux: [],
    modele: ['NIDO', 'TPS'].map((niveau) => ({
      niveau,
      inscription: 120000,
      reinscription: 100000,
      formules: ['BEBE_MOINS_12_MOIS_SANS_CANTINE', 'BEBE_12_MOIS_PLUS_AVEC_CANTINE'].map(
        (formule) => ({
          formule,
          juinInscription: true,
          echeances: [{ code: 'M09', dateLimite: '2027-09-05', montant: 85000 }],
        }),
      ),
    })),
    remiseFratrie: {
      active: true,
      seuilEnfants: 2,
      montantParPlan: { MENSUEL: 5000, TRIMESTRIEL: 10000, ANNUEL: 20000 },
    },
    penaliteRetard: { active: true, heureLimite: '17:30', toleranceMinutes: 20, montant: 5000 },
  };
}

describe('Grille de l’établissement', () => {
  const api = { edition: jest.fn(), enregistrer: jest.fn() };
  const confirm = jest.fn();
  const dossier = 'a'.repeat(24);
  let page: GrillesTarifairesComponent;
  beforeEach(() => {
    jest.resetAllMocks();
    confirm.mockResolvedValue(true);
    api.edition.mockReturnValue(of(edition()));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { currentUser: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({
                anneeScol: '2027-2028',
                dossier,
                niveau: 'TPS',
                formule: 'journee_complete_cantine',
              }),
            },
          },
        },
        { provide: GrillesTarifairesApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: AnneeScolaireActiveService, useValue: { resolve: () => of('2026-2027') } },
      ],
    });
    page = TestBed.createComponent(GrillesTarifairesComponent).componentInstance;
    page.ngOnInit();
  });
  it('ouvre le lien de 3e année au Mali et ajoute une seule ligne vide par clic', () => {
    const data = edition();
    data.anneeScol = '2026-2027';
    data.niveauxProposes = ['ML_PRESC_PS', 'ML_FOND1_3A', 'ML_FOND2_7A'];
    data.modele = ['PS', 'CM2'].map(niveau => ({ ...data.modele[0], niveau }));
    api.edition.mockReturnValue(of(data));
    Object.assign(TestBed.inject(ActivatedRoute).snapshot, {
      queryParamMap: convertToParamMap({ anneeScol: data.anneeScol, niveau: 'ML_FOND1_3A' }),
    });
    const fixture = TestBed.createComponent(GrillesTarifairesComponent);
    fixture.detectChanges();
    const composant = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    const ajouter = Array.from(root.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Ajouter 3e année à la grille'));
    expect(ajouter).toBeDefined();
    ajouter!.click();
    fixture.detectChanges();
    expect(root.textContent).toContain('3e année · Droits d’entrée');
    expect(composant.actif('ML_FOND1_3A')?.inscription).toBeNull();
    expect(composant.actif('ML_FOND1_3A')?.formules[0].echeances[0].montant).toBeNull();
    expect(composant.modifie()).toBe(true);
    composant.ajouter(true);
    expect(composant.edition()?.niveaux.map(n => n.niveau)).toEqual([
      'ML_FOND1_3A', 'ML_PRESC_PS', 'ML_FOND2_7A',
    ]);
    expect(api.enregistrer).not.toHaveBeenCalled();
  });

  it('propose le cursus de la rentrée sans supprimer un ancien tarif', () => {
    const data = edition();
    data.modele = ['CP', 'CP1', 'CP2', 'CE1'].map(niveau => ({ ...data.modele[0], niveau }));
    data.niveauxProposes = ['CP1', 'CP2', 'CE1'];
    api.edition.mockReturnValue(of(data));
    page.charger('2027-2028');
    expect(page.edition()?.modele.map(n => n.niveau)).toEqual(['CP1', 'CP2', 'CE1']);
    data.niveaux = [data.modele[0]];
    page.charger('2027-2028');
    expect(page.actif('CP')).toEqual(data.modele[0]);
    expect(page.edition()?.modele.map(n => n.niveau)).toContain('CP');
  });

  it('limite le lycée à ses cycles et ne reprend aucun montant du primaire', () => {
    const data = edition();
    data.modele[0].niveau = 'CM2';
    api.edition.mockReturnValue(of(data));
    (TestBed.inject(AuthService).currentUser as jest.Mock).mockReturnValue({ ecoleCycles: ['lycee'] });
    page.charger('2027-2028');
    page.utiliserExemples.set(true);
    page.ajouter(true);
    expect(page.edition()?.niveaux.map(n => n.niveau)).toEqual(['2nde', '1ere', 'Tle']);
    expect(page.actif('Tle')?.inscription).toBeNull();
    expect(page.actif('Tle')?.formules[0].echeances[0].montant).toBeNull();
    expect(page.exemples.size).toBe(0);
    expect(page.exempleDisponible()).toBe(false);
  });
  it('ouvre le niveau et la formule du dossier sans publication automatique', () => {
    expect(api.edition).toHaveBeenCalledWith('2027-2028', undefined);
    expect(page.niveau()).toBe('TPS');
    expect(page.formuleIndex()).toBe(1);
    expect(page.retour).toEqual(['../inscriptions', dossier]);
    expect(api.enregistrer).not.toHaveBeenCalled();
  });
  it('démarre avec des montants vides et empêche leur publication', async () => {
    page.ajouter();
    expect(page.actif('TPS')!.inscription).toBeNull();
    expect(page.actif('TPS')!.formules[0].echeances[0].montant).toBeNull();
    await page.enregistrer(true);
    expect(api.enregistrer).not.toHaveBeenCalled();
    expect(page.erreur()).toContain('droits');
  });
  it('ne modifie pas le modèle et ne publie pas un brouillon', async () => {
    page.utiliserExemples.set(true);
    page.ajouter();
    page.actif('TPS')!.formules[0].echeances[0].montant = 51000;
    expect(page.edition()?.modele[1].formules[0].echeances[0].montant).toBe(85000);
    api.enregistrer.mockReturnValue(of({ version: 1, statut: 'BROUILLON' }));
    await page.enregistrer(false);
    expect(api.enregistrer).toHaveBeenCalledWith(expect.anything(), false);
    expect(page.modifie()).toBe(false);
    expect(api.edition).toHaveBeenLastCalledWith('2027-2028', 1);
  });
  it('empêche de publier sans le niveau demandé ou avec un montant incorrect', async () => {
    page.niveau.set('NIDO');
    page.utiliserExemples.set(true);
    page.ajouter();
    await page.enregistrer(true);
    expect(page.erreur()).toContain('TPS');
    page.ajouter(true);
    page.actif('TPS')!.inscription = -1;
    await page.enregistrer(true);
    expect(api.enregistrer).not.toHaveBeenCalled();
  });
  it('annule une publication refusée et conserve le travail en cas de conflit', async () => {
    page.utiliserExemples.set(true);
    page.ajouter();
    confirm.mockResolvedValueOnce(false);
    await page.enregistrer(true);
    expect(api.enregistrer).not.toHaveBeenCalled();
    api.enregistrer.mockReturnValue(
      throwError(() => ({ status: 409, error: { message: 'Version plus récente' } })),
    );
    await page.enregistrer(true);
    expect(page.erreur()).toContain('récente');
    expect(page.modifie()).toBe(true);
    expect(page.enCours()).toBe(false);
  });
  it('ne transmet qu’une publication en cas de double clic', async () => {
    page.utiliserExemples.set(true);
    page.ajouter();
    const pending = new Subject();
    api.enregistrer.mockReturnValue(pending);
    await Promise.all([page.enregistrer(true), page.enregistrer(true)]);
    expect(api.enregistrer).toHaveBeenCalledTimes(1);
    expect(await page.peutQuitter()).toBe(false);
    pending.complete();
  });
});
