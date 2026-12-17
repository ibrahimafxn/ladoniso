import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmService } from '../../core/services/confirm.service';
import { CantineRepasApiService } from '../../core/services/cantine-repas-api.service';
import { of, throwError } from 'rxjs';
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
  let meals: { status: jest.Mock; states: jest.Mock; saisir: jest.Mock; getHistorique: jest.Mock };
  const confirm = jest.fn();
  let elevesApi: { getEleves: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let vqApi: { getByEcoleDate: jest.Mock; getHistorique: jest.Mock; upsert: jest.Mock };
  let authService: Partial<AuthService>;
  let toast: { success: jest.Mock; error: jest.Mock };

  beforeEach(async () => {
    meals = {
      status: jest.fn().mockReturnValue(of({ closed: false })),
      states: jest.fn().mockReturnValue(of([{ eleveId: 'el1', revision: 1, etat: 'absent' }])),
      saisir: jest.fn().mockReturnValue(of({})),
      getHistorique: jest.fn().mockReturnValue(of([])),
    };
    confirm.mockResolvedValue(true);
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
        { provide: ConfirmService, useValue: { confirm } },
        { provide: CantineRepasApiService, useValue: meals },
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

    expect(meals.states).not.toHaveBeenCalled();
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

  it('pagine les fiches, conserve les dates et revient au début après réinitialisation', () => {
    registerLocaleData(localeFr);
    const entries = Array.from({ length: 8 }, (_, i) => ({
      _id: String(i),
      elevePrenom: 'Élève ' + i,
      sectionId: 's1',
      date: i < 7 ? '2026-12-16' : '2026-12-15',
      humeur: null,
      repas: null,
      sieste: null,
    }));
    vqApi.getHistorique.mockReturnValue(of(entries));
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.toggleHistory();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const results = root.querySelector<HTMLElement>('.sj-history-list')!;
    results.scrollIntoView = jest.fn();
    expect(root.querySelectorAll('.sj-history-card')).toHaveLength(6);
    expect(root.querySelectorAll('.sj-history-day')).toHaveLength(1);
    root.querySelectorAll<HTMLButtonElement>('.pg-step')[1].click();
    fixture.detectChanges();
    expect(results.scrollIntoView).toHaveBeenCalled();
    expect(root.querySelectorAll('.sj-history-card')).toHaveLength(2);
    expect(root.querySelectorAll('.sj-history-day')).toHaveLength(2);
    expect(component.historyEntries()).toHaveLength(8);
    expect(component.visibleHistory()[0]._id).toBe('6');
    vqApi.getHistorique.mockReturnValue(of(entries.slice(0, 1)));
    component.resetHistoryFilters();
    fixture.detectChanges();
    expect(component.historyPage()).toBe(1);
    expect(root.querySelector('.pagination')).toBeNull();
    expect(root.querySelectorAll('.sj-history-card')).toHaveLength(1);
  });

  it('donne priorité à la cantine et corrige le statut sans réécrire les notes', async () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'DIRECTEUR');
    vqApi.getByEcoleDate.mockReturnValue(of([{ eleveId: 'el1', repas: 'tout' }]));
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.sj-meal-select');
    expect(select.value).toBe('absent');
    select.value = 'partiel';
    confirm.mockResolvedValueOnce(false);
    await c.correctMeal(ELEVES[0], select);
    expect(meals.saisir).not.toHaveBeenCalled();
    expect(select.value).toBe('absent');
    select.value = 'partiel';
    await c.correctMeal(ELEVES[0], select);
    fixture.detectChanges();
    expect(meals.saisir).toHaveBeenCalledWith('el1', c.today, 'partiel', undefined, 1);
    expect(select.value).toBe('partiel');
    c.setCommentaire('el1', 'Note');
    c.saveAll();
    expect(vqApi.upsert.mock.calls[0][0]).not.toHaveProperty('repas');
  });

  it('laisse la saisie pédagogique accessible en cas de panne cantine', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'ADMIN');
    meals.states.mockReturnValue(throwError(() => new Error()));
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.mealsError()).toBe(true);
    expect(fixture.componentInstance.eleves()).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.sj-meal-select').disabled).toBe(true);
  });

  it('associe le repas au bon élève et au bon jour de chaque compte rendu', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'DIRECTEUR');
    const entry = { eleveId: 'el1', date: '2026-12-15', repas: 'tout', cantineEtat: 'non_mange' };
    vqApi.getHistorique.mockReturnValue(of([entry]));
    const c = TestBed.createComponent(SuiviJournalierComponent).componentInstance;
    c.toggleHistory();
    expect(c.historyMeal(c.historyEntries()[0])).toBe(c.mealLabel('non_mange'));
  });

  it('limite les ATSEM à la consultation du statut de cantine', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'ATSEM');
    const fixture = TestBed.createComponent(SuiviJournalierComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.meals().get('el1')).toBe('absent');
    expect(fixture.nativeElement.querySelector('.sj-meal-select')).toBeNull();
    expect(meals.saisir).not.toHaveBeenCalled();
  });
});
