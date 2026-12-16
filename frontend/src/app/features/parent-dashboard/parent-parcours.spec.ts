import { ExtraScolaireApiService } from '../../core/services/extra-scolaire-api.service';
import { ParentExtraScolaireComponent } from '../parent-extra-scolaire/parent-extra-scolaire.component';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService } from '../../core/services/eleves-api.service';
import { ParentApiService } from '../../core/services/parent-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { AideMaisonApiService } from '../../core/services/aide-maison-api.service';
import { AcquisApiService } from '../../core/services/acquis-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ReferentielApiService } from '../../core/services/referentiel-api.service';
import { VieQuotidienneApiService } from '../../core/services/vie-quotidienne-api.service';
import { PostsDuJourApiService } from '../../core/services/posts-du-jour-api.service';
import { ParentTimelineComponent } from '../parent-timeline/parent-timeline.component';
import { ParentCantineHistoryComponent } from '../parent-cantine-history/parent-cantine-history.component';
import { ParentAideMaisonComponent } from '../parent-aide-maison/parent-aide-maison.component';
import { ParentAiAssistantComponent } from './parent-ai-assistant.component';
import { BilanSemaineComponent } from '../bilan-semaine/bilan-semaine.component';

const children = [
  { _id: 'a', prenom: 'Awa', nom: 'Test', sectionId: 'gs' },
  { _id: 'b', prenom: 'Yao', nom: 'Test', sectionId: 'gs' },
];
describe('Parcours parent avec deux enfants', () => {
  const activities = jest.fn();
  const meals = jest.fn();
  const guides = jest.fn();
  const posts = jest.fn();
  const assistantIa = jest.fn();
  const bilan = jest.fn();
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ExtraScolaireApiService, useValue: { getParentActivites: activities } },
        { provide: AuthService, useValue: { currentUser: () => ({ userId: 'p', ecoleId: 's' }) } },
        { provide: TranslationService, useValue: { t: (key: string) => key, lang: () => 'fr' } },
        { provide: ElevesApiService, useValue: { getEleves: () => of(children) } },
        { provide: VieQuotidienneApiService, useValue: { getByEleve: meals } },
        { provide: AideMaisonApiService, useValue: { getForParent: guides } },
        { provide: ParentApiService, useValue: { assistantIa, getBilanSemaine: bilan } },
        {
          provide: AnneeScolaireActiveService,
          useValue: { fallback: () => '2026-2027', resolve: () => of('2026-2027') },
        },
        { provide: PostsDuJourApiService, useValue: { getBySection: posts } },
        { provide: ReferentielApiService, useValue: { getAll: () => of([]) } },
        {
          provide: AcquisApiService,
          useValue: {
            getByEleve: () => of([{ _id: 'a1', niveau: 'acquis', periode: '2026-2027-T1' }]),
          },
        },
        {
          provide: AppreciationsApiService,
          useValue: { getByEleve: () => throwError(() => new Error('offline')) },
        },
      ],
    });
  });

  it('exclut les activités suspendues et les listes d’attente du planning', () => {
    const item = (statut: string, inscription: string) => ({
      eleve: children[0],
      inscription: { statut: inscription },
      activite: { statut, creneaux: [{ jour: 'Lun', heureDebut: '12:00', heureFin: '13:00' }] },
    });
    activities.mockReturnValue(
      of([
        item('active', 'inscrit'),
        item('suspendue', 'inscrit'),
        item('active', 'liste_attente'),
      ]),
    );
    const page = TestBed.createComponent(ParentExtraScolaireComponent).componentInstance;
    page.ngOnInit();
    expect(page.filteredItems()).toHaveLength(3);
    expect(page.planning()[0].items).toHaveLength(1);
    expect(page.nextSlots()).toHaveLength(1);
  });

  it('annule une lecture de cantine et conserve le dernier enfant sur les autres écrans', () => {
    const old = new Subject<unknown[]>();
    meals
      .mockReturnValueOnce(old)
      .mockReturnValueOnce(of([{ _id: 'b', date: '2026-10-01', repas: 'tout' }]));
    const page = TestBed.createComponent(ParentCantineHistoryComponent).componentInstance;
    page.ngOnInit();
    page.onChildChange('b');
    expect(old.observed).toBe(false);
    expect(page.stats().tout).toBe(1);
    guides.mockReturnValueOnce(of([]));
    const aide = TestBed.createComponent(ParentAideMaisonComponent).componentInstance;
    aide.ngOnInit();
    expect(guides).toHaveBeenCalledWith('b');
  });

  it('remplace les guides retirés par l’école, même si le cache était rempli', () => {
    const refresh = new Subject<unknown[]>();
    guides.mockReturnValueOnce(refresh);
    localStorage.setItem(
      'aide-maison:s:p:a',
      JSON.stringify({ timestamp: Date.now(), list: [{ _id: 'obsolete' }] }),
    );
    const page = TestBed.createComponent(ParentAideMaisonComponent).componentInstance;
    page.ngOnInit();
    expect(page.recommandations()).toHaveLength(1);
    refresh.next([]);
    refresh.complete();
    expect(page.recommandations()).toEqual([]);
    expect(page.expandedId()).toBeNull();
  });

  it('annule le conseil et efface la question au changement d’enfant', () => {
    const old = new Subject<unknown>();
    assistantIa.mockReturnValueOnce(old);
    const fixture = TestBed.createComponent(ParentAiAssistantComponent);
    fixture.componentRef.setInput('enfant', children[0]);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.question.set('Aider Awa');
    page.ask();
    fixture.componentRef.setInput('enfant', children[1]);
    fixture.detectChanges();
    expect(old.observed).toBe(false);
    expect(page.question()).toBe('');
    expect(page.response()).toBeNull();
    expect(page.loading()).toBe(false);
  });

  it('ne montre pas le bilan de la semaine de la sœur pendant le chargement', () => {
    const old = new Subject<unknown>();
    bilan.mockReturnValueOnce(old).mockReturnValueOnce(of({ eleve: children[1] }));
    const fixture = TestBed.createComponent(BilanSemaineComponent);
    const page = fixture.componentInstance;
    page.eleveId = 'a';
    page.load();
    page.eleveId = 'b';
    page.load();
    old.next({ eleve: children[0] });
    expect(page.data()?.eleve.prenom).toBe('Yao');
    expect(old.observed).toBe(false);
  });

  it('conserve les autres rubriques si les appréciations échouent et partage les posts de classe', () => {
    meals.mockReturnValue(of([]));
    posts.mockReturnValue(of([{ _id: 'p', date: '2026-12-01' }]));
    const page = TestBed.createComponent(ParentTimelineComponent).componentInstance;
    page.ngOnInit();
    expect(posts).toHaveBeenCalledTimes(1);
    expect(page.counts().post).toBe(1);
    expect(page.counts().acquis).toBe(2);
    for (const child of children) {
      page.setFilter('child', child._id);
      expect(page.counts().post).toBe(1);
      expect(page.counts().acquis).toBe(1);
    }
    expect(page.error()).toBe('common.loadFailed');
    expect(page.loading()).toBe(false);
  });
});
