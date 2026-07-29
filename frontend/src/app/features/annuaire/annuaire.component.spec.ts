import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AnnuaireComponent } from './annuaire.component';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';

const ELEVES: Eleve[] = [
  {
    _id: 'e1',
    ecoleId: 'sch1',
    prenom: 'Awa',
    nom: 'Diallo',
    dateNaissance: '2020-01-01',
    actif: true,
  },
  {
    _id: 'e2',
    ecoleId: 'sch1',
    prenom: 'Moussa',
    nom: 'Keita',
    dateNaissance: '2021-03-15',
    actif: true,
  },
];

const STAFF = [
  {
    _id: 'u1',
    ecoleId: 'sch1',
    email: 'prof@test.fr',
    prenom: 'Fatou',
    nom: 'Bah',
    roles: ['ENSEIGNANT'],
  },
];

describe('AnnuaireComponent', () => {
  let elevesApi: { getEleves: jest.Mock };
  let utilisateursApi: { list: jest.Mock; listEnseignants: jest.Mock; getMe: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    elevesApi = { getEleves: jest.fn().mockReturnValue(of([])) };
    utilisateursApi = {
      list: jest.fn().mockReturnValue(of([])),
      listEnseignants: jest.fn().mockReturnValue(of([])),
      getMe: jest.fn().mockReturnValue(of({ photoUrl: null })),
    };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of([])) };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'sch1', userId: 'u0', roles: ['DIRECTEUR'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [AnnuaireComponent],
      providers: [
        provideRouter([]),
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: UtilisateursApiService, useValue: utilisateursApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: AuthService, useValue: authService },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(AnnuaireComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge les cartes depuis les élèves et le staff', () => {
    elevesApi.getEleves.mockReturnValue(of(ELEVES));
    utilisateursApi.list.mockReturnValue(of(STAFF));

    const fixture = TestBed.createComponent(AnnuaireComponent);
    fixture.detectChanges();

    expect(elevesApi.getEleves).toHaveBeenCalledWith('sch1');
    expect(utilisateursApi.list).toHaveBeenCalled();
    expect(fixture.componentInstance.loading()).toBe(false);
    expect(fixture.componentInstance.filtered().length).toBeGreaterThan(0);
  });

  it('filtered filtre par rôle', () => {
    elevesApi.getEleves.mockReturnValue(of(ELEVES));
    utilisateursApi.list.mockReturnValue(of(STAFF));

    const fixture = TestBed.createComponent(AnnuaireComponent);
    fixture.detectChanges();

    fixture.componentInstance.filterRole.set('ELEVE');
    const result = fixture.componentInstance.filtered();
    expect(result.every((c) => c.role === 'ELEVE')).toBe(true);
  });

  it('filtered filtre par texte de recherche', () => {
    elevesApi.getEleves.mockReturnValue(of(ELEVES));
    utilisateursApi.list.mockReturnValue(of(STAFF));

    const fixture = TestBed.createComponent(AnnuaireComponent);
    fixture.detectChanges();

    fixture.componentInstance.search.set('Awa');
    const result = fixture.componentInstance.filtered();
    expect(result).toHaveLength(1);
    expect(result[0].prenom).toBe('Awa');
  });

  it('resetFilters remet les filtres à zéro', () => {
    const fixture = TestBed.createComponent(AnnuaireComponent);
    fixture.componentInstance.search.set('test');
    fixture.componentInstance.filterRole.set('ELEVE');
    fixture.componentInstance.resetFilters();

    expect(fixture.componentInstance.search()).toBe('');
    expect(fixture.componentInstance.filterRole()).toBe('all');
    expect(fixture.componentInstance.hasActiveFilter()).toBe(false);
  });

  it("initiales retourne les initiales d'une carte", () => {
    const fixture = TestBed.createComponent(AnnuaireComponent);
    const card = {
      id: '1',
      type: 'eleve' as const,
      prenom: 'Awa',
      nom: 'Diallo',
      role: 'ELEVE',
      roleLabel: 'Élève',
      color: '#fff',
    };
    expect(fixture.componentInstance.initiales(card)).toBe('AD');
  });
});
