import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { SchoolModulesService } from '../../core/services/school-modules.service';
import { TestBed } from '@angular/core/testing';
import { NEVER, Subject, of } from 'rxjs';
import { DashboardComponent } from './dashboard.component';
import { DashboardApiService, VueEnsemble } from '../../core/services/dashboard-api.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('DashboardComponent — chargement parallèle', () => {
  it('affiche les données sans attendre l’année ni les élèves et ne relance pas le tableau après la configuration', () => {
    const years = new Subject<any>();
    const eleves = new Subject<any[]>();
    const overview = new Subject<VueEnsemble>();
    const alerts = new Subject<any[]>();
    const dashboard = { getVueEnsemble: jest.fn(() => overview) };
    const presences = { getAlertes: jest.fn(() => alerts) };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ ecoleId: 'school', roles: ['ADMIN'] }),
            hasRole: () => true,
          },
        },
        { provide: DashboardApiService, useValue: dashboard },
        {
          provide: SchoolsApiService,
          useValue: { getAnneesScolaires: () => years, getMonEcole: () => of({ pays: 'CI' }) },
        },
        {
          provide: SectionsApiService,
          useValue: {
            getByEcole: () => of([]),
            preparation: () => of({ cycles: [], tarifs: [], active: '2026-2027' }),
          },
        },
        { provide: PresencesApiService, useValue: presences },
        { provide: ElevesApiService, useValue: { getEleves: () => eleves } },
        { provide: AnneeScolaireActiveService, useValue: { resolve: () => of('2026-2027') } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });
    const component = TestBed.runInInjectionContext(() => new DashboardComponent());
    component.ngOnInit();
    expect(dashboard.getVueEnsemble).toHaveBeenCalledWith('school', undefined);
    expect(presences.getAlertes).toHaveBeenCalledTimes(1);
    const data = { compteurs: { elevesActifs: 3 } } as VueEnsemble;
    overview.next(data);
    overview.complete();
    expect(component.data()).toBe(data);
    expect(component.loading()).toBe(false);
    years.next({ anneeScolaireActive: '2026-2027', anneesScolaires: [] });
    years.complete();
    expect(dashboard.getVueEnsemble).toHaveBeenCalledTimes(1);
    eleves.next([{ _id: 'e1', prenom: 'Awa', nom: 'Koné' }]);
    eleves.complete();
    alerts.next([{ eleveId: 'e1', absences: 3 }]);
    alerts.complete();
    expect(component.alertes()[0].nom).toBe('Awa Koné');
    component.periode.set('2025-2026');
    component.loadVueEnsemble();
    expect(dashboard.getVueEnsemble).toHaveBeenLastCalledWith('school', '2025-2026');
    const stale = new Subject<VueEnsemble>();
    const latest = new Subject<VueEnsemble>();
    dashboard.getVueEnsemble.mockReturnValueOnce(stale).mockReturnValueOnce(latest);
    component.loadVueEnsemble();
    component.loadVueEnsemble();
    expect(stale.observed).toBe(false);
    latest.next(data);
    TestBed.resetTestingModule();
    expect(latest.observed).toBe(false);
  });
});

describe('DashboardComponent — menus directeur', () => {
  it('affiche les accès avant la météo, même pendant le chargement', () => {
    const pointage = signal(true);
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: SchoolModulesService, useValue: { pointage } },
        { provide: AuthService, useValue: { currentUser: () => null, hasRole: () => true } },
        { provide: TranslationService, useValue: translationStub() },
        { provide: DashboardApiService, useValue: { getVueEnsemble: () => NEVER } },
        { provide: PresencesApiService, useValue: { getAlertes: () => NEVER } },
        { provide: ElevesApiService, useValue: { getEleves: () => NEVER } },
        {
          provide: SchoolsApiService,
          useValue: { getAnneesScolaires: () => NEVER, getMonEcole: () => NEVER },
        },
        {
          provide: SectionsApiService,
          useValue: { getByEcole: () => NEVER, preparation: () => NEVER },
        },
        { provide: AnneeScolaireActiveService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const links = () => Array.from(root.querySelectorAll('nav.d-commands a'),
      link => link.getAttribute('href'));
    expect(links()).toEqual([
      '/presences', '/pointage', '/sante-classe', '/bulletins-section',
      '/messages', '/annuaire', '/pilotage', '/parametres-ecole',
    ]);
    expect(root.querySelector('nav.d-commands + .d-meteo-section')).not.toBeNull();
    const icons = Array.from(root.querySelectorAll('.d-commands a .d-cmd__icon'));
    expect(icons.map(icon => icon.textContent)).toEqual([
      '📋', '🕐', '⚕️', '🎓', '💬', '👥', '🏫', '🏫',
    ]);
    pointage.set(false);
    fixture.detectChanges();
    expect(links()).not.toContain('/pointage');
    expect(links()).toHaveLength(7);
  });
});

describe('DashboardComponent — nombre de classes', () => {
  it('reprend le même cursus filtré que la page Sections et reste dans le tenant courant', () => {
    const dashboardSections = [
      { sectionId: 'cp1', nom: 'CP', niveau: 'CP', capacite: 25, nbEleves: 10, tauxRemplissage: 40 },
      { sectionId: 'cp2', nom: 'CP1', niveau: 'CP1', capacite: 25, nbEleves: 10, tauxRemplissage: 40 },
      { sectionId: 'college', nom: '6e', niveau: '6e', capacite: 25, nbEleves: 10, tauxRemplissage: 40 },
    ];
    const sectionsApi = {
      getByEcole: jest.fn(() =>
        of([
          { _id: 'cp1', niveau: 'CP', ecoleId: 'school' },
          { _id: 'cp2', niveau: 'CP1', ecoleId: 'school' },
          { _id: 'college', niveau: '6e', ecoleId: 'school' },
        ]),
      ),
      preparation: jest.fn(() =>
        of({
          active: '2026-2027',
          cycles: ['primaire'],
          niveauxProposes: ['CP'],
          tarifs: [],
        }),
      ),
    };
    const dashboardApi = {
      getVueEnsemble: jest.fn(() => of({ elevesParSection: dashboardSections })),
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ ecoleId: 'school', roles: ['DIRECTEUR'] }),
            hasRole: () => true,
          },
        },
        { provide: DashboardApiService, useValue: dashboardApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        {
          provide: SchoolsApiService,
          useValue: {
            getAnneesScolaires: () => of({ anneeScolaireActive: '2026-2027', anneesScolaires: [] }),
            getMonEcole: () => of({ pays: 'CI' }),
          },
        },
        { provide: PresencesApiService, useValue: { getAlertes: () => of([]) } },
        { provide: ElevesApiService, useValue: { getEleves: () => of([]) } },
        { provide: AnneeScolaireActiveService, useValue: { resolve: () => of('2026-2027') } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });

    const component = TestBed.runInInjectionContext(() => new DashboardComponent());
    component.ngOnInit();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('school');
    expect(component.nombreClassesSections()).toBe(1);
    expect(component.sectionsDashboard().map((section) => section.sectionId)).toEqual([
      'cp1',
    ]);
  });

  it('compte uniquement les classes des niveaux maliens proposés', () => {
    const niveaux = Array.from({ length: 9 }, (_, index) => {
      const annee = index + 1;
      return annee === 1 ? '1re année' : `${annee}e année`;
    });
    const codesProposes = Array.from({ length: 6 }, (_, index) => `ML_FOND1_${index + 1}A`);
    const sections = niveaux.map((niveau, index) => ({
      _id: `section-${index + 1}`,
      ecoleId: 'school',
      niveau,
      nom: `Classe ${niveau}`,
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    }));
    const dashboardSections = sections.map((section) => ({
      sectionId: section._id,
      nom: section.nom,
      niveau: section.niveau,
      capacite: section.capacite,
      nbEleves: 0,
      tauxRemplissage: 0,
    }));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ ecoleId: 'school', roles: ['DIRECTEUR'] }),
            hasRole: () => true,
          },
        },
        {
          provide: DashboardApiService,
          useValue: { getVueEnsemble: () => of({ elevesParSection: dashboardSections }) },
        },
        {
          provide: SectionsApiService,
          useValue: {
            getByEcole: () => of(sections),
            preparation: () =>
              of({
                active: '2026-2027',
                cycles: ['fondamental_1'],
                niveauxProposes: codesProposes,
                tarifs: [],
              }),
          },
        },
        {
          provide: SchoolsApiService,
          useValue: {
            getAnneesScolaires: () => of({ anneeScolaireActive: '2026-2027', anneesScolaires: [] }),
            getMonEcole: () => of({ pays: 'ML' }),
          },
        },
        { provide: PresencesApiService, useValue: { getAlertes: () => of([]) } },
        { provide: ElevesApiService, useValue: { getEleves: () => of([]) } },
        { provide: AnneeScolaireActiveService, useValue: { resolve: () => of('2026-2027') } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });

    const component = TestBed.runInInjectionContext(() => new DashboardComponent());
    component.ngOnInit();

    expect(component.nombreClassesSections()).toBe(6);
    expect(component.sectionsDashboard()).toHaveLength(6);
  });
});
