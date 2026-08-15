import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { of } from 'rxjs';
import { MonActiviteComponent } from './mon-activite.component';
import { AuthService } from '../../core/auth/auth.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import {
  ExtraScolaireApiService,
  PresenceActiviteExtraScolaire,
} from '../../core/services/extra-scolaire-api.service';

function record(
  eleveId: string,
  statut: PresenceActiviteExtraScolaire['statut'],
  date: string,
  nom = 'Test Eleve',
): PresenceActiviteExtraScolaire {
  return {
    _id: `${eleveId}-${date}`,
    activiteId: 'activite-1',
    eleveId: { _id: eleveId, prenom: nom.split(' ')[0], nom: nom.split(' ')[1] ?? '' } as never,
    date,
    statut,
    note: null,
    saisiPar: 'responsable-1',
  };
}

describe('MonActiviteComponent — statistiques', () => {
  let component: MonActiviteComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MonActiviteComponent],
      providers: [
        {
          provide: ExtraScolaireApiService,
          useValue: { getMonActivite: () => of(null), getPresences: () => of([]) },
        },
        { provide: AuthService, useValue: { currentUser: () => null } },
        { provide: UserJourneyService, useValue: { homeRouteFor: () => '/mon-activite' } },
        { provide: Location, useValue: { back: () => {} } },
      ],
    }).compileComponents();

    component = TestBed.createComponent(MonActiviteComponent).componentInstance;
  });

  it('statsGlobales calcule le taux de présence et compte les séances distinctes', () => {
    component.hRecords.set([
      record('e1', 'present', '2026-08-01'),
      record('e2', 'absent', '2026-08-01'),
      record('e1', 'present', '2026-08-08'),
      record('e2', 'justifie', '2026-08-08'),
    ]);

    const stats = component.statsGlobales();

    expect(stats.seances).toBe(2);
    expect(stats.total).toBe(4);
    expect(stats.present).toBe(2);
    expect(stats.absent).toBe(1);
    expect(stats.justifie).toBe(1);
    expect(stats.tauxPresence).toBe(50);
  });

  it('statsParEleve classe du moins assidu au plus assidu', () => {
    component.hRecords.set([
      record('e1', 'present', '2026-08-01', 'Aïcha Koné'),
      record('e1', 'present', '2026-08-08', 'Aïcha Koné'),
      record('e2', 'absent', '2026-08-01', 'Moussa Diarra'),
      record('e2', 'present', '2026-08-08', 'Moussa Diarra'),
    ]);

    const stats = component.statsParEleve();

    expect(stats.map((s) => s.eleveId)).toEqual(['e2', 'e1']);
    expect(stats[0].taux).toBe(50);
    expect(stats[1].taux).toBe(100);
  });

  it('tauxPresence=0 quand aucune présence signée (division évitée)', () => {
    component.hRecords.set([]);
    expect(component.statsGlobales().tauxPresence).toBe(0);
    expect(component.statsParEleve()).toEqual([]);
  });
});
