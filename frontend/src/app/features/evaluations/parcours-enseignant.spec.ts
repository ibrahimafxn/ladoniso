import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { Section, SectionsApiService } from '../../core/services/sections-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { EvaluationsApiService, Evaluation } from '../../core/services/evaluations-api.service';
import { Eleve, ElevesApiService } from '../../core/services/eleves-api.service';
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
  const suivi = jest.fn();
  beforeEach(() => {
    jest.restoreAllMocks();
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
        { provide: EmploiDuTempsApiService, useValue: { getBySection, suivi } },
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
  const classe = { _id: 's', nom: '9A', niveau: 'ML_FOND2_9A', active: true, anneeScol: '2026-2027',
    ecoleId: 'a', enseignantId: 't' } as Section;
  const eleve = { _id: 'e', sectionId: 's', actif: true, ecoleId: 'a', nom: 'Test', prenom: 'Élève' } as Eleve;

  it('propose uniquement les classes et matières affectées au professeur malien non titulaire', () => {
    const auth = TestBed.inject(AuthService);
    jest.spyOn(auth, 'currentUser').mockReturnValue({userId:'t', ecoleId:'a', ecolePays:'ML'} as any);
    Object.assign(api, {
      statutPeriode: () => of({cloturee:false}),
      programme: () => of({
        sections: [{...classe, enseignantId:'autre'}, {...classe,_id:'sans-cours'}], eleves:[eleve],
        cours:[{_id:'c', sectionId:'s', libelle:'Anglais', coefficient:2}], enseignants:[], suggestions:{},
      }),
    });
    Object.assign(TestBed.inject(AnneeScolaireActiveService), {resolve: () => of('2026-2027')});
    const comp = TestBed.createComponent(EvaluationsComponent).componentInstance;
    comp.ngOnInit();
    expect(comp.visibleSections().map(s => s._id)).toEqual(['s']);
    comp.selectEleve('e');
    comp.openForm();
    expect(comp.form()).toMatchObject({matiere:'Anglais', coefficient:2});
    expect(comp.types).toEqual(expect.arrayContaining(['devoir','composition','exercice','examen']));
    comp.onSectionChange('sans-cours');
    expect(comp.matieresDisponibles()).toEqual([]);
  });
  it('limite la création aux classes du niveau demandé et attend le choix entre deux classes', () => {
    const auth = TestBed.inject(AuthService);
    jest.spyOn(auth, 'currentUser').mockReturnValue({userId:'d', ecoleId:'a', ecolePays:'ML'} as any);
    jest.spyOn(auth, 'hasRole').mockImplementation(r => r === 'DIRECTEUR');
    TestBed.inject(ActivatedRoute).snapshot.queryParams = { niveau:'ML_FOND2_9A', ajoutMatiere:'1' };
    Object.assign(api, {
      statutPeriode: () => of({cloturee:false}),
      programme: () => of({ sections:[{...classe,_id:'autre',niveau:'ML_FOND1_3A'},classe,{...classe,_id:'b',niveau:'9e année'}],
        eleves:[], cours:[], enseignants:[], suggestions:{} }),
    });
    Object.assign(TestBed.inject(AnneeScolaireActiveService), {resolve: () => of('2026-2027')});
    const comp = TestBed.createComponent(EvaluationsComponent).componentInstance;
    comp.ngOnInit();
    expect(comp.visibleSections().map(c => c._id)).toEqual(['s','b']);
    expect(comp.selectedSection()).toBe('');
    comp.afficherToutesLesClasses();
    expect(comp.visibleSections()).toHaveLength(3);
  });
  it('enregistre une suggestion COSSEF avec le professeur coché et le coefficient de la direction', async () => {
    const auth = TestBed.inject(AuthService);
    jest.spyOn(auth, 'currentUser').mockReturnValue({userId:'d', ecoleId:'a', ecolePays:'ML'} as any);
    jest.spyOn(auth, 'hasRole').mockImplementation(r => r === 'DIRECTEUR');
    const affecter = jest.fn(() => of({}));
    Object.assign(api, {
      affecter, statutPeriode: () => of({cloturee:false}),
      programme: () => of({ sections:[classe], eleves:[], cours:[], enseignants:[{_id:'t',nom:'Test',prenom:'Prof'}],
        suggestions:{s:['Mathématiques']}}),
    });
    Object.assign(TestBed.inject(ConfirmService), {confirm: async () => true});
    Object.assign(TestBed.inject(AnneeScolaireActiveService), {resolve: () => of('2026-2027')});
    const fixture = TestBed.createComponent(EvaluationsComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('.cours details button')!.click();
    fixture.detectChanges();
    const coef = root.querySelector<HTMLInputElement>('.cours input[type=number]')!;
    coef.value = '3';
    coef.dispatchEvent(new Event('input'));
    root.querySelector<HTMLInputElement>('.cours input[type=checkbox]')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.cours .btn-primary')!.click();
    await fixture.whenStable();
    expect(affecter).toHaveBeenCalledWith({sectionId:'s', anneeScol:'2026-2027', libelle:'Mathématiques', coefficient:3, enseignants:['t']});
  });
  it('corrige la note en place et interdit la suppression au professeur', async () => {
    const comp = TestBed.createComponent(EvaluationsComponent).componentInstance;
    comp.anneeScol.set('2026-2027');
    comp.sections.set([classe]);
    comp.eleves.set([eleve]);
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
  it('propose la salle de la classe sans la reporter sur une autre classe', () => {
    const comp = TestBed.createComponent(EmploiDuTempsComponent).componentInstance;
    getBySection.mockReturnValue(of([]));
    const base = { mode: 'collaboratif', classes: [], propositions: [] };
    suivi.mockReturnValueOnce(of({ ...base, salleClasse: 'Salle 9e A' })).mockReturnValueOnce(of(base));
    comp.selectSection({ _id: 'a' } as Section);
    comp.openForm();
    expect(comp.formSalle()).toBe('Salle 9e A');
    comp.startEdit({ salle: 'Bibliothèque' } as Creneau);
    expect(comp.formSalle()).toBe('Bibliothèque');
    comp.selectSection({ _id: 'b' } as Section);
    comp.openForm();
    expect(comp.formSalle()).toBe('');
  });

  it('garde la séance annulée visible sans la compter dans le bilan', () => {
    const comp = TestBed.createComponent(EmploiDuTempsComponent).componentInstance;
    const semaine = '2027-01-04';
    comp.currentMonday.set(semaine);
    comp.creneaux.set([
      { matiere: 'Dictée', heureDebut: '08:00', heureFin: '09:00', semainesAnnulees: [semaine] },
      { matiere: 'Maths', heureDebut: '08:00', heureFin: '08:45', semaine },
    ] as Creneau[]);
    expect(comp.creneaux()).toHaveLength(2);
    expect(comp.compliance()).toMatchObject({ totalMinutes: 45, dicteeSessions: 0 });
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
