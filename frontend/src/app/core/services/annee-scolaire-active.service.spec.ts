import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AnneeScolaireActiveService } from './annee-scolaire-active.service';
import { SchoolsApiService } from './schools-api.service';
import { AuthService } from '../auth/auth.service';

/**
 * Ce service est appelé dans le constructeur de douze écrans, qui retiennent
 * tous leur premier chargement derrière sa réponse. Ce qui se joue ici n'est
 * pas une micro-optimisation : c'est un aller-retour réseau sériel payé, ou
 * non, avant que la directrice ne voie quoi que ce soit.
 */
describe('AnneeScolaireActiveService', () => {
  const schoolsApi = { getMonEcoleProfil: jest.fn() };
  const utilisateur = { userId: 'u1', ecoleId: 'ec1' };
  const auth = {
    currentUser: jest.fn(() => utilisateur as unknown),
    hasRole: jest.fn(() => false),
  };

  let service: AnneeScolaireActiveService;

  beforeEach(() => {
    jest.clearAllMocks();
    schoolsApi.getMonEcoleProfil.mockReturnValue(of({ anneeScolaireActive: '2026-2027' }));
    auth.currentUser.mockReturnValue(utilisateur as unknown);

    TestBed.configureTestingModule({
      providers: [
        { provide: SchoolsApiService, useValue: schoolsApi },
        { provide: AuthService, useValue: auth },
      ],
    });
    service = TestBed.inject(AnneeScolaireActiveService);
  });

  it('résout l’année configurée en base', () => {
    let annee = '';
    service.resolve().subscribe((a) => (annee = a));

    expect(annee).toBe('2026-2027');
  });

  it('n’interroge le serveur qu’une fois pour la session', () => {
    service.resolve().subscribe();
    service.resolve().subscribe();
    service.resolve().subscribe();

    expect(schoolsApi.getMonEcoleProfil).toHaveBeenCalledTimes(1);
  });

  it('rend la même année aux écrans qui arrivent après le premier', () => {
    service.resolve().subscribe();

    let tardif = '';
    service.resolve().subscribe((a) => (tardif = a));

    expect(tardif).toBe('2026-2027');
  });

  /**
   * Mémoriser un échec figerait le repli pour toute la session — et le repli
   * n'est pas l'année de l'école, c'est une déduction de calendrier.
   */
  it('ne réutilise pas la configuration d’une autre école pour un même identifiant de compte', () => {
    service.resolve().subscribe();
    auth.currentUser.mockReturnValue({ ...utilisateur, ecoleId: 'ec2' });
    schoolsApi.getMonEcoleProfil.mockReturnValue(of({ anneeScolaireActive: '2027-2028' }));
    let annee = '';
    service.resolve().subscribe((value) => {
      annee = value;
    });
    expect(schoolsApi.getMonEcoleProfil).toHaveBeenCalledTimes(2);
    expect(annee).toBe('2027-2028');
  });

  it('ne mémorise pas un échec', () => {
    schoolsApi.getMonEcoleProfil.mockReturnValueOnce(throwError(() => new Error('réseau')));

    let replié = '';
    service.resolve().subscribe((a) => (replié = a));
    expect(replié).toBe(service.fallback());

    let retenté = '';
    service.resolve().subscribe((a) => (retenté = a));

    expect(schoolsApi.getMonEcoleProfil).toHaveBeenCalledTimes(2);
    expect(retenté).toBe('2026-2027');
  });

  /** Un singleton `root` ne se recrée jamais : l'identité doit être une clé. */
  it('ne sert pas l’année d’une école à l’utilisateur suivant', () => {
    service.resolve().subscribe();

    auth.currentUser.mockReturnValue({ userId: 'u2', ecoleId: 'ec2' } as unknown);
    schoolsApi.getMonEcoleProfil.mockReturnValue(of({ anneeScolaireActive: '2025-2026' }));

    let autre = '';
    service.resolve().subscribe((a) => (autre = a));

    expect(autre).toBe('2025-2026');
  });

  it('oublie la valeur mémorisée après une bascule d’année', () => {
    service.resolve().subscribe();
    service.invalider();

    schoolsApi.getMonEcoleProfil.mockReturnValue(of({ anneeScolaireActive: '2027-2028' }));
    let apres = '';
    service.resolve().subscribe((a) => (apres = a));

    expect(apres).toBe('2027-2028');
  });
});
