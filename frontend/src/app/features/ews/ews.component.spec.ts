import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { EwsApiService, EwsEcole } from '../../core/services/ews-api.service';
import { EwsComponent } from './ews.component';

const DATA: EwsEcole = {
  meta: {
    format: 'DONISO-EWS-v2',
    versionModele: 'DONISO-EWS-RULES-v2',
    ecoleId: 'ecole-1',
    anneeScol: '2025-2026',
    generatedAt: '2026-07-04T00:00:00.000Z',
    fenetreRecenteJours: 30,
    retardImpayesJours: 30,
    nbEleves: 4,
    nbElevesEvalues: 3,
    nbDonneesInsuffisantes: 1,
  },
  resume: {
    eleve: 1,
    surveille: 1,
    aucun: 1,
    indetermine: 1,
    qualiteDonnees: { complete: 2, partielle: 1, insuffisante: 1 },
    parCycle: [
      { cycle: 'primaire', nbEleves: 2, eleve: 1, surveille: 0, aucun: 0, indetermine: 1 },
      { cycle: 'college', nbEleves: 2, eleve: 0, surveille: 1, aucun: 1, indetermine: 0 },
    ],
  },
  eleves: [
    {
      eleveId: 'el1',
      nom: 'Élève 1',
      cycle: 'primaire',
      score: 65,
      niveauRisque: 'eleve',
      qualiteDonnees: 'complete',
      signauxDisponibles: ['presences', 'evaluations'],
      donneesManquantes: [],
      facteurs: [],
    },
    {
      eleveId: 'el2',
      nom: 'Élève 2',
      cycle: 'college',
      score: 35,
      niveauRisque: 'surveille',
      qualiteDonnees: 'partielle',
      signauxDisponibles: ['presences'],
      donneesManquantes: ['évaluations suffisantes'],
      facteurs: [],
    },
    {
      eleveId: 'el3',
      nom: 'Élève 3',
      cycle: 'college',
      score: 5,
      niveauRisque: 'aucun',
      qualiteDonnees: 'complete',
      signauxDisponibles: ['presences', 'evaluations'],
      donneesManquantes: [],
      facteurs: [],
    },
    {
      eleveId: 'el4',
      nom: 'Élève 4',
      cycle: 'primaire',
      score: 0,
      niveauRisque: 'indetermine',
      qualiteDonnees: 'insuffisante',
      signauxDisponibles: [],
      donneesManquantes: ['présences suffisantes', 'évaluations suffisantes'],
      facteurs: [],
    },
  ],
};

describe('EwsComponent', () => {
  let api: { evaluerEcole: jest.Mock; dobConnect: jest.Mock };

  beforeEach(async () => {
    api = {
      evaluerEcole: jest.fn().mockReturnValue(of(DATA)),
      dobConnect: jest.fn().mockReturnValue(of({})),
    };
    await TestBed.configureTestingModule({
      imports: [EwsComponent],
      providers: [{ provide: EwsApiService, useValue: api }],
    }).compileComponents();
  });

  it('affiche des KPI cohérents et sépare les données insuffisantes', () => {
    const fixture = TestBed.createComponent(EwsComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.kpisFiltres()).toEqual({
      eleve: 1,
      surveille: 1,
      aucun: 1,
      indetermine: 1,
      evalues: 3,
      population: 4,
    });
    expect(fixture.nativeElement.textContent).toContain('Données insuffisantes');
    expect(fixture.nativeElement.textContent).toContain('2 complètes');
  });

  it('recalcule les tuiles lorsque le cycle ou le risque est filtré', () => {
    const fixture = TestBed.createComponent(EwsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.filtreCycle.set('primaire');
    expect(component.kpisFiltres()).toEqual({
      eleve: 1,
      surveille: 0,
      aucun: 0,
      indetermine: 1,
      evalues: 1,
      population: 2,
    });

    component.filtreRisque.set('indetermine');
    expect(component.kpisFiltres().population).toBe(1);
    expect(component.kpisFiltres().evalues).toBe(0);
  });

  it('filtre explicitement selon la qualité des données', () => {
    const fixture = TestBed.createComponent(EwsComponent);
    fixture.detectChanges();

    fixture.componentInstance.filtreQualite.set('partielle');

    expect(fixture.componentInstance.elevesFiltres()).toHaveLength(1);
    expect(fixture.componentInstance.elevesFiltres()[0].eleveId).toBe('el2');
  });

  it('efface les anciennes données lorsque l’API échoue', () => {
    api.evaluerEcole.mockReturnValue(
      throwError(() => ({ error: { message: 'Année scolaire invalide' } })),
    );
    const fixture = TestBed.createComponent(EwsComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.data()).toBeNull();
    expect(fixture.componentInstance.error()).toBe('Année scolaire invalide');
  });
});
