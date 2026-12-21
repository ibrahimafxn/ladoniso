import { SchoolModulesService } from '../../core/services/school-modules.service';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PointageApiService, PointageEntry } from '../../core/services/pointage-api.service';
import { Section, SectionsApiService } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { SurveillanceDashboardComponent } from './surveillance-dashboard.component';

const SECTIONS: Section[] = [
  {
    _id: 's1',
    ecoleId: 'e1',
    nom: 'CP1 A',
    niveau: 'CP1',
    capacite: 24,
    anneeScol: '2025-2026',
    active: true,
  },
];

const ENTRIES: PointageEntry[] = [
  {
    eleveId: 'el1',
    prenom: 'Awa',
    nom: 'Diarra',
    genre: 'F',
    photoMinioPath: null,
    heureArrivee: null,
    heureDepart: null,
  },
  {
    eleveId: 'el2',
    prenom: 'Yao',
    nom: 'Kouame',
    genre: 'M',
    photoMinioPath: null,
    heureArrivee: '08:02',
    heureDepart: null,
  },
];

describe('SurveillanceDashboardComponent', () => {
  let pointageApi: { getBySection: jest.Mock; pointerArrivee: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };

  beforeEach(async () => {
    pointageApi = {
      getBySection: jest.fn().mockReturnValue(of(ENTRIES)),
      pointerArrivee: jest.fn().mockReturnValue(of({})),
    };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) };

    await TestBed.configureTestingModule({
      imports: [SurveillanceDashboardComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: jest.fn().mockReturnValue({
              ecoleId: 'e1',
              prenom: 'Moussa',
              nom: 'Traoré',
              email: 'surveillant@example.test',
            }),
          },
        },
        { provide: PointageApiService, useValue: pointageApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
    TestBed.inject(SchoolModulesService).update('e1', { _id: 'e1' });
  });

  it('ne consulte ni ne saisit les pointages quand le module est désactivé', () => {
    TestBed.inject(SchoolModulesService).update('e1', { _id: 'e1', pointageActif: false });
    const fixture = TestBed.createComponent(SurveillanceDashboardComponent);
    fixture.detectChanges();
    fixture.componentInstance.pointerArrivee('el1');
    expect(pointageApi.getBySection).not.toHaveBeenCalled();
    expect(pointageApi.pointerArrivee).not.toHaveBeenCalled();
    expect(sectionsApi.getByEcole).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('pointage est indisponible');
  });

  it('charge les pointages globaux de l’école sans section imposée', () => {
    const fixture = TestBed.createComponent(SurveillanceDashboardComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(pointageApi.getBySection).toHaveBeenCalledWith(
      null,
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(fixture.componentInstance.entries()).toHaveLength(2);
    expect(fixture.componentInstance.pendingCount()).toBe(1);
  });

  it("pointe une arrivée depuis le dashboard et met l'élève à jour localement", () => {
    const fixture = TestBed.createComponent(SurveillanceDashboardComponent);
    fixture.detectChanges();

    fixture.componentInstance.pointerArrivee('el1');

    expect(pointageApi.pointerArrivee).toHaveBeenCalledWith(
      'el1',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(
      fixture.componentInstance.entries().find((entry) => entry.eleveId === 'el1')?.heureArrivee,
    ).toMatch(/^\d{2}:\d{2}$/);
    expect(fixture.componentInstance.isSaving('el1')).toBe(false);
  });

  it("affiche une erreur si l'arrivée ne peut pas être enregistrée", () => {
    pointageApi.pointerArrivee.mockReturnValue(throwError(() => new Error('403')));
    const fixture = TestBed.createComponent(SurveillanceDashboardComponent);
    fixture.detectChanges();

    fixture.componentInstance.pointerArrivee('el1');

    expect(fixture.componentInstance.error()).toBe(
      "Impossible d'enregistrer l'arrivée de cet élève.",
    );
    expect(fixture.componentInstance.isSaving('el1')).toBe(false);
  });
});
