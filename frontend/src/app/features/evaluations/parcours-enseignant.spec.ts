import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { EvaluationsApiService, Evaluation } from '../../core/services/evaluations-api.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ReferentielCiApiService } from '../../core/services/referentiel-ci-api.service';
import { EmploiDuTempsApiService, Creneau } from '../../core/services/emploi-du-temps-api.service';
import { UtilisateursApiService } from '../../core/services/utilisateurs-api.service';
import { EmploiDuTempsComponent } from '../emploi-du-temps/emploi-du-temps.component';
import { EvaluationsComponent } from './evaluations.component';

describe('Outils enseignant', () => {
  const api = {
    create: jest.fn(),
    update: jest.fn(() => of({})),
    remove: jest.fn(),
    findByEleve: jest.fn(() => of([])),
  };
  const getBySection = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [EvaluationsComponent, EmploiDuTempsComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            hasRole: (r: string) => r === 'ENSEIGNANT',
            currentUser: () => ({ userId: 't', ecoleId: 'a' }),
          },
        },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
        { provide: EvaluationsApiService, useValue: api },
        { provide: EmploiDuTempsApiService, useValue: { getBySection } },
        { provide: AnneeScolaireActiveService, useValue: { fallback: () => '2026-2027' } },
        ...[
          SectionsApiService,
          ConfirmService,
          ElevesApiService,
          ReferentielCiApiService,
          UtilisateursApiService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
  });
  const ev = {
    _id: 'note-1',
    eleveId: 'e',
    sectionId: 's',
    matiere: 'Calcul',
    note: 12,
    bareme: 20,
    type: 'devoir',
    trimestre: 'T1',
    anneeScol: '2026-2027',
    coefficient: 1,
    commentaire: null,
  } as Evaluation;
  it('corrige la note en place et interdit la suppression au professeur', async () => {
    const comp = TestBed.createComponent(EvaluationsComponent).componentInstance;
    comp.selectedEleve.set('e');
    comp.selectedSection.set('s');
    comp.statutDisponible.set(true);
    comp.editEvaluation(ev);
    comp.form.update((f) => ({ ...f, note: 18 }));
    comp.saveEvaluation();
    expect(api.update).toHaveBeenCalledWith('note-1', expect.objectContaining({ note: 18 }));
    expect(api.create).not.toHaveBeenCalled();
    await comp.deleteEvaluation(ev);
    expect(api.remove).not.toHaveBeenCalled();
  });
  it('ne modifie pas une période fermée', () => {
    const comp = TestBed.createComponent(EvaluationsComponent).componentInstance;
    comp.selectedEleve.set('e');
    comp.statutDisponible.set(true);
    comp.periodeCloturee.set(true);
    comp.editEvaluation(ev);
    expect(comp.showForm()).toBe(false);
  });
  it('ignore le planning précédent si sa réponse est tardive', () => {
    const comp = TestBed.createComponent(EmploiDuTempsComponent).componentInstance;
    const a = new Subject<Creneau[]>(),
      b = new Subject<Creneau[]>();
    getBySection.mockReturnValueOnce(a).mockReturnValueOnce(b);
    comp.loadCreneaux('a');
    comp.loadCreneaux('b');
    b.next([{ _id: 'b' } as Creneau]);
    b.complete();
    a.next([{ _id: 'a' } as Creneau]);
    expect(comp.creneaux()[0]._id).toBe('b');
    expect(comp.loading()).toBe(false);
  });
});
