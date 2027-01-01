import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AgendaComponent } from './agenda.component';
import { AgendaApiService, Evenement } from '../../core/services/agenda-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AgendaBadgeService } from '../../core/services/agenda-badge.service';
import { TranslationService } from '../../core/services/translation.service';

const EVENEMENTS: Evenement[] = [
  {
    _id: 'ev1',
    ecoleId: 'e1',
    titre: 'Réunion parents',
    type: 'REUNION',
    dateDebut: '2025-11-10T09:00:00Z',
    dateFin: '2025-11-10T10:00:00Z',
    destinataires: 'ecole',
    visibleParents: true,
  },
  {
    _id: 'ev2',
    ecoleId: 'e1',
    titre: 'Sortie piscine',
    type: 'SORTIE',
    dateDebut: '2025-11-17T08:00:00Z',
    dateFin: '2025-11-17T16:00:00Z',
    destinataires: 'ecole',
    visibleParents: true,
  },
];

describe('AgendaComponent', () => {
  let agendaApi: { getByEcole: jest.Mock; create: jest.Mock; update: jest.Mock; remove: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    agendaApi = {
      getByEcole: jest.fn().mockReturnValue(of([])),
      create: jest.fn().mockReturnValue(of({})),
      update: jest.fn().mockReturnValue(of({})),
      remove: jest.fn().mockReturnValue(of({})),
    };
    authService = {
      currentUser: jest.fn().mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['DIRECTEUR'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [AgendaComponent],
      providers: [
        provideRouter([]),
        { provide: AgendaApiService, useValue: agendaApi },
        {
          provide: SectionsApiService,
          useValue: { getByEcole: jest.fn().mockReturnValue(of([])) },
        },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        { provide: AgendaBadgeService, useValue: { refresh: jest.fn() } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    }).compileComponents();
  });

  it('ne diffuse pas un conseil de classe à toute l’école faute de sélection', async () => {
    const comp = TestBed.createComponent(AgendaComponent).componentInstance;
    comp.titre.set('Conseil de classe');
    comp.dateDebut.set('2027-01-06T09:00');
    comp.dateFin.set('2027-01-06T10:00');
    comp.destinataires.set('section');
    await comp.saveEvenement();
    expect(comp.error()).toBe('agenda.choisirClasse');
    expect(agendaApi.create).not.toHaveBeenCalled();
    comp.sectionId.set('s1');
    comp.visibleParents.set(false);
    expect(comp.buildDto()).toMatchObject({ sectionId: 's1', visibleParents: false });
    comp.destinataires.set('ecole');
    expect(comp.buildDto().sectionId).toBeUndefined();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(AgendaComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge les événements au démarrage', () => {
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    expect(agendaApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.evenements()).toEqual(EVENEMENTS);
  });

  it('evenementsFiltres filtre par type', () => {
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    fixture.componentInstance.filterType.set('REUNION');
    const result = fixture.componentInstance.evenementsFiltres();
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe('REUNION');
  });

  it('evenementsFiltres filtre par texte', () => {
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    fixture.componentInstance.searchQuery.set('piscine');
    const result = fixture.componentInstance.evenementsFiltres();
    expect(result).toHaveLength(1);
    expect(result[0].titre).toBe('Sortie piscine');
  });

  it('evenementsParSemaine groupe par semaine', () => {
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    const groups = fixture.componentInstance.evenementsParSemaine();
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((g) => Array.isArray(g.items))).toBe(true);
  });

  it('applique un modèle de publication intelligent', () => {
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const template = component.agendaTemplates[0];
    component.applyTemplate(template);

    expect(component.type()).toBe(template.type);
    expect(component.titre()).toBe(template.title);
    expect(component.description()).toContain('📅');
    expect(component.description()).toContain('🎯');
  });

  it("affiche dans le DOM le type réel de l'événement édité, pas le premier de la liste", () => {
    // Piège Angular : un `<select [value]>` combiné à des `<option>` générées
    // par `@for` s'évalue AVANT que les options n'existent dans le DOM au
    // premier rendu — le navigateur retombe alors sur la 1ère option
    // (`ACTIVITE`) quel que soit le type réel. Le binding correct passe par
    // `[selected]` sur chaque `<option>`.
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.startEdit({ ...EVENEMENTS[1], type: 'REUNION' });
    fixture.detectChanges();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.form-group select');
    expect(select.value).toBe('REUNION');
  });

  it("ne propose jamais « Congé / fermeture », ni en création ni en édition d'un événement déjà projeté", () => {
    // Ce type n'est fiable que produit par le calendrier scolaire
    // (`PeriodeFermeture` → `getFermetureDuJour`), qui alimente aussi la météo de
    // l'école. Le sélectionner ici — même pour un événement déjà `CONGE` —
    // resterait un simple libellé sans jamais fermer l'école pour la météo.
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.formTypeOptions).not.toContain('CONGE');

    component.openForm();
    fixture.detectChanges();
    let options: HTMLOptionElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.form-group select option'),
    );
    expect(options.some((o) => o.value === 'CONGE')).toBe(false);

    component.startEdit({ ...EVENEMENTS[1], type: 'CONGE' });
    fixture.detectChanges();
    options = Array.from(fixture.nativeElement.querySelectorAll('.form-group select option'));
    expect(options.some((o) => o.value === 'CONGE')).toBe(false);
  });

  it("conserve le type de l'événement édité et masque les modèles rapides en édition", () => {
    agendaApi.getByEcole.mockReturnValue(of(EVENEMENTS));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    // En création, les modèles rapides sont bien proposés.
    component.openForm();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.agenda-template-strip')).toBeTruthy();

    // En édition, le type chargé doit rester celui de l'événement — et les
    // modèles rapides (qui l'écraseraient via `applyTemplate`) disparaissent.
    component.startEdit(EVENEMENTS[1]);
    fixture.detectChanges();

    expect(component.type()).toBe('SORTIE');
    expect(fixture.nativeElement.querySelector('.agenda-template-strip')).toBeNull();
  });

  it('affiche une erreur si le chargement échoue', () => {
    agendaApi.getByEcole.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(AgendaComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe("Impossible de charger l'agenda.");
    expect(fixture.componentInstance.loading()).toBe(false);
  });
});
