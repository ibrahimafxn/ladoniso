import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SuiviJournalierComponent } from './suivi-journalier.component';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { VieQuotidienneApiService } from '../../core/services/vie-quotidienne-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';

const SECTIONS: Section[] = [
  {
    _id: 's1',
    ecoleId: 'e1',
    nom: 'Petits',
    niveau: 'PS',
    anneeScol: '2025-2026',
    capacite: 20,
    active: true,
  },
];
const ELEVES: Eleve[] = [
  {
    _id: 'el1',
    ecoleId: 'e1',
    prenom: 'Awa',
    nom: 'Diallo',
    dateNaissance: '2020-01-01',
    actif: true,
    sectionId: 's1',
  },
];

describe('SuiviJournalierComponent', () => {
  let elevesApi: { getEleves: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let vqApi: { getByEcoleDate: jest.Mock; getHistorique: jest.Mock; upsert: jest.Mock };
  let authService: Partial<AuthService>;
  let toast: { success: jest.Mock; error: jest.Mock };

  beforeEach(async () => {
    elevesApi = { getEleves: jest.fn().mockReturnValue(of(ELEVES)) };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) };
    vqApi = {
      getByEcoleDate: jest.fn().mockReturnValue(of([])),
      getHistorique: jest.fn().mockReturnValue(of([])),
      upsert: jest.fn().mockReturnValue(of({})),
    };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['ENSEIGNANT'], sectionId: 's1' }),
      hasRole: jest.fn().mockImplementation((role: string) => role === 'ENSEIGNANT'),
    };
    toast = { success: jest.fn(), error: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [SuiviJournalierComponent],
      providers: [
        provideRouter([]),
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: VieQuotidienneApiService, useValue: vqApi },
        { provide: AuthService, useValue: authService },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge les élèves, sections et données VQ au démarrage', () => {
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();

    expect(elevesApi.getEleves).toHaveBeenCalledWith('e1');
    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(vqApi.getByEcoleDate).toHaveBeenCalled();
    expect(fixture.componentInstance.eleves()).toEqual(ELEVES);
    expect(fixture.componentInstance.sections()).toEqual(SECTIONS);
  });

  it('loading passe à false après le chargement', () => {
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('masque le suivi des repas pour un ENSEIGNANT', () => {
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    expect(fixture.componentInstance.canSeeRepas()).toBe(false);
  });

  it('conserve le suivi des repas pour un ATSEM/DIRECTEUR/ADMIN', () => {
    (authService.hasRole as jest.Mock).mockReturnValue(false);
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    expect(fixture.componentInstance.canSeeRepas()).toBe(true);
  });

  it('charge l’historique complet quand on ouvre le panneau', () => {
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();

    fixture.componentInstance.toggleHistory();

    expect(vqApi.getHistorique).toHaveBeenCalledWith('e1', {
      dateDebut: undefined,
      dateFin: undefined,
      sectionId: undefined,
    });
    expect(fixture.componentInstance.historyOpen()).toBe(true);
  });
});
