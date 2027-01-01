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
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { SchoolsApiService } from '../../core/services/schools-api.service';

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
  {
    _id: 's2',
    ecoleId: 'e1',
    nom: 'Grands Soleils',
    niveau: 'GS',
    anneeScol: '2025-2026',
    capacite: 25,
    active: true,
  },
];

describe('SectionsComponent', () => {
  let sectionsApi: {
    preparation: jest.Mock;
    elevesSansClasse: jest.Mock;
    rentree: jest.Mock;
    reconduire: jest.Mock;
    getByEcole: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    getEleves: jest.Mock;
  };
  let utilisateursApi: { list: jest.Mock; listEnseignants: jest.Mock };
  let authService: Partial<AuthService>;
  let schoolsApi: { getMonEcole: jest.Mock };

  beforeEach(async () => {
    schoolsApi = {
      getMonEcole: jest.fn().mockReturnValue(
        of({ pays: 'CI', typeEtablissement: 'prescolaire' }),
      ),
    };
    sectionsApi = {
      preparation: jest.fn().mockReturnValue(
        of({
          active: '2027-2028',
          cycles: ['maternelle', 'primaire'],
          tarifs: [{ niveau: 'TPS', version: 1, inscription: 100000, reinscription: 90000 }],
        }),
      ),
      getByEcole: jest.fn().mockReturnValue(of([])),
      create: jest.fn().mockReturnValue(of({})),
      update: jest.fn().mockReturnValue(of({})),
      remove: jest.fn().mockReturnValue(of({})),
      getEleves: jest.fn().mockReturnValue(of([])),
      // Compteur des élèves sans classe : l'écran le charge au démarrage.
      elevesSansClasse: jest.fn().mockReturnValue(of([])),
      rentree: jest.fn(),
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
        { provide: ReferentielApiService, useValue: { getAll: jest.fn().mockReturnValue(of([])) } },
        {
          provide: PresencesApiService,
          useValue: {
            getStats: jest.fn().mockReturnValue(of({})),
            getByDate: jest.fn().mockReturnValue(of([])),
          },
        },
        { provide: UtilisateursApiService, useValue: utilisateursApi },
        { provide: SchoolsApiService, useValue: schoolsApi },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('confirme la rentrée, recharge les classes et affiche les cas à vérifier', async () => {
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    sectionsApi.rentree.mockReturnValue(of({
      depuis: '2026-2027', promus: 5, admissions: 1, creees: ['CE2 C'], aVerifier: 2, dossiersBloques: 1,
    }));
    const confirm = TestBed.inject(ConfirmService).confirm as jest.Mock;
    confirm.mockResolvedValueOnce(false);
    await fixture.componentInstance.lancerRentree();
    expect(sectionsApi.rentree).not.toHaveBeenCalled();
    await fixture.componentInstance.lancerRentree();
    fixture.detectChanges();
    expect(sectionsApi.rentree).toHaveBeenCalledWith('2027-2028');
    expect(sectionsApi.getByEcole).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('CE2 C');
    expect(fixture.nativeElement.textContent).toContain('2 élève(s) à vérifier');
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(SectionsComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('affiche uniquement les niveaux créés et réinitialise un filtre devenu vide', () => {
    sectionsApi.preparation.mockReturnValue(of({
      active: '2025-2026', cycles: ['maternelle', 'primaire'], tarifs: [],
    }));
    sectionsApi.getByEcole.mockReturnValue(of([...SECTIONS, { ...SECTIONS[0], _id: 's3' }]));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(page.visibleNiveauFilterGroups()).toEqual([{ cycle: 'maternelle', niveaux: ['PS', 'GS'] }]);
    page.onFilterNiveau('PS');
    page.sections.set([SECTIONS[1]]);
    expect(page.filterNiveau()).toBe('');
    expect(page.filteredSections()).toEqual([SECTIONS[1]]);
    page.sections.set([]);
    expect(page.visibleNiveauFilterGroups()).toEqual([]);
  });

  it('ordonne les cycles et déduplique les niveaux pour toutes les écoles', () => {
    sectionsApi.preparation.mockReturnValue(of({
      active: '2026-2027', cycles: ['primaire', 'maternelle', 'primaire'], tarifs: [],
    }));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const niveaux = ['CM2', 'GS', 'CP2', 'TPS', 'PS', 'CE2', 'MS', 'CP1', 'CM1', 'CE1'] as const;
    page.sections.set(niveaux.map(niveau => ({ ...SECTIONS[0], _id: niveau, niveau, anneeScol: '2026-2027' })));
    expect(page.visibleNiveauFilterGroups()).toEqual([
      { cycle: 'maternelle', niveaux: ['TPS', 'PS', 'MS', 'GS'] },
      { cycle: 'primaire', niveaux: ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'] },
    ]);
    page.sections.set(SECTIONS.map(s => ({ ...s, niveau: 'TPS', anneeScol: '2026-2027' })));
    expect(page.visibleNiveauFilterGroups()).toEqual([{ cycle: 'maternelle', niveaux: ['TPS'] }]);
    expect(page.groupesCreation().map(g => g.cycle)).toEqual(['maternelle', 'primaire']);
  });

  it('filtre la création par rentrée et garde les anciennes classes consultables', () => {
    sectionsApi.preparation.mockReturnValue(of({
      active: '2027-2028', cycles: ['primaire'], niveauxProposes: ['CP1', 'CP2', 'CE1'], tarifs: [],
    }));
    sectionsApi.getByEcole.mockReturnValue(of([{ ...SECTIONS[0], nom: 'CP A', niveau: 'CP' }]));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(page.allowedNiveaux()).toEqual(['CP1', 'CP2', 'CE1']);
    expect(page.niveau()).toBe('CP1');
    page.onFilterNiveau('CP');
    expect(page.filteredSections().map(s => s.nom)).toEqual(['CP A']);
  });

  it('complète une rentrée déjà commencée et distingue les classes hors cursus', async () => {
    sectionsApi.getByEcole.mockReturnValue(of(SECTIONS));
    sectionsApi.preparation.mockReturnValue(of({
      active: '2027-2028', anneeSource: '2025-2026', cycles: ['primaire'], tarifs: [],
    }));
    sectionsApi.reconduire.mockReturnValue(of({
      depuis: '2025-2026', vers: '2027-2028', creees: ['CE1'], ignorees: ['CP', 'CE2'],
      horsCursus: ['CP'], enseignantsNonRepris: [],
    }));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.querySelector('details.sections-reconduction').open).toBe(false);
    await page.reconduireClasses();
    expect(sectionsApi.reconduire).toHaveBeenCalledWith('2025-2026');
    expect(page.messageReconduction()).toContain('1 déjà présente');
    expect(page.messageReconduction()).toContain('hors cursus ignorées — CP');
  });

  it('propose des libellés lisibles pour les niveaux maliens lors de la création', () => {
    schoolsApi.getMonEcole.mockReturnValue(
      of({ pays: 'ML', typeEtablissement: 'mixte' }),
    );
    sectionsApi.preparation.mockReturnValue(of({
      active: '2027-2028',
      cycles: ['prescolaire', 'fondamental_1', 'secondaire_general'],
      niveauxProposes: ['ML_PRESC_PS', 'ML_FOND1_1A', 'ML_LYCEE_10'],
      tarifs: [],
    }));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;

    expect(page.allowedNiveaux()).toEqual(expect.arrayContaining([
      'ML_PRESC_PS',
      'ML_FOND1_1A',
      'ML_FOND2_7A',
      'ML_LYCEE_10',
      'ML_LYCEE_12',
      'ML_TECH_STI',
    ]));
    expect(page.niveauLabel('ML_FOND1_1A')).toBe('1re année');
  });

  it('charge les sections au démarrage', () => {
    sectionsApi.getByEcole.mockReturnValue(of(SECTIONS));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.sections()).toEqual(SECTIONS);
  });

  it('relie le choix CP1 au filtre dès la première création', async () => {
    sectionsApi.preparation.mockReturnValue(of({
      active: '2027-2028', cycles: ['primaire'], niveauxProposes: ['CP', 'CP1', 'CE1'], tarifs: [],
    }));
    sectionsApi.getByEcole.mockReturnValue(of([{ ...SECTIONS[0], niveau: 'CP', nom: 'CP A' }]));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const root: HTMLElement = fixture.nativeElement;
    page.showForm.set(true);
    fixture.detectChanges();
    expect(root.querySelector('.niveau-pill--cp1')).toBeNull();
    const select = root.querySelector<HTMLSelectElement>('#niveauClasse')!;
    select.value = 'CP1';
    select.dispatchEvent(new Event('change'));
    page.nom.set('CP1 B');
    sectionsApi.create.mockImplementation(classe => of({ ...classe, _id: 'cp1b', active: true }));
    await page.createSection();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.niveau-pill--cp1')!.click();
    fixture.detectChanges();
    expect(page.filteredSections().map(s => s.nom)).toEqual(['CP1 B']);
  });

  it('crée TPS A sur la seule année active avec son tarif et la rend visible', async () => {
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const classe = { nom: 'TPS A', niveau: 'TPS', capacite: 25, anneeScol: '2027-2028' };
    sectionsApi.create.mockReturnValue(of({ ...classe, _id: 't1', active: true, localId: 'l1', localACompleter: true }));
    c.showForm.set(true);
    c.nom.set('  TPS A ');
    c.niveau.set('TPS');
    c.filterNiveau.set('PS');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Grille publiée');
    expect(c.tarif()?.version).toBe(1);
    await c.createSection();
    fixture.detectChanges();
    const prompt = fixture.nativeElement.querySelector('.room-prompt');
    expect(prompt.querySelector('a').getAttribute('href')).toContain('locaux-infrastructures?local=l1');
    prompt.querySelector('button').click();
    expect(c.localACompleter()).toBeNull();
    expect(sectionsApi.create).toHaveBeenCalledWith(classe);
    expect(c.filteredSections()[0].nom).toBe('TPS A');
  });

  it('refuse une capacité invalide et affiche le motif précis d’un refus API', async () => {
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.nom.set('TPS A');
    c.capacite.set(81);
    await c.createSection();
    expect(sectionsApi.create).not.toHaveBeenCalled();
    c.capacite.set(25);
    sectionsApi.create.mockReturnValue(
      throwError(() => ({ error: { message: 'Classe déjà créée' } })),
    );
    await c.createSection();
    expect(c.erreurForm()).toBe('Classe déjà créée');
  });

  it('affiche les deux classes de CE1 de la même année sous un seul filtre', () => {
    const classes = ['CE1 A', 'CE1 B'].map((nom, i) => ({
      ...SECTIONS[i], nom, niveau: 'CE1', anneeScol: '2027-2028',
    }));
    sectionsApi.getByEcole.mockReturnValue(of(classes));
    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const boutons = root.querySelectorAll<HTMLButtonElement>('.niveau-pill--ce1');
    expect(boutons).toHaveLength(1);
    boutons[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.filterNiveau()).toBe('CE1');
    expect(Array.from(root.querySelectorAll('.scard-name'), el => el.textContent?.trim()))
      .toEqual(['CE1 A', 'CE1 B']);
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

  it('affiche les niveaux du cursus malien dans la liste et les filtres', () => {
    schoolsApi.getMonEcole.mockReturnValue(of({ pays: 'ML', typeEtablissement: 'fondamental' }));
    sectionsApi.getByEcole.mockReturnValue(of([{
      _id: 's-3e-a',
      ecoleId: 'e1',
      nom: '3e A',
      niveau: 'ML_FOND2_9A',
      anneeScol: '2027-2028',
      capacite: 30,
      active: true,
    }]));

    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.filteredSections().map(section => section.nom)).toEqual(['3e A']);
    expect(component.visibleNiveauFilterGroups().flatMap(group => group.niveaux))
      .toContain('ML_FOND2_9A');
    expect(component.niveauLabel('ML_FOND1_3A')).toBe('3e année');
    expect(component.niveauShortLabel('ML_FOND1_3A')).toBe('3A');
  });

  it('affiche les classes Mali enregistrées avec les anciens libellés de niveaux', () => {
    const niveaux = [
      '1re année', '2e année', '3e année', '4e année', '5e année',
      '6e année', '7e année', '8e année', '9e année',
    ] as const;
    schoolsApi.getMonEcole.mockReturnValue(of({ pays: 'ML', typeEtablissement: 'fondamental' }));
    sectionsApi.getByEcole.mockReturnValue(of(niveaux.map((niveau, index) => ({
      _id: `s-${index}`,
      ecoleId: 'e1',
      nom: `${niveau} A`,
      niveau,
      anneeScol: '2027-2028',
      capacite: 25,
      active: true,
    })));

    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.filteredSections()).toHaveLength(9);
    expect(component.niveauShortLabel('1re année')).toBe('1A');
    component.onFilterNiveau('ML_FOND1_3A');
    expect(component.filteredSections().map(section => section.nom)).toEqual(['3e année A']);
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
    sectionsApi.elevesSansClasse.mockReturnValue(of([{ _id: 'e1' }, { _id: 'e2' }]));

    const fixture = TestBed.createComponent(SectionsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.elevesSansClasse()).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('aucune classe');
  });
});
