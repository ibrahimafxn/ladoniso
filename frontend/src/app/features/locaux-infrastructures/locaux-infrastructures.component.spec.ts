import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { LocauxInfrastructuresComponent } from './locaux-infrastructures.component';
import { FacilitiesApiService } from '../../core/services/facilities-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { translationStub } from '../../../testing/translation-stub';
import { exportCsv } from '../../shared/utils/export-csv';

jest.mock('../../shared/utils/export-csv', () => ({ exportCsv: jest.fn() }));

describe('Locaux des classes', () => {
  function setup(local = 'r1') {
    const room = {
      _id: 'r1',
      nom: 'Salle 9e A',
      type: 'salle_classe',
      aCompleter: true,
      capacite: 32,
      equipements: [],
      equipementsDetails: [],
      etat: 'bon',
      sousType: 'dur',
      niveauUrgence: 'normal',
      usage: 'pedagogique',
      actif: true,
    };
    const other = {
      ...room,
      _id: 'r2',
      nom: 'Salle B',
      aCompleter: false,
      niveauUrgence: 'urgent',
    };
    const api = { list: jest.fn(() => of([room, other])), update: jest.fn(() => of({})) };
    TestBed.configureTestingModule({
      imports: [LocauxInfrastructuresComponent],
      providers: [
        provideRouter([]),
        { provide: FacilitiesApiService, useValue: api },
        { provide: SectionsApiService, useValue: {} },
        { provide: TranslationService, useValue: translationStub() },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
      ],
    });
    TestBed.inject(ActivatedRoute).snapshot.queryParams = { local };
    const fixture = TestBed.createComponent(LocauxInfrastructuresComponent);
    fixture.detectChanges();
    return { c: fixture.componentInstance, api, room };
  }

  it('ouvre la fiche et exige les informations manquantes avant validation', async () => {
    const { c, api, room } = setup();
    expect(c.editingId()).toBe('r1');
    expect(c.completing()).toBe(true);
    await c.saveFacility();
    expect(api.update).not.toHaveBeenCalled();
    c.draft.update((d) => ({
      ...d,
      site: 'Bloc A',
      superficie: '42',
      etat: 'acceptable',
      sousType: 'dur',
    }));
    room.aCompleter = false;
    await c.saveFacility();
    expect(api.update).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({
        site: 'Bloc A',
        superficie: 42,
        capacite: 32,
        equipementsDetails: [],
      }),
    );
    expect(c.pending()).toBe(0);
  });

  it('ignore un identifiant absent et limite les compteurs et le CSV aux fiches en attente', () => {
    const { c } = setup('absent');
    expect(c.editingId()).toBeFalsy();
    c.incompleteOnly.set(true);
    expect(c.stats()).toMatchObject({ total: 1, capacite: 32, urgents: 0 });
    c.exportInventory();
    expect(exportCsv).toHaveBeenCalledWith('inventaire-locaux.csv', [
      expect.objectContaining({ Local: 'Salle 9e A', Etat: '' }),
    ]);
  });
});
