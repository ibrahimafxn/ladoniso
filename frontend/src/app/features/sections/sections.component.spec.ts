import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SectionsComponent } from './sections.component';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ReferentielApiService } from '../../core/services/referentiel-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

const SECTIONS: Section[] = [
  {
    _id: 's1',
    ecoleId: 'e1',
    nom: 'Petits Soleils',
    niveau: 'PS',
    anneeScol: '2025-2026',
    capacite: 20,
  },
  {
    _id: 's2',
    ecoleId: 'e1',
    nom: 'Grands Soleils',
    niveau: 'GS',
    anneeScol: '2025-2026',
    capacite: 25,
  },
];

describe('SectionsComponent', () => {
  let sectionsApi: {
    getByEcole: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    getEleves: jest.Mock;
  };
  let utilisateursApi: { list: jest.Mock; listEnseignants: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    sectionsApi = {
      getByEcole: jest.fn().mockReturnValue(of([])),
      create: jest.fn().mockReturnValue(of({})),
      update: jest.fn().mockReturnValue(of({})),
      remove: jest.fn().mockReturnValue(of({})),
      getEleves: jest.fn().mockReturnValue(of([])),
      // Compteur des élèves sans classe : l'écran le charge au démarrage.
      elevesSansClasse: jest.fn().mockReturnValue(of([])),
      reconduire: jest.fn().mockReturnValue(of({})),
    };
    utilisateursApi = {
      list: jest.fn().mockReturnValue(of([])),
      listEnseignants: jest.fn().mockReturnValue(of([])),
    };
    authService = {
      currentUser: jest.fn().mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['DIRECTEUR'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [SectionsComponent],
      providers: [
        provideRouter([]),
        { provide: SectionsApiService, useValue: sectionsApi },
        {
          provide: SchoolsApiService,
          useValue: {
            getMonEcole: jest
              .fn()
              .mockReturnValue(of({ typeEtablissement: 'maternelle_primaire' })),
          },
        },
        { provide: ReferentielApiService, useValue: { getAll: jest.fn().mockReturnValue(of([])) } },
        {
          provide: PresencesApiService,
          useValue: {
            getStats: jest.fn().mockReturnValue(of({})),
            getByDate: jest.fn().mockReturnValue(of([])),
          },
        },
        { provide: UtilisateursApiService, useValue: utilisateursApi },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(SectionsComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge les sections au démarrage', () => {
    sectionsApi.getByEcole.mockReturnValue(of(SECTIONS));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.sections()).toEqual(SECTIONS);
  });

  it('filteredSections filtre par niveau', () => {
    sectionsApi.getByEcole.mockReturnValue(of(SECTIONS));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    fixture.componentInstance.filterNiveau.set('PS');
    const result = fixture.componentInstance.filteredSections();
    expect(result).toHaveLength(1);
    expect(result[0].niveau).toBe('PS');
  });

  it('filteredSections filtre par texte', () => {
    sectionsApi.getByEcole.mockReturnValue(of(SECTIONS));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    fixture.componentInstance.searchSections.set('Grands');
    const result = fixture.componentInstance.filteredSections();
    expect(result).toHaveLength(1);
    expect(result[0].nom).toBe('Grands Soleils');
  });

  it('filtre les sections hors type d établissement', () => {
    sectionsApi.getByEcole.mockReturnValue(
      of([
        ...SECTIONS,
        {
          _id: 's3',
          ecoleId: 'e1',
          nom: 'Sixième A',
          niveau: '6e',
          anneeScol: '2025-2026',
          capacite: 30,
        },
      ]),
    );
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    const result = fixture.componentInstance.filteredSections();
    expect(result.map((section) => section.niveau)).toEqual(['PS', 'GS']);
  });

  it('affiche une erreur si le chargement échoue', () => {
    sectionsApi.getByEcole.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe('Impossible de charger les sections.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });
  /*
   * Des élèves actifs sans classe n'apparaissent nulle part : ni au pointage,
   * ni à l'appel, ni sur un bulletin. Rien ne le signalait.
   */
  it('signale les élèves qu’aucune classe ne porte', async () => {
    sectionsApi.elevesSansClasse.mockReturnValue(
      of([{ _id: 'e1' }, { _id: 'e2' }]),
    );

    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.elevesSansClasse()).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('aucune classe');
  });
});
