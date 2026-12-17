import { TestBed } from '@angular/core/testing';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { CantineRepasApiService } from '../../core/services/cantine-repas-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import { CantineRepasComponent } from './cantine-repas.component';

describe('Saisie des repas', () => {
  function render() {
    const api = {
      status: jest.fn().mockReturnValue(of({ closed: false })),
      getBySection: jest.fn().mockReturnValue(
        of([
          { eleveId: 'a', revision: 0, prenom: 'Éva', nom: 'K', etat: null, notes: null },
          { eleveId: 'b', prenom: 'Ali', nom: 'S', etat: 'absent', notes: 'Note' },
        ]),
      ),
      saisir: jest.fn().mockReturnValue(of({})),
      getHistorique: jest.fn().mockReturnValue(
        of(
          Array.from({ length: 11 }, (_, i) => ({
            _id: String(i),
            date: '2026-12-15',
            etat: 'mange',
          })),
        ),
      ),
    };
    TestBed.configureTestingModule({
      imports: [CantineRepasComponent],
      providers: [
        { provide: TranslationService, useValue: translationStub() },
        {
          provide: AuthService,
          useValue: { hasRole: () => false, currentUser: () => ({ ecoleId: 'test', roles: [] }) },
        },
        { provide: UserJourneyService, useValue: { homeRouteFor: () => '/cantine-repas' } },
        {
          provide: SectionsApiService,
          useValue: {
            getByEcole: () => of([{ _id: 's1', nom: 'Petits', niveau: 'TPS', active: true }]),
          },
        },
        { provide: CantineRepasApiService, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(CantineRepasComponent);
    fixture.detectChanges();
    return { fixture, c: fixture.componentInstance, api };
  }

  it('filtre les saisies restantes et conserve la liste après enregistrement', () => {
    const { c, api, fixture } = render();
    c.search.set('eva');
    c.toggleFilter('pending');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.cr-row')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.cr-mark-all-btn')).toBeNull();
    c.setNote('a', 'test');
    c.saisir('a', 'partiel');
    expect(api.saisir).toHaveBeenCalledWith('a', c.today(), 'partiel', 'test', 0);
    expect(c.filteredEntries()).toHaveLength(0);
    expect(c.nbSaisis()).toBe(2);
    expect(api.getBySection).toHaveBeenCalledTimes(1);
    c.saisir('b', 'mange');
    expect(c.noteFor('b')).toBe('Note');
  });

  it('pagine sans réduire les données de l’export', () => {
    const { c, fixture } = render();
    c.setActiveTab('historique');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(10);
    c.historyPage.set(2);
    expect(c.visibleRecords()).toHaveLength(1);
    expect(c.hRecords()).toHaveLength(11);
    c.loadHistorique();
    expect(c.historyPage()).toBe(1);
  });
});
