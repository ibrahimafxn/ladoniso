import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CalendrierScolaireComponent } from './calendrier-scolaire.component';
import { CalendrierScolaireApiService } from '../../core/services/calendrier-scolaire-api.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

describe('CalendrierScolaireComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CalendrierScolaireComponent],
      providers: [
        {
          provide: CalendrierScolaireApiService,
          useValue: {
            getByEcole: jest.fn().mockReturnValue(of([])),
            create: jest.fn().mockReturnValue(of({})),
            update: jest.fn().mockReturnValue(of({})),
            remove: jest.fn().mockReturnValue(of({})),
          },
        },
        {
          provide: SchoolsApiService,
          useValue: {
            getMonEcoleProfil: jest.fn().mockReturnValue(of({ anneesScolaires: [] })),
          },
        },
        {
          provide: AuthService,
          useValue: {
            currentUser: jest
              .fn()
              .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['DIRECTEUR'] }),
            hasRole: jest.fn().mockReturnValue(true),
          },
        },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        {
          provide: AnneeScolaireActiveService,
          useValue: { resolveFromProfil: jest.fn().mockReturnValue('2026-2027') },
        },
      ],
    }).compileComponents();
  });

  it('affiche dans le DOM le type réel de la période éditée, pas le premier de la liste', () => {
    // Même piège que sur le formulaire Agenda : un `<select [value]>` combiné
    // à des `<option>` générées par `@for` s'évalue avant que les options
    // n'existent dans le DOM au premier rendu, et retombe silencieusement sur
    // la 1ère option (`VACANCES`) quel que soit le type réel de la période.
    const fixture = TestBed.createComponent(CalendrierScolaireComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    component.startEdit({
      _id: 'p1',
      ecoleId: 'e1',
      anneeScolaireCode: '2026-2027',
      libelle: 'Vacances de Pâques',
      type: 'JOUR_FERIE',
      dateDebut: '2026-07-25T00:00:00.000Z',
      dateFin: '2026-07-31T00:00:00.000Z',
      recurrenceAnnuelle: false,
      excluPresences: true,
      visibleAgenda: true,
      origine: 'SAISIE_DIRECTION',
      evenementId: null,
      creePar: 'u1',
    });
    fixture.detectChanges();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('.periode-form select');
    expect(select.value).toBe('JOUR_FERIE');
  });
});
