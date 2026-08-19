import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { EleveDetailComponent } from './eleve-detail.component';
import { ElevesService } from '../../../core/services/eleves.service';
import { ElevesApiService } from '../../../core/services/eleves-api.service';
import { AcquisApiService } from '../../../core/services/acquis-api.service';
import { DossiersApiService } from '../../../core/services/dossiers-api.service';
import { SectionsApiService } from '../../../core/services/sections-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { DossierCompletionService } from '../../../core/services/dossier-completion.service';

/**
 * Fiche d'un élève.
 *
 * L'écran n'affichait qu'un formulaire de saisie : ni responsables, ni classe,
 * ni compétences. Ce qui se joue désormais ici, c'est qu'il RESTE lisible
 * quand les sources annexes manquent — un enseignant n'a pas accès à la
 * complétude ni au dossier, et 160 des 161 élèves de LadoniSô n'ont aucun
 * dossier d'inscription.
 */
describe('EleveDetailComponent', () => {
  const fiche = {
    _id: 'id1',
    ecoleId: 'e1',
    prenom: 'Awa',
    nom: 'Coulibaly',
    dateNaissance: '2020-01-01',
    genre: 'Fille',
    nationalite: 'Malienne',
    actif: true,
    inscritCantine: true,
    sectionId: 's1',
    photoUrl: null,
    responsablesLegaux: [
      {
        _id: 'r1',
        type: 'mere',
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+22370000002',
        email: 'mariam@example.ml',
      },
    ],
    contactsUrgence: [
      { _id: 'c1', nomComplet: 'Salif Keïta', telephone: '+223700', email: null, lien: 'Oncle' },
    ],
    personnesAutorisees: [],
    autorisations: {
      initiationIslamique: null,
      activitesSorties: true,
      retraitParPersonnesAutorisees: true,
      reglementInterieurAccepte: true,
    },
    sante: { allergies: 'arachide', vaccinationsAJour: true },
    creche: null,
  };

  const acquis = [
    { _id: 'a1', eleveId: 'id1', competence: 'Compter', domaine: 'Nombres', niveau: 'acquis', periode: '2026-S1' },
    { _id: 'a2', eleveId: 'id1', competence: 'Écrire', domaine: 'Langage', niveau: 'en_cours', periode: '2026-S1' },
    { _id: 'a3', eleveId: 'id1', competence: 'Sauter', domaine: 'Motricité', niveau: 'non_evalue', periode: '2026-S1' },
  ];

  const elevesService = { getById: jest.fn(), update: jest.fn() };
  const elevesApi = { getFiche: jest.fn() };
  const acquisApi = { getByEleve: jest.fn() };
  const dossiersApi = { completudeEleve: jest.fn(), dossierDeLEleve: jest.fn() };
  const sectionsApi = { getByEcole: jest.fn() };
  const completionService = { calculateCompletion: jest.fn() };

  function creer() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EleveDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ElevesService, useValue: elevesService },
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: AcquisApiService, useValue: acquisApi },
        { provide: DossiersApiService, useValue: dossiersApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: DossierCompletionService, useValue: completionService },
        { provide: AuthService, useValue: { currentUser: () => ({ ecoleId: 'e1' }) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'id1' } } },
        },
      ],
    });
    /*
     * Le routeur est neutralisé AVANT la création : le composant peut
     * rediriger dès son chargement, et une navigation réelle sur un routeur
     * sans routes fait tomber le worker de test entier (NG04002).
     */
    const router = TestBed.inject(Router);
    const navigate = jest
      .spyOn(router, 'navigate')
      .mockImplementation(() => Promise.resolve(true));

    const fixture = TestBed.createComponent(EleveDetailComponent);
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance, navigate };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    elevesApi.getFiche.mockReturnValue(of({ ...fiche }));
    acquisApi.getByEleve.mockReturnValue(of(acquis));
    dossiersApi.completudeEleve.mockReturnValue(
      of({
        score: 86,
        bloquants: 1,
        domaines: [],
        manquants: [
          {
            code: 'SANTE_ALLERGIES',
            domaine: 'SANTE',
            libelle: 'Allergies',
            action: 'Saisir les allergies, ou marquer « aucune »',
            gain: 5,
            bloquant: false,
            rasPossible: true,
          },
          {
            code: 'PIECE_0',
            domaine: 'PIECES',
            libelle: 'Extrait de naissance',
            action: 'Obtenir et valider la pièce',
            gain: 12,
            bloquant: true,
            rasPossible: false,
          },
        ],
      }),
    );
    dossiersApi.dossierDeLEleve.mockReturnValue(
      of({ id: 'd1', numeroDossier: 'INS-2026-00009', statut: 'INSCRIT' }),
    );
    sectionsApi.getByEcole.mockReturnValue(
      of([{ _id: 's1', nom: 'PS A', niveau: 'PS', capacite: 25, anneeScol: '2026-2027', active: true }]),
    );
    elevesService.update.mockReturnValue(of({ ...fiche, prenom: 'Awa Kadidia' }));
    completionService.calculateCompletion.mockReturnValue({
      inscription: 80,
      conformite: 60,
    });
  });

  it('affiche l’entourage, la classe et le dossier', () => {
    const { fixture, comp } = creer();
    const texte: string = fixture.nativeElement.textContent;

    expect(comp.nomComplet()).toBe('Awa Coulibaly');
    expect(comp.section()?.nom).toBe('PS A');
    expect(texte).toContain('Mariam Traoré');
    expect(texte).toContain('Salif Keïta');
    expect(texte).toContain('INS-2026-00009');
  });

  /*
   * Le radar pondère : un « en cours » vaut la moitié d'un acquis. Sans cela,
   * un enfant qui progresse partout resterait à zéro jusqu'à la validation.
   */
  it('construit le radar des compétences par domaine', () => {
    const { comp } = creer();
    const domaines = comp.radar()?.domaines ?? [];

    expect(domaines.map((d) => d.domaine)).toEqual([
      'Langage',
      'Motricité',
      'Nombres',
    ]);
    expect(domaines.find((d) => d.domaine === 'Nombres')?.pct).toBe(100);
    expect(domaines.find((d) => d.domaine === 'Langage')?.pct).toBe(50);
    expect(domaines.find((d) => d.domaine === 'Motricité')?.pct).toBe(0);
  });

  it('reste lisible sans acquis, sans complétude et sans dossier', () => {
    // Le cas de 160 élèves sur 161 : entrés par un import, ils n'ont ni
    // dossier ni évaluation. La fiche doit s'afficher quand même.
    acquisApi.getByEleve.mockReturnValue(of([]));
    dossiersApi.completudeEleve.mockReturnValue(throwError(() => new Error('403')));
    dossiersApi.dossierDeLEleve.mockReturnValue(throwError(() => new Error('403')));

    const { fixture, comp } = creer();

    expect(comp.introuvable()).toBe(false);
    expect(comp.radar()).toBeNull();
    expect(comp.completude()).toBeNull();
    expect(comp.dossier()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Awa Coulibaly');
  });

  it('signale l’élève sans classe plutôt que de laisser un vide', () => {
    sectionsApi.getByEcole.mockReturnValue(of([]));

    const { fixture, comp } = creer();

    expect(comp.section()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Aucune classe');
  });

  /*
   * Les sous-fiches d'édition lisent `sante`, `creche`, `financier` sans les
   * tester : une fiche arrivant sans ces blocs les ferait planter.
   */
  it('complète les blocs absents avant d’ouvrir le formulaire', () => {
    const { comp } = creer();

    expect(comp.eleve?.sante).toBeDefined();
    expect(comp.eleve?.creche).toBeDefined();
    expect(comp.eleve?.financier).toBeDefined();
    expect(comp.eleve?.consentementImage).toBeDefined();
  });

  it('restaure la fiche d’origine quand la modification est annulée', () => {
    const { comp } = creer();

    comp.basculerEdition();
    expect(comp.edition()).toBe(true);
    comp.eleve!.prenom = 'Modifié à tort';
    comp.basculerEdition();

    expect(comp.edition()).toBe(false);
    expect(comp.eleve?.prenom).toBe('Awa');
  });

  it('enregistre et referme le mode édition', () => {
    const { comp } = creer();
    comp.basculerEdition();

    comp.enregistrer();

    expect(elevesService.update).toHaveBeenCalledWith('id1', expect.any(Object));
    expect(comp.edition()).toBe(false);
    expect(comp.enregistrement()).toBe(false);
    expect(comp.succes()).toBe(true);
    expect(comp.erreur()).toBeNull();
  });

  it('laisse la saisie à l’écran quand l’enregistrement échoue', () => {
    // La direction doit pouvoir réessayer sans tout ressaisir.
    elevesService.update.mockReturnValue(throwError(() => new Error('réseau')));
    const { comp } = creer();
    comp.basculerEdition();

    comp.enregistrer();

    expect(comp.erreur()).not.toBeNull();
    expect(comp.edition()).toBe(true);
    expect(comp.succes()).toBe(false);
  });

  it('recalcule la complétude quand une sous-fiche remonte un changement', () => {
    const { comp } = creer();
    completionService.calculateCompletion.mockReturnValue({
      inscription: 100,
      conformite: 90,
    });

    comp.surChangementEleve({ ...comp.eleve!, prenom: 'Awa Kadidia' });

    expect(comp.eleve?.prenom).toBe('Awa Kadidia');
    expect(comp.completion).toEqual({ inscription: 100, conformite: 90 });
  });

  /*
   * Un enfant encore en instruction n'a rien à faire sur sa fiche : pièces,
   * entretien, décision et versement vivent sur son dossier.
   */
  it('emmène au dossier quand l’enfant n’est pas encore inscrit', () => {
    elevesApi.getFiche.mockReturnValue(of({ ...fiche, sectionId: null }));
    dossiersApi.dossierDeLEleve.mockReturnValue(
      of({ id: 'd1', numeroDossier: 'INS-2026-00009', statut: 'EN_INSTRUCTION' }),
    );

    const { navigate, comp } = creer();

    expect(navigate).toHaveBeenCalledWith(['/inscriptions', 'd1'], {
      // « Retour » doit ramener à la liste, pas à la fiche qu'on vient de
      // quitter — sinon le parcours boucle.
      replaceUrl: true,
    });
    // La fiche ne s'affiche pas : on part ailleurs.
    expect(comp.fiche()).toBeNull();
  });

  it('n’emmène nulle part quand l’enfant n’a aucun dossier', () => {
    // 160 élèves sur 161 : entrés par import, sans dossier. Les rediriger
    // vers un dossier inexistant les enfermerait dans une page d'erreur.
    elevesApi.getFiche.mockReturnValue(of({ ...fiche, sectionId: null }));
    dossiersApi.dossierDeLEleve.mockReturnValue(of(null));

    const { navigate, comp } = creer();

    expect(navigate).not.toHaveBeenCalled();
    expect(comp.fiche()).not.toBeNull();
  });

  it('reste sur la fiche quand l’enfant est affecté à une classe', () => {
    // Une classe affectée vaut inscription : le dossier n'a plus la main.
    dossiersApi.dossierDeLEleve.mockReturnValue(
      of({ id: 'd1', numeroDossier: 'INS-2026-00009', statut: 'INSCRIT' }),
    );

    const { comp } = creer();

    expect(comp.fiche()).not.toBeNull();
    expect(comp.introuvable()).toBe(false);
  });

  /*
   * Le score seul — « 86 %, 1 point bloquant » — dit qu'il manque quelque
   * chose sans dire quoi ni où. La direction devait ouvrir le dossier pour
   * l'apprendre.
   */
  describe('à faire ensuite', () => {
    it('liste les points manquants et vise la section qui les porte', () => {
      const { fixture, comp } = creer();

      const points = comp.pointsManquants();
      expect(points.map((p) => p.code)).toEqual(['SANTE_ALLERGIES', 'PIECE_0']);
      // La santé se règle ICI ; la pièce relève du dossier.
      expect(points[0].section).toBe('SANTE');
      expect(points[1].section).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('À faire ensuite');
    });

    it('renvoie au dossier ce qui ne se règle pas sur la fiche', () => {
      const { fixture } = creer();
      const liens: HTMLAnchorElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('.ed-action-txt'),
      );
      const versDossier = liens.find((l) =>
        (l.textContent ?? '').includes('sur le dossier'),
      );

      expect(versDossier).toBeDefined();
      expect(versDossier!.getAttribute('href')).toContain('/inscriptions/d1');
    });

    it('n’offre pas de lien mort quand l’enfant n’a aucun dossier', () => {
      // 160 élèves sur 161 : entrés par import, sans dossier.
      dossiersApi.dossierDeLEleve.mockReturnValue(of(null));

      const { fixture } = creer();
      const textes: string[] = Array.from(
        fixture.nativeElement.querySelectorAll('.ed-action-txt'),
      ).map((n) => (n as HTMLElement).tagName);

      expect(textes).not.toContain('A');
    });
  });

  it('annonce une fiche introuvable au lieu d’une page muette', () => {
    elevesApi.getFiche.mockReturnValue(throwError(() => new Error('404')));

    const { fixture, comp } = creer();

    expect(comp.introuvable()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Fiche introuvable');
  });
});
