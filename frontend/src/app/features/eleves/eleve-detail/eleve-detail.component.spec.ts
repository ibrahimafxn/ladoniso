import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { EleveDetailComponent } from './eleve-detail.component';
import { ElevesService } from '../../../core/services/eleves.service';
import { DossierCompletionService } from '../../../core/services/dossier-completion.service';
import type { Eleve } from '../../../core/model/eleve.model';

/**
 * Fiche élève en onglets, telle que la refonte l'a laissée.
 *
 * Le test précédent visait l'écran d'AVANT la refonte (`startEdit`,
 * `saveEdit`, services intégrés) : il est resté en place quand le composant a
 * été remplacé, et la suite était rouge sur la branche depuis. Il vise
 * désormais l'API réellement exposée.
 */
describe('EleveDetailComponent', () => {
  const eleve = {
    _id: 'id1',
    prenom: 'Awa',
    nom: 'Coulibaly',
    dateNaissance: '2020-01-01',
    genre: 'Fille',
  } as unknown as Eleve;

  const elevesService = { getById: jest.fn(), update: jest.fn() };
  const completionService = { calculateCompletion: jest.fn() };

  function creer(id: string | null = 'id1') {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    void id;
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    elevesService.getById.mockReturnValue(of({ ...eleve }));
    elevesService.update.mockReturnValue(of({ ...eleve, prenom: 'Awa Kadidia' }));
    completionService.calculateCompletion.mockReturnValue({
      inscription: 80,
      conformite: 60,
    });

    await TestBed.configureTestingModule({
      imports: [EleveDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ElevesService, useValue: elevesService },
        { provide: DossierCompletionService, useValue: completionService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: jest.fn(() => 'id1') } },
          },
        },
      ],
    }).compileComponents();
  });

  it('charge l’élève de la route et calcule sa complétude', () => {
    const { comp } = creer();

    expect(elevesService.getById).toHaveBeenCalledWith('id1');
    expect(comp.eleve?.prenom).toBe('Awa');
    expect(comp.completion).toEqual({ inscription: 80, conformite: 60 });
  });

  /**
   * Les sous-fiches lisent `eleve.sante`, `eleve.creche`, `eleve.financier`
   * sans les tester : une fiche arrivant sans ces blocs les ferait planter à
   * l'affichage, avant même que l'équipe ait pu saisir quoi que ce soit.
   */
  it('complète les blocs absents avant de rendre la fiche', () => {
    const { comp } = creer();

    expect(comp.eleve?.sante).toBeDefined();
    expect(comp.eleve?.creche).toBeDefined();
    expect(comp.eleve?.financier).toBeDefined();
    expect(comp.eleve?.consentementImage).toBeDefined();
  });

  /**
   * Annuler doit rendre la fiche telle qu'elle était : sans cette copie, une
   * saisie abandonnée restait à l'écran et repartait au prochain
   * enregistrement.
   */
  it('restaure la fiche d’origine quand la modification est annulée', () => {
    const { comp } = creer();

    comp.toggleEdit();
    expect(comp.isEditing).toBe(true);

    comp.eleve!.prenom = 'Modifié à tort';
    comp.toggleEdit();

    expect(comp.isEditing).toBe(false);
    expect(comp.eleve?.prenom).toBe('Awa');
  });

  it('enregistre et referme le mode édition', () => {
    const { comp } = creer();
    comp.toggleEdit();

    comp.save();

    expect(elevesService.update).toHaveBeenCalledWith('id1', expect.any(Object));
    expect(comp.isEditing).toBe(false);
    expect(comp.isSaving).toBe(false);
    expect(comp.saveSuccess).toBe(true);
    expect(comp.saveError).toBeNull();
  });

  it('laisse la saisie à l’écran quand l’enregistrement échoue', () => {
    elevesService.update.mockReturnValue(throwError(() => new Error('réseau')));
    const { comp } = creer();
    comp.toggleEdit();

    comp.save();

    // La direction doit pouvoir réessayer sans tout ressaisir : on ne referme
    // ni le mode édition, ni le formulaire.
    expect(comp.saveError).not.toBeNull();
    expect(comp.isSaving).toBe(false);
    expect(comp.saveSuccess).toBe(false);
  });

  it('recalcule la complétude quand une sous-fiche remonte un changement', () => {
    const { comp } = creer();
    completionService.calculateCompletion.mockReturnValue({
      inscription: 100,
      conformite: 90,
    });

    comp.onEleveChange({ ...comp.eleve!, prenom: 'Awa Kadidia' });

    expect(comp.eleve?.prenom).toBe('Awa Kadidia');
    expect(comp.completion).toEqual({ inscription: 100, conformite: 90 });
  });
});
