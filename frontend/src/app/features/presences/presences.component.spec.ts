import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError, Subject } from 'rxjs';
import { PresencesComponent } from './presences.component';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { NativeUiService } from '../../core/services/native-ui.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

const SECTIONS: Section[] = [
  { _id: 's1', ecoleId: 'e1', nom: 'Petits', niveau: 'PS', anneeScol: '2025-2026', capacite: 20 },
];
const ELEVES: Eleve[] = [
  {
    _id: 'el1',
    ecoleId: 'e1',
    prenom: 'Awa',
    nom: 'Diallo',
    dateNaissance: '2020-01-01',
    genre: 'Fille',
    sectionId: 's1',
    actif: true,
    inscritCantine: false,
    nationalite: 'Malienne',
  },
];

registerLocaleData(localeFr);

describe('PresencesComponent', () => {
  let presencesApi: {
    getByDate: jest.Mock;
    getStats: jest.Mock;
    saveBulk: jest.Mock;
    getHistorique: jest.Mock;
    getStatsEleves: jest.Mock;
    getJustifications: jest.Mock;
    accepterJustification: jest.Mock;
    rejeterJustification: jest.Mock;
  };
  let elevesApi: { getEleves: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let confirmSvc: { confirm: jest.Mock };
  let nativeUi: { impact: jest.Mock; success: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    presencesApi = {
      getByDate: jest.fn().mockReturnValue(of([])),
      getStats: jest.fn().mockReturnValue(of(null)),
      saveBulk: jest.fn().mockReturnValue(of(undefined)),
      getHistorique: jest.fn().mockReturnValue(of([])),
      getStatsEleves: jest.fn().mockReturnValue(of([])),
      getJustifications: jest.fn().mockReturnValue(of([])),
      accepterJustification: jest.fn().mockReturnValue(of({})),
      rejeterJustification: jest.fn().mockReturnValue(of({})),
    };
    elevesApi = { getEleves: jest.fn().mockReturnValue(of(ELEVES)) };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) };
    confirmSvc = { confirm: jest.fn().mockResolvedValue(true) };
    nativeUi = {
      impact: jest.fn().mockResolvedValue(undefined),
      success: jest.fn().mockResolvedValue(undefined),
    };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['ENSEIGNANT'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [PresencesComponent],
      providers: [
        provideRouter([]),
        { provide: PresencesApiService, useValue: presencesApi },
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: confirmSvc },
        { provide: NativeUiService, useValue: nativeUi },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('identifie la période et la vue choisies après chaque clic', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    for (const selector of ['.pr-session-btn', '.pr-tab']) {
      const buttons = root.querySelectorAll<HTMLButtonElement>(selector);
      expect(buttons.length).toBe(selector === '.pr-tab' ? 3 : 2);
      buttons.forEach((button) => {
        button.click();
        fixture.detectChanges();
        const pressed = root.querySelectorAll(selector + '[aria-pressed="true"]');
        expect(pressed).toHaveLength(1);
        expect(pressed[0]).toBe(button);
      });
    }
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge les sections et les élèves au démarrage', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();

    expect(sectionsApi.getByEcole).toHaveBeenCalledWith('e1');
    expect(elevesApi.getEleves).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.eleves()).toEqual(ELEVES);
  });

  it('affiche une erreur si le chargement des élèves échoue', () => {
    elevesApi.getEleves.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe('Impossible de charger la liste des élèves.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('recharge les statuts déjà enregistrés au lieu de toujours repartir de "present"', () => {
    presencesApi.getByDate.mockReturnValue(
      of([
        {
          _id: 'p1',
          eleveId: 'el1',
          ecoleId: 'e1',
          date: '2026-01-01',
          session: 'matin',
          statut: 'cantine',
          note: 'RAS',
          saisiPar: 'atsem1',
        },
      ]),
    );
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.presences()['el1']).toBe('cantine');
    expect(fixture.componentInstance.notes()['el1']).toBe('RAS');
  });

  it('conserve le retard parmi les présents et le retire en cas de changement de statut', async () => {
    presencesApi.getByDate.mockReturnValue(
      of([{ eleveId: 'el1', statut: 'present', enRetard: true }]),
    );
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.retards()['el1']).toBe(true);
    expect(component.draftStats().present).toBe(1);
    await component.submitPresences();
    expect(presencesApi.saveBulk.mock.calls[0][0].presences).toEqual([
      { eleveId: 'el1', statut: 'present', enRetard: true },
    ]);
    component.setStatut('el1', 'absent');
    expect(component.retards()['el1']).toBeFalsy();
    component.setStatut('el1', 'present');
    component.setRetard('el1', true);
    presencesApi.getByDate.mockReturnValue(of([]));
    component.onDateChange('2026-02-02');
    expect(component.retards()['el1']).toBeFalsy();
  });

  it('recharge les statuts quand la date change', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    presencesApi.getByDate.mockClear();

    fixture.componentInstance.onDateChange('2026-02-02');

    expect(presencesApi.getByDate).toHaveBeenCalledWith('e1', '2026-02-02', 'matin');
  });

  it('recharge les statuts quand la session change', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    presencesApi.getByDate.mockClear();

    fixture.componentInstance.setSession('apres_midi');

    expect(presencesApi.getByDate).toHaveBeenCalledWith(
      'e1',
      fixture.componentInstance.selectedDate(),
      'apres_midi',
    );
  });

  it('ignore une réponse getByDate obsolète arrivée en retard (changement rapide de session)', () => {
    // ngOnInit déclenche déjà deux appels getByDate('matin') (loadEleves→
    // loadPresencesDuJour, et loadHistory) : on les laisse résoudre à vide et
    // on ne cible que le rechargement délibéré déclenché par setSession().
    const apresMidi$ = new Subject<unknown[]>();
    const matinRecharge$ = new Subject<unknown[]>();
    let matinCalls = 0;
    presencesApi.getByDate.mockImplementation(
      (_ecoleId: string, _date: string, session?: string) => {
        if (session === 'apres_midi') return apresMidi$;
        matinCalls += 1;
        return matinCalls <= 2 ? of([]) : matinRecharge$;
      },
    );

    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.setSession('apres_midi');
    component.setSession('matin');

    // La requête la plus récente (retour à matin) répond d'abord.
    matinRecharge$.next([
      {
        _id: 'p-matin',
        eleveId: 'el1',
        ecoleId: 'e1',
        date: component.selectedDate(),
        session: 'matin',
        statut: 'absent',
        saisiPar: 'x',
      },
    ]);
    matinRecharge$.complete();

    // La requête obsolète (après-midi) répond ensuite : elle doit être ignorée.
    apresMidi$.next([
      {
        _id: 'p-apresmidi',
        eleveId: 'el1',
        ecoleId: 'e1',
        date: component.selectedDate(),
        session: 'apres_midi',
        statut: 'cantine',
        saisiPar: 'x',
      },
    ]);
    apresMidi$.complete();

    expect(component.presences()['el1']).toBe('absent');
  });

  it('signale une erreur si le chargement des statuts déjà enregistrés échoue', () => {
    presencesApi.getByDate.mockImplementation((_ecoleId: string, date: string) =>
      date === '2026-03-03' ? throwError(() => new Error('500')) : of([]),
    );

    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.onDateChange('2026-03-03');

    expect(component.error()).toBe(component.ts.t('presences.erreurChargementStatuts'));
    expect(component.loading()).toBe(false);
  });

  it('affiche le nombre de présents sur total dans le bouton dépliant de classe', () => {
    elevesApi.getEleves.mockReturnValue(
      of([
        { ...ELEVES[0], _id: 'el1', prenom: 'Awa', sectionId: 's1' },
        { ...ELEVES[0], _id: 'el2', prenom: 'Moussa', genre: 'Garçon', sectionId: 's1' },
        { ...ELEVES[0], _id: 'el3', prenom: 'Sira', sectionId: 's1' },
      ]),
    );
    presencesApi.getByDate.mockReturnValue(
      of([
        {
          _id: 'p2',
          eleveId: 'el2',
          ecoleId: 'e1',
          date: '2026-01-01',
          session: 'matin',
          statut: 'absent',
          saisiPar: 'u1',
        },
        {
          _id: 'p3',
          eleveId: 'el3',
          ecoleId: 'e1',
          date: '2026-01-01',
          session: 'matin',
          statut: 'cantine',
          saisiPar: 'u1',
        },
      ]),
    );

    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();

    const badges = fixture.componentInstance
      .presenceAccordionGroups()[0]
      .badges?.map((b) => b.label);
    expect(badges).toContain('2/3 présents');
  });

  it('enregistre une classe entière comme absente', async () => {
    elevesApi.getEleves.mockReturnValue(
      of([
        { ...ELEVES[0], _id: 'el1', prenom: 'Awa', sectionId: 's1' },
        { ...ELEVES[0], _id: 'el2', prenom: 'Moussa', genre: 'Garçon', sectionId: 's1' },
        { ...ELEVES[0], _id: 'el3', prenom: 'Sira', sectionId: 's1' },
      ]),
    );
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.setNote('el2', 'Retard signalé');
    const group = component.presenceAccordionGroups()[0].data;

    await component.saveSectionStatut(group, 'absent');

    expect(confirmSvc.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Classe absente' }),
    );
    expect(presencesApi.saveBulk).toHaveBeenCalledWith({
      ecoleId: 'e1',
      date: component.selectedDate(),
      session: 'matin',
      presences: [
        { eleveId: 'el1', statut: 'absent' },
        { eleveId: 'el2', statut: 'absent', note: 'Retard signalé' },
        { eleveId: 'el3', statut: 'absent' },
      ],
    });
    expect(component.presences()['el1']).toBe('absent');
    expect(component.presences()['el2']).toBe('absent');
    expect(component.presences()['el3']).toBe('absent');
    expect(nativeUi.success).toHaveBeenCalled();
  });

  it('permet à la direction de valider un justificatif et de recharger la présence', async () => {
    (authService.hasRole as jest.Mock).mockImplementation((role: string) => role === 'DIRECTEUR');
    const demande = {
      _id: 'j1',
      ecoleId: 'e1',
      eleveId: 'el1',
      parentId: 'parent-1',
      date: '2026-05-22T00:00:00.000Z',
      session: 'matin',
      statut: 'en_attente',
      note: 'Certificat médical',
      decisionNote: null,
      decidedAt: null,
      decidedBy: null,
      piece: null,
      elevePrenom: 'Awa',
      eleveNom: 'Diallo',
      parentEmail: 'parent@test.ml',
      parentPrenom: 'Mariam',
      parentNom: 'Diallo',
      decideurEmail: null,
      createdAt: '2026-05-21T10:00:00.000Z',
    } as const;
    presencesApi.getJustifications.mockReturnValue(of([demande]));
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectedDate.set('2026-05-22');
    presencesApi.getByDate.mockClear();

    await component.accepterJustification(demande);

    expect(presencesApi.accepterJustification).toHaveBeenCalledWith('j1');
    expect(presencesApi.getJustifications).toHaveBeenCalledWith('en_attente');
    expect(presencesApi.getByDate).toHaveBeenCalledWith('e1', '2026-05-22', 'matin');
  });

  it("recharge la session de la demande validée même si l'écran était sur une autre session", async () => {
    (authService.hasRole as jest.Mock).mockImplementation((role: string) => role === 'DIRECTEUR');
    const demande = {
      _id: 'j2',
      ecoleId: 'e1',
      eleveId: 'el1',
      parentId: 'parent-1',
      date: '2026-05-22T00:00:00.000Z',
      session: 'apres_midi',
      statut: 'en_attente',
      note: 'Rendez-vous médical',
      decisionNote: null,
      decidedAt: null,
      decidedBy: null,
      piece: null,
      elevePrenom: 'Awa',
      eleveNom: 'Diallo',
      parentEmail: 'parent@test.ml',
      parentPrenom: 'Mariam',
      parentNom: 'Diallo',
      decideurEmail: null,
      createdAt: '2026-05-21T10:00:00.000Z',
    } as const;
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectedDate.set('2026-05-22');
    component.selectedSession.set('matin');
    component.historySession.set('matin');
    presencesApi.getByDate.mockClear();

    await component.accepterJustification(demande);

    expect(component.selectedSession()).toBe('apres_midi');
    expect(component.historySession()).toBe('apres_midi');
    expect(presencesApi.getByDate).toHaveBeenCalledWith('e1', '2026-05-22', 'apres_midi');
  });

  it("préserve la saisie de l'utilisateur faite pendant le rechargement de la date/session", () => {
    const pending$ = new Subject<unknown[]>();
    presencesApi.getByDate
      .mockReturnValueOnce(of([])) // ngOnInit → loadEleves → loadPresencesDuJour
      .mockReturnValueOnce(of([])) // ngOnInit → loadHistory
      .mockReturnValueOnce(pending$); // onDateChange, encore en cours (réseau lent)

    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.onDateChange('2026-04-04');
    // Saisie utilisateur pendant que la requête ci-dessus est encore en vol.
    component.setStatut('el1', 'absent');

    // La réponse serveur arrive avec un autre statut pour ce même élève.
    pending$.next([
      {
        _id: 'p1',
        eleveId: 'el1',
        ecoleId: 'e1',
        date: '2026-04-04',
        session: 'matin',
        statut: 'justifie',
        saisiPar: 'x',
      },
    ]);
    pending$.complete();

    // La saisie de l'utilisateur n'est pas écrasée par la réponse serveur.
    expect(component.presences()['el1']).toBe('absent');
  });

  it("masque le statut cantine dans l'historique pour un ENSEIGNANT", () => {
    (authService.hasRole as jest.Mock).mockImplementation((role: string) => role === 'ENSEIGNANT');
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.displayStatutLabel('cantine')).toBe(component.statutLabel('present'));
    expect(component.displayStatutClass('cantine')).toBe('present');
  });

  it("conserve le statut cantine dans l'historique pour un ATSEM/DIRECTEUR/ADMIN", () => {
    (authService.hasRole as jest.Mock).mockReturnValue(false);
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.displayStatutLabel('cantine')).toBe(component.statutLabel('cantine'));
    expect(component.displayStatutClass('cantine')).toBe('cantine');
  });

  it('fait tourner les statuts dans le bon ordre', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.nextStatut('present')).toBe('absent');
    expect(component.nextStatut('cantine')).toBe('present');
    expect(component.nextStatut('present', -1)).toBe('cantine');
  });

  it('masque le statut cantine pour un ENSEIGNANT', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role: string) => role === 'ENSEIGNANT');
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.canSeeCantine()).toBe(false);
    expect(component.statutOptions()).toEqual(['present', 'absent', 'justifie']);
    expect(component.nextStatut('justifie')).toBe('present');
    expect(component.nextStatut('present', -1)).toBe('justifie');
  });

  it('conserve le statut cantine pour un ATSEM/DIRECTEUR/ADMIN', () => {
    (authService.hasRole as jest.Mock).mockReturnValue(false);
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.canSeeCantine()).toBe(true);
    expect(component.statutOptions()).toEqual(['present', 'absent', 'justifie', 'cantine']);
  });

  it('un ENSEIGNANT ne voit jamais "cantine" sur la carte élève, même si le statut réel l\'est', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role: string) => role === 'ENSEIGNANT');
    presencesApi.getByDate.mockReturnValue(
      of([
        {
          _id: 'p1',
          eleveId: 'el1',
          ecoleId: 'e1',
          date: '2026-01-01',
          session: 'matin',
          statut: 'cantine',
          saisiPar: 'atsem1',
        },
      ]),
    );
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    // La donnée brute reste 'cantine' (pour ne pas la perdre à l'enregistrement)...
    expect(component.presences()['el1']).toBe('cantine');
    // ...mais tout ce qui est affiché/utilisé pour l'interaction la traite comme 'present'.
    expect(component.displayStatutLabel(component.presences()['el1'])).toBe(
      component.statutLabel('present'),
    );
    expect(component.displayStatutClass(component.presences()['el1'])).toBe('present');

    component.onCardPointerDown(
      {
        pointerType: 'touch',
        clientX: 100,
        clientY: 100,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    component.handleCardTap('el1', { target: document.createElement('div') } as MouseEvent);
    expect(component.presences()['el1']).toBe('absent');
  });

  it('active le tap rapide uniquement après un contact tactile', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.handleCardTap('el1', { target: document.createElement('div') } as MouseEvent);
    expect(component.presences()['el1']).toBe('present');

    component.onCardPointerDown(
      {
        pointerType: 'touch',
        clientX: 100,
        clientY: 100,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    component.handleCardTap('el1', { target: document.createElement('div') } as MouseEvent);

    expect(component.presences()['el1']).toBe('absent');
    expect(nativeUi.impact).toHaveBeenCalledWith('light');
  });

  it('utilise le swipe horizontal pour avancer ou reculer le statut', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.onCardPointerDown(
      {
        pointerType: 'touch',
        clientX: 120,
        clientY: 100,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    component.onCardPointerUp(
      {
        pointerType: 'touch',
        clientX: 40,
        clientY: 102,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    expect(component.presences()['el1']).toBe('absent');

    component.onCardPointerDown(
      {
        pointerType: 'touch',
        clientX: 40,
        clientY: 100,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    component.onCardPointerUp(
      {
        pointerType: 'touch',
        clientX: 120,
        clientY: 102,
        target: document.createElement('div'),
      } as PointerEvent,
      'el1',
    );
    expect(component.presences()['el1']).toBe('present');
  });

  it('fait tourner les sessions dans le bon ordre', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    const component = fixture.componentInstance;

    expect(component.nextSession('matin')).toBe('apres_midi');
    expect(component.nextSession('apres_midi')).toBe('matin');
    expect(component.nextSession('matin', -1)).toBe('apres_midi');
  });

  it('bascule matin et après-midi via un swipe global de page', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.onSessionPointerDown({
      pointerType: 'touch',
      clientX: 180,
      clientY: 140,
      target: document.createElement('div'),
    } as PointerEvent);
    component.onSessionPointerUp({
      pointerType: 'touch',
      clientX: 80,
      clientY: 144,
      target: document.createElement('div'),
    } as PointerEvent);
    expect(component.selectedSession()).toBe('apres_midi');

    component.onSessionPointerDown({
      pointerType: 'touch',
      clientX: 80,
      clientY: 140,
      target: document.createElement('div'),
    } as PointerEvent);
    component.onSessionPointerUp({
      pointerType: 'touch',
      clientX: 180,
      clientY: 144,
      target: document.createElement('div'),
    } as PointerEvent);
    expect(component.selectedSession()).toBe('matin');
    expect(nativeUi.impact).toHaveBeenCalledWith('medium');
  });

  it('prévisualise la direction du swipe de session puis la réinitialise', () => {
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.onSessionPointerDown({
      pointerType: 'touch',
      clientX: 200,
      clientY: 120,
      target: document.createElement('div'),
    } as PointerEvent);
    component.onSessionPointerMove({
      pointerType: 'touch',
      clientX: 150,
      clientY: 122,
      target: document.createElement('div'),
    } as PointerEvent);
    expect(component.sessionSwipePreview()).toBe(1);

    component.onSessionPointerCancel();
    expect(component.sessionSwipePreview()).toBe(0);
  });
  it('distingue la mise en file de la confirmation serveur', async () => {
    presencesApi.saveBulk.mockReturnValueOnce(of({ queued: true }));
    const fixture = TestBed.createComponent(PresencesComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    await comp.submitPresences();
    expect(comp.enAttente()).toBe(true);
    expect(comp.success()).toBeNull();
    expect(comp.loading()).toBe(false);
  });
});
