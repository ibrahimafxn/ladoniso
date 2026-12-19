import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Subject, of } from 'rxjs';
import { CarnetNumeriqueComponent } from './carnet-numerique.component';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { CarnetApiService, DossierCarnet } from '../../core/services/carnet-api.service';

function eleve(id: string, prenom: string): Eleve {
  return {
    _id: id,
    ecoleId: 'ecole-1',
    prenom,
    nom: 'Test',
    dateNaissance: '2019-01-01',
    genre: 'Fille',
    actif: true,
    inscritCantine: false,
    nationalite: 'CI',
  };
}

function dossier(id: string, prenom: string, over: Partial<DossierCarnet> = {}): DossierCarnet {
  return {
    eleve: { id, prenom, nom: 'Test', cycleActuel: 'primaire' },
    parcours: [],
    registreCompetences: { periodes: [] },
    registreNotes: { bulletins: [] },
    observations: [],
    generatedAt: '2026-06-02T00:00:00.000Z',
    ...over,
  };
}

const ENFANTS = [eleve('child-a', 'Awa'), eleve('child-b', 'Yao')];

describe('CarnetNumeriqueComponent', () => {
  let fixture: ComponentFixture<CarnetNumeriqueComponent>;
  let component: CarnetNumeriqueComponent;
  let getDossier: jest.Mock;
  /** Subjects indexés par eleveId pour piloter l'ordre des réponses. */
  let pending: Record<string, Subject<DossierCarnet>>;

  beforeEach(async () => {
    pending = {};
    getDossier = jest.fn((id: string) => {
      const s = new Subject<DossierCarnet>();
      pending[id] = s;
      return s.asObservable();
    });

    await TestBed.configureTestingModule({
      imports: [CarnetNumeriqueComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleId: 'ecole-1' }) } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
        { provide: ElevesApiService, useValue: { getEleves: () => of(ENFANTS) } },
        {
          provide: CarnetApiService,
          useValue: { getDossier, getDossierPdf: () => of(new Blob()) },
        },
        { provide: Location, useValue: { back: jest.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CarnetNumeriqueComponent);
    component = fixture.componentInstance;
    fixture.detectChanges(); // ngOnInit → charge les enfants + auto-sélection du 1er
  });

  it('auto-sélectionne le premier enfant et charge son dossier', () => {
    expect(component.selectedChildId()).toBe('child-a');
    expect(getDossier).toHaveBeenCalledWith('child-a');

    pending['child-a'].next(dossier('child-a', 'Awa'));
    pending['child-a'].complete();
    fixture.detectChanges();

    expect(component.dossier()?.eleve.id).toBe('child-a');
  });

  it("réinitialise le dossier au changement d'enfant (pas d'affichage périmé)", () => {
    pending['child-a'].next(dossier('child-a', 'Awa'));
    pending['child-a'].complete();
    fixture.detectChanges();
    expect(component.dossier()?.eleve.id).toBe('child-a');

    component.selectChild('child-b');
    // Dès la sélection, le dossier précédent est purgé.
    expect(component.dossier()).toBeNull();
    expect(getDossier).toHaveBeenCalledWith('child-b');
  });

  it("ignore une réponse tardive d'un enfant désélectionné (anti-fuite inter-enfant)", () => {
    // 1er enfant en cours de chargement, on bascule avant sa réponse.
    component.selectChild('child-b');
    expect(component.selectedChildId()).toBe('child-b');

    // child-b répond.
    pending['child-b'].next(dossier('child-b', 'Yao'));
    pending['child-b'].complete();
    // child-a (désélectionné) répond en retard : doit être ignoré.
    pending['child-a'].next(dossier('child-a', 'Awa'));
    pending['child-a'].complete();
    fixture.detectChanges();

    expect(component.dossier()?.eleve.id).toBe('child-b');
  });

  it('choisit le registre compétences par défaut en maternelle', () => {
    component.selectChild('child-b');
    pending['child-b'].next(
      dossier('child-b', 'Yao', {
        eleve: { id: 'child-b', prenom: 'Yao', nom: 'Test', cycleActuel: 'maternelle' },
        registreCompetences: {
          periodes: [
            {
              periode: '2025-S1',
              domaines: [
                { domaine: 'Langage', competences: [{ libelle: 'Parler', niveau: 'acquis' }] },
              ],
            },
          ],
        },
      }),
    );
    pending['child-b'].complete();
    fixture.detectChanges();

    expect(component.registre()).toBe('competences');
  });
  it('actualise le détail sans changer de registre', () => {
    const id = 'child-a';
    const bulletin = {
      anneeScol: '2026-2027',
      trimestre: 'T1',
      moyenneGenerale: 15,
      rang: null,
      effectifClasse: null,
      details: [
        {
          matiere: 'Calcul',
          note: 15,
          bareme: 20,
          coefficient: 1,
          type: 'devoir',
          dateEval: '2026-12-01',
        },
      ],
    };
    pending[id].next(dossier(id, 'Test', { registreNotes: { bulletins: [bulletin] } }));
    pending[id].complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Calcul');
    component.actualiser();
    pending[id].next(
      dossier(id, 'Test', { registreNotes: { bulletins: [{ ...bulletin, moyenneGenerale: 18 }] } }),
    );
    pending[id].complete();
    expect(component.dossier()?.registreNotes.bulletins[0].moyenneGenerale).toBe(18);
    expect(component.registre()).toBe('notes');
  });
});
