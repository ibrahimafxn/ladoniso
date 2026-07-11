import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { PointageComponent } from './pointage.component';
import { PointageApiService } from '../../core/services/pointage-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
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
    active: true,
  },
];

describe('PointageComponent', () => {
  let pointageApi: {
    getBySection: jest.Mock;
    pointerArrivee: jest.Mock;
    pointerDepart: jest.Mock;
    reset: jest.Mock;
  };
  let sectionsApi: { getByEcole: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    pointageApi = {
      getBySection: jest.fn().mockReturnValue(of([])),
      pointerArrivee: jest.fn().mockReturnValue(of({})),
      pointerDepart: jest.fn().mockReturnValue(of({})),
      reset: jest.fn().mockReturnValue(of({})),
    };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['ENSEIGNANT'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [PointageComponent],
      providers: [
        provideRouter([]),
        { provide: PointageApiService, useValue: pointageApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: AuthService, useValue: authService },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(PointageComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge et filtre les sections actives au démarrage', () => {
    const fixture = TestBed.createComponent(PointageComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.sections()).toEqual(SECTIONS);
  });

  it('affiche une erreur si le chargement du pointage échoue', () => {
    pointageApi.getBySection.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(PointageComponent);
    fixture.detectChanges();
    // ngOnInit sélectionne la première section → getBySection échoue
    expect(fixture.componentInstance.error()).toBe('Impossible de charger le pointage.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('charge tous les élèves par défaut pour un surveillant', () => {
    authService.currentUser = jest
      .fn()
      .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['SURVEILLANT'] }) as never;
    authService.hasRole = jest.fn((role: string) => role === 'SURVEILLANT') as never;
    const fixture = TestBed.createComponent(PointageComponent);

    fixture.detectChanges();

    expect(fixture.componentInstance.selectedSectionId()).toBeNull();
    expect(pointageApi.getBySection).toHaveBeenCalledWith(null, expect.any(String));
    expect(fixture.componentInstance.backRoute).toBe('/surveillance');
  });
});
