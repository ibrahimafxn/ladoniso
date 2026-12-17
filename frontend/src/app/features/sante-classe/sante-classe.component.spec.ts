import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SanteClasseComponent } from './sante-classe.component';
import { SanteApiService } from '../../core/services/sante-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';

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

describe('SanteClasseComponent', () => {
  let santeApi: { getSante: jest.Mock };
  let elevesApi: { getEleves: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    santeApi = { getSante: jest.fn().mockReturnValue(of(null)) };
    elevesApi = { getEleves: jest.fn().mockReturnValue(of([])) };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['ENSEIGNANT'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [SanteClasseComponent],
      providers: [
        provideRouter([]),
        { provide: SanteApiService, useValue: santeApi },
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: AuthService, useValue: authService },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(SanteClasseComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge et filtre les sections actives au démarrage', () => {
    const fixture = TestBed.createComponent(SanteClasseComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.sections()).toEqual(SECTIONS);
  });

  it('sélectionne la première section active, pas une section inactive', () => {
    sectionsApi.getByEcole.mockReturnValue(
      of([
        { ...SECTIONS[0], _id: 'inactive', active: false },
        { ...SECTIONS[0], _id: 'active', active: true },
      ]),
    );

    const fixture = TestBed.createComponent(SanteClasseComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.sections().map((section) => section._id)).toEqual(['active']);
    expect(fixture.componentInstance.selectedSectionId()).toBe('active');
  });

  it('affiche une erreur si le chargement des élèves échoue', () => {
    elevesApi.getEleves.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(SanteClasseComponent);
    fixture.detectChanges();
    // ngOnInit charge les sections puis appelle selectSection(s1) → getEleves échoue
    expect(fixture.componentInstance.error()).toBe('Impossible de charger les élèves.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('affiche une erreur si une fiche santé de la section échoue', () => {
    const eleves: Eleve[] = [
      {
        _id: 'el1',
        ecoleId: 'e1',
        prenom: 'Awa',
        nom: 'Kone',
        sectionId: 's1',
        actif: true,
      },
    ];
    elevesApi.getEleves.mockReturnValue(of(eleves));
    santeApi.getSante.mockReturnValue(throwError(() => new Error('decrypt')));

    const fixture = TestBed.createComponent(SanteClasseComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe(
      'Impossible de charger les informations de santé.',
    );
    expect(fixture.componentInstance.eleves()).toEqual([]);
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it.each(['   ', 'Aucune signalée', 'R.A.S.', 'Rien à signaler', 'Aucune allergie connue'])(
    'ne déclenche aucune alerte pour « %s »',
    (allergies) => {
      elevesApi.getEleves.mockReturnValue(
        of([{ _id: 'e1', prenom: 'Awa', nom: 'Kone', sectionId: 's1', actif: true }]),
      );
      santeApi.getSante.mockReturnValue(
        of({ allergies, traitements: 'Aucun', pathologies: 'Aucune signalée' }),
      );
      const fixture = TestBed.createComponent(SanteClasseComponent);
      fixture.detectChanges();
      fixture.componentInstance.toggleExpand('e1');
      fixture.detectChanges();
      expect(fixture.componentInstance.nombreAlertes()).toBe(0);
      expect(fixture.nativeElement.querySelector('.sc-badge--ok')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.sc-detail-row, .sc-card--alerte')).toBeNull();
    },
  );

  it('garde les précisions et compte chaque enfant concerné une seule fois', () => {
    elevesApi.getEleves.mockReturnValue(
      of(
        ['a', 'b', 'c'].map((_id) => ({
          _id,
          prenom: 'Awa',
          nom: 'Kone',
          sectionId: 's1',
          actif: true,
        })),
      ),
    );
    santeApi.getSante
      .mockReturnValueOnce(of({ allergies: 'Arachide', traitements: 'Aucun sauf en cas de crise' }))
      .mockReturnValueOnce(of({ asthme: true, pathologies: 'RAS' }))
      .mockReturnValueOnce(of({ eczema: true }));
    const fixture = TestBed.createComponent(SanteClasseComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.nombreAlertes()).toBe(3);
    expect(fixture.nativeElement.querySelectorAll('.sc-badge--traitement')).toHaveLength(1);
    expect(fixture.nativeElement.querySelectorAll('.sc-badge--pathologie')).toHaveLength(2);
  });

  it('rétablit les accents des anciennes données de démonstration', () => {
    const fixture = TestBed.createComponent(SanteClasseComponent);
    const component = fixture.componentInstance;

    expect(component.formatHealthText('Epilepsie stabilisee')).toBe('Épilepsie stabilisée');
    expect(component.formatHealthText('Traitement a domicile selon protocole')).toBe(
      'Traitement à domicile selon protocole',
    );
    expect(component.formatHealthText('Dr Koffi, Centre medical Danane')).toBe(
      'Dr Koffi, Centre médical Danane',
    );
  });
});
