import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NEVER, of, Subject } from 'rxjs';
import { ParentDashboardComponent } from './parent-dashboard.component';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AgendaApiService } from '../../core/services/agenda-api.service';
import { MessagesApiService } from '../../core/services/messages-api.service';
import { ParentApiService, ParentSummary } from '../../core/services/parent-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { NotificationsApiService } from '../../core/services/notifications-api.service';
import { AnimationsApiService } from '../../core/services/animations-api.service';
import { TranslationService } from '../../core/services/translation.service';

const USER = {
  userId: 'parent-1',
  ecoleId: 'ecole-1',
  email: 'parent@test.ci',
  prenom: 'Awa',
  nom: 'Parent',
  roles: ['PARENT'],
  mfaVerified: true,
  mfaSetupRequired: false,
};

const ENFANTS: Eleve[] = [
  {
    _id: 'child-a',
    ecoleId: 'ecole-1',
    prenom: 'Aminata',
    nom: 'Kone',
    dateNaissance: '2020-01-01',
    genre: 'Fille',
    sectionId: 'section-ms',
    actif: true,
    inscritCantine: false,
    nationalite: 'CI',
  },
  {
    _id: 'child-b',
    ecoleId: 'ecole-1',
    prenom: 'Yao',
    nom: 'Kouame',
    dateNaissance: '2018-02-01',
    genre: 'Garçon',
    sectionId: 'section-2nde',
    actif: true,
    inscritCantine: true,
    nationalite: 'CI',
  },
];

const SECTIONS: Section[] = [
  {
    _id: 'section-ms',
    ecoleId: 'ecole-1',
    nom: 'MS A',
    niveau: 'MS',
    capacite: 25,
    anneeScol: '2025-2026',
    active: true,
  },
  {
    _id: 'section-2nde',
    ecoleId: 'ecole-1',
    nom: '2nde A',
    niveau: '2nde',
    capacite: 40,
    anneeScol: '2025-2026',
    active: true,
  },
];

function makeSummary(child: Eleve, patch: Partial<ParentSummary> = {}): ParentSummary {
  return {
    eleve: child,
    child,
    responsables: [],
    acquis: [],
    presences: [],
    presenceStats: {
      present: 0,
      absent: 0,
      justifie: 0,
      cantine: 0,
      total: 0,
      tauxPresent: 0,
    },
    acquisSummary: {
      total: 0,
      acquis: 0,
      enCours: 0,
      nonEvalue: 0,
    },
    todayPresence: {
      status: 'unknown',
      records: [],
      updatedAt: null,
    },
    latestPhotos: [],
    latestMessages: [],
    nextEvent: null,
    todayActivities: [],
    cantineHistory: [],
    alerts: [],
    unreadMessages: 0,
    notificationCount: 0,
    generatedAt: '2026-05-22T08:00:00.000Z',
    ...patch,
  };
}

describe('ParentDashboardComponent', () => {
  let fixture: ComponentFixture<ParentDashboardComponent>;
  let elevesApi: { getEleves: jest.Mock };
  let parentApi: { getSummary: jest.Mock; getBilanSemaine: jest.Mock };
  let presencesApi: {
    getMesJustifications: jest.Mock;
    declarerAbsenceJustifiee: jest.Mock;
  };

  beforeEach(async () => {
    localStorage.clear();

    elevesApi = {
      getEleves: jest.fn().mockReturnValue(of(ENFANTS)),
    };
    parentApi = {
      getSummary: jest.fn((childId: string) =>
        of(
          makeSummary(ENFANTS.find((e) => e._id === childId) ?? ENFANTS[0], {
            notificationCount: childId === 'child-b' ? 7 : 2,
          }),
        ),
      ),
      getBilanSemaine: jest.fn().mockReturnValue(
        of({
          eleve: { prenom: 'Aminata', nom: 'Kone' },
          semaine: {
            debut: '2026-05-18',
            fin: '2026-05-24',
          },
          presences: {
            present: 4,
            absent: 1,
            total: 5,
          },
          acquisNouveaux: [],
          photosCount: 0,
          nextEvent: null,
        }),
      ),
    };
    presencesApi = {
      getMesJustifications: jest.fn().mockReturnValue(of([])),
      declarerAbsenceJustifiee: jest.fn().mockReturnValue(
        of({
          _id: 'j1',
          ecoleId: 'ecole-1',
          eleveId: 'child-a',
          parentId: 'parent-1',
          date: '2026-05-22',
          session: 'matin',
          statut: 'en_attente',
          note: 'Certificat médical',
          decisionNote: null,
          decidedAt: null,
          decidedBy: null,
          piece: null,
          elevePrenom: 'Aminata',
          eleveNom: 'Kone',
          parentEmail: 'parent@test.ci',
          parentPrenom: 'Awa',
          parentNom: 'Parent',
          decideurEmail: null,
          createdAt: '2026-05-22T08:00:00.000Z',
        }),
      ),
    };
    await TestBed.configureTestingModule({
      imports: [ParentDashboardComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: jest.fn().mockReturnValue(USER),
            hasRole: jest.fn((role: string) => role === 'PARENT'),
          },
        },
        { provide: ElevesApiService, useValue: elevesApi },
        {
          provide: SectionsApiService,
          useValue: { getByEcole: jest.fn().mockReturnValue(of(SECTIONS)) },
        },
        { provide: AgendaApiService, useValue: { getByEcole: jest.fn().mockReturnValue(of([])) } },
        {
          provide: MessagesApiService,
          useValue: { countUnread: jest.fn().mockReturnValue(of({ nonLus: 0 })) },
        },
        { provide: ParentApiService, useValue: parentApi },
        { provide: PresencesApiService, useValue: presencesApi },
        {
          provide: NotificationsApiService,
          useValue: { unreadCount: signal(0), refresh: jest.fn() },
        },
        {
          provide: AnimationsApiService,
          useValue: { getByEcole: jest.fn().mockReturnValue(of([])) },
        },
        {
          provide: TranslationService,
          useValue: { lang: jest.fn().mockReturnValue('fr'), t: (key: string) => key },
        },
      ],
    }).compileComponents();

    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('affiche le skeleton pendant le chargement initial', () => {
    const enfants$ = new Subject<Eleve[]>();
    elevesApi.getEleves.mockReturnValue(enfants$.asObservable());

    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.p-skeleton').length).toBeGreaterThan(0);
  });

  it('restaure l’enfant sélectionné et charge son résumé', () => {
    localStorage.setItem('parent-selected-child:ecole-1:parent-1', 'child-b');

    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.selectedChildId()).toBe('child-b');
    expect(component.selectedChildSummary()?.child._id).toBe('child-b');
    expect(component.childBadges()['child-b']).toBe(7);
    expect(parentApi.getSummary).toHaveBeenCalledWith(
      'child-b',
      new Date().getFullYear(),
      new Date().getMonth() + 1,
    );
  });

  it('utilise le cache TTL avant de rafraîchir le résumé en arrière-plan', () => {
    const cached = makeSummary(ENFANTS[0], { notificationCount: 5 });
    localStorage.setItem(
      'parent-summary:ecole-1:parent-1:child-a',
      JSON.stringify({ summary: cached, timestamp: Date.now() }),
    );
    parentApi.getSummary.mockReturnValue(NEVER);

    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.selectedChildId()).toBe('child-a');
    expect(component.selectedChildSummary()).toEqual(cached);
    expect(component.childBadges()['child-a']).toBe(5);
    expect(parentApi.getSummary).toHaveBeenCalled();
  });

  it('mémorise le nouvel enfant quand le parent change de carte', () => {
    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.absenceNote.set('Ancien motif');
    component.absencePieceName.set('certificat.pdf');
    component.absenceError.set('Erreur');
    component.absenceSuccess.set('Succès');

    component.selectChild('child-b');

    expect(component.selectedChildId()).toBe('child-b');
    expect(localStorage.getItem('parent-selected-child:ecole-1:parent-1')).toBe('child-b');
    expect(component.absenceNote()).toBe('');
    expect(component.absencePieceName()).toBeNull();
    expect(component.absenceError()).toBeNull();
    expect(component.absenceSuccess()).toBeNull();
    expect(component.absenceDemandes()).toEqual([]);
  });

  it("ignore les justificatifs reçus pour l'ancien enfant après un changement", () => {
    const streams: Record<string, Subject<unknown[]>> = {};
    presencesApi.getMesJustifications.mockImplementation((childId: string) => {
      streams[childId] = new Subject<unknown[]>();
      return streams[childId].asObservable();
    });

    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.selectChild('child-b');
    streams['child-a'].next([
      {
        _id: 'old',
        eleveId: 'child-a',
        statut: 'en_attente',
      },
    ]);
    expect(component.absenceDemandes()).toEqual([]);

    streams['child-b'].next([
      {
        _id: 'new',
        eleveId: 'child-b',
        statut: 'en_attente',
      },
    ]);
    expect(component.absenceDemandes()).toEqual([
      expect.objectContaining({ _id: 'new', eleveId: 'child-b' }),
    ]);
  });

  it("envoie une demande de justification d'absence pour l'enfant sélectionné", () => {
    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.absenceDate.set('2026-05-22');
    component.absenceSession.set('apres_midi');
    component.absenceNote.set('Certificat médical');

    component.submitAbsenceJustification();

    expect(presencesApi.declarerAbsenceJustifiee).toHaveBeenCalled();
    const formData = presencesApi.declarerAbsenceJustifiee.mock.calls[0][0] as FormData;
    expect(formData.get('eleveId')).toBe('child-a');
    expect(formData.get('date')).toBe('2026-05-22');
    expect(formData.get('session')).toBe('apres_midi');
    expect(formData.get('note')).toBe('Certificat médical');
    expect(component.absenceSuccess()).toBe('parentDashboard.absenceJustifEnvoyee');
  });

  it("n'affiche pas une réponse tardive de justification sur le nouvel enfant", () => {
    const submit$ = new Subject<unknown>();
    presencesApi.declarerAbsenceJustifiee.mockReturnValue(submit$.asObservable());

    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.absenceNote.set('Certificat médical');

    component.submitAbsenceJustification();
    component.selectChild('child-b');
    submit$.next({ _id: 'j1', statut: 'en_attente' });
    submit$.complete();

    expect(component.selectedChildId()).toBe('child-b');
    expect(component.absenceSuccess()).toBeNull();
  });

  it('compte cantine comme présence effective et justifié comme absence dans les KPI parent', () => {
    fixture = TestBed.createComponent(ParentDashboardComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectedChildSummary.set(
      makeSummary(ENFANTS[0], {
        presences: [
          {
            _id: 'p1',
            ecoleId: 'ecole-1',
            eleveId: 'child-a',
            date: '2026-05-01',
            session: 'matin',
            statut: 'present',
            saisiPar: 'u1',
          },
          {
            _id: 'p2',
            ecoleId: 'ecole-1',
            eleveId: 'child-a',
            date: '2026-05-02',
            session: 'matin',
            statut: 'cantine',
            saisiPar: 'u1',
          },
          {
            _id: 'p3',
            ecoleId: 'ecole-1',
            eleveId: 'child-a',
            date: '2026-05-03',
            session: 'matin',
            statut: 'absent',
            saisiPar: 'u1',
          },
          {
            _id: 'p4',
            ecoleId: 'ecole-1',
            eleveId: 'child-a',
            date: '2026-05-04',
            session: 'matin',
            statut: 'justifie',
            saisiPar: 'u1',
          },
        ],
      }),
    );

    expect(component.presentsCountFor('child-a')).toBe(2);
    expect(component.absentsCountFor('child-a')).toBe(2);
    expect(component.tauxPresenceFor('child-a')).toBe(50);
  });
});
