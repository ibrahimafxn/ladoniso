import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import {
  CODES_ANCRES_FICHE,
  FicheEditionComponent,
  ficheSertPoint,
} from './fiche-edition.component';
import { DossierDetail, DossiersApiService } from '../../../core/services/dossiers-api.service';
import { ElevesApiService } from '../../../core/services/eleves-api.service';
import { SanteApiService } from '../../../core/services/sante-api.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Ce qui est éprouvé ici tient en une phrase : la saisie doit atterrir au bon
 * endroit, et n'y écrire que ce qui a réellement été renseigné.
 *
 * Les trois pièges corrigés dans cet écran s'y retrouvent :
 *  - avant l'admission on écrit le DOSSIER, après on écrit la FICHE ÉLÈVE ;
 *  - les habitudes de crèche ne se demandent qu'à la crèche ;
 *  - la situation de vulnérabilité ne s'écrit que si quelqu'un l'a regardée,
 *    faute de quoi on horodaterait un examen qui n'a jamais eu lieu.
 */
describe('FicheEditionComponent', () => {
  const dossier: DossierDetail = {
    _id: 'd1',
    numeroDossier: 'INS-2026-00001',
    anneeScol: '2026-2027',
    typeDemande: 'INSCRIPTION',
    categorie: 'MATERNELLE',
    niveauDemande: 'PS',
    formuleHoraire: 'demi_journee_sans_cantine',
    enfant: {
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: '2023-04-12',
      genre: 'Fille',
      villeNaissance: 'Bamako',
      paysNaissance: 'Mali',
      nationalite: 'Malienne',
    },
    statut: 'EN_INSTRUCTION',
    eleveId: null,
    sectionAffecteeId: null,
    motifDecision: null,
    decideLe: null,
    decidePar: null,
    createdAt: '2026-08-01T09:00:00.000Z',
    historique: [],
    notificationsFamille: [],
    entretien: null,
    responsables: [
      {
        type: 'mere',
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+22370000001',
        email: 'm@ex.ml',
      },
    ],
    contactsUrgence: [{ nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+22370000010' }],
    personnesAutorisees: [],
    autorisations: {},
    financier: {},
    creche: null,
  };

  const ficheEleve = {
    _id: 'e1',
    ecoleId: 'ec1',
    prenom: 'Awa',
    nom: 'Coulibaly',
    dateNaissance: '2023-04-12T00:00:00.000Z',
    genre: 'Fille' as const,
    actif: true,
    inscritCantine: false,
    nationalite: 'Malienne',
    lieuNaissance: 'Bamako',
    paysNaissance: 'Mali',
    nombreFreresSoeurs: null,
    attentesObjectifs: null,
    responsablesLegaux: [
      {
        _id: 'r1',
        type: 'mere' as const,
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+22370000001',
        email: 'm@ex.ml',
        adresse: null,
        situationFamiliale: null,
        autoriteParentale: true,
        userId: 'u9',
        emailConnexion: 'login@example.org',
        versionCompte: 'v1',
      },
    ],
    contactsUrgence: [],
    personnesAutorisees: [],
    creche: null,
    autorisations: null,
    vulnerabilite: null,
  };

  const dossiersApi = { mettreAJourFiche: jest.fn() };
  const elevesApi = {
    getFiche: jest.fn(),
    mettreAJourFiche: jest.fn(),
    updateVulnerabilite: jest.fn(),
  };
  const santeApi = { getSante: jest.fn(), updateSante: jest.fn() };
  const toast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };

  /** Monte le composant sur un dossier donné et applique l'entrée. */
  function creer(surcharge: Partial<DossierDetail> = {}): ComponentFixture<FicheEditionComponent> {
    const fixture = TestBed.createComponent(FicheEditionComponent);
    fixture.componentRef.setInput('dossier', { ...dossier, ...surcharge });
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    dossiersApi.mettreAJourFiche.mockReturnValue(of({}));
    elevesApi.getFiche.mockReturnValue(of(ficheEleve));
    elevesApi.mettreAJourFiche.mockReturnValue(of({}));
    elevesApi.updateVulnerabilite.mockReturnValue(of({}));
    santeApi.getSante.mockReturnValue(of(null));
    santeApi.updateSante.mockReturnValue(of({}));

    await TestBed.configureTestingModule({
      imports: [FicheEditionComponent],
      providers: [
        { provide: DossiersApiService, useValue: dossiersApi },
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: SanteApiService, useValue: santeApi },
        { provide: ToastService, useValue: toast },
      ],
    }).compileComponents();
  });

  it('recopie le dossier dans le brouillon', () => {
    const { componentInstance: comp } = creer();

    expect(comp.enfant().prenom).toBe('Awa');
    expect(comp.enfant().dateNaissance).toBe('2023-04-12');
    expect(comp.responsables()).toHaveLength(1);
    expect(comp.contacts()[0].nomComplet).toBe('Salif Keïta');
  });

  describe('avant l’admission', () => {
    it('vise le dossier, et lui seul', () => {
      const { componentInstance: comp } = creer();
      comp.enregistrer();

      expect(dossiersApi.mettreAJourFiche).toHaveBeenCalledTimes(1);
      expect(elevesApi.mettreAJourFiche).not.toHaveBeenCalled();
      expect(santeApi.updateSante).not.toHaveBeenCalled();
    });

    /**
     * Le serveur refuse un bloc crèche sur un dossier élémentaire (hors petite enfance).
     * L'écran ne doit donc pas l'envoyer pour les niveaux élémentaires.
     */
    it('n’envoie pas d’habitudes de petite enfance hors crèche et maternelle', () => {
      const { componentInstance: comp } = creer({
        categorie: 'ELEMENTAIRE',
        niveauDemande: 'CM2',
      });
      comp.enregistrer();

      const [, patch] = dossiersApi.mettreAJourFiche.mock.calls[0];
      expect(patch.creche).toBeUndefined();
    });

    it('envoie les habitudes de petite enfance sur un dossier de crèche ou maternelle', () => {
      const { componentInstance: comp } = creer({
        categorie: 'MATERNELLE',
        niveauDemande: 'PS',
      });
      comp.majCreche('nombreBiberons', '3 par jour');
      comp.enregistrer();

      const [, patch] = dossiersApi.mettreAJourFiche.mock.calls[0];
      expect(patch.creche.nombreBiberons).toBe('3 par jour');
      // Un champ laissé vide part à `null`, jamais en chaîne vide : c'est ce
      // qui distingue « aucun régime » de « personne n'a posé la question ».
      expect(patch.creche.regimesParticuliers).toBeNull();
    });

    it('refuse d’enregistrer sans identité de l’enfant', () => {
      const { componentInstance: comp } = creer();
      comp.majEnfant('prenom', '   ');
      comp.enregistrer();

      expect(dossiersApi.mettreAJourFiche).not.toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalled();
    });

    it('exige de dire ce qu’une personne autorisée est pour l’enfant', () => {
      const { componentInstance: comp } = creer();
      comp.ajouterPersonne();
      comp.majPersonne(0, 'nomComplet', 'Awa Diarra');
      comp.enregistrer();

      expect(dossiersApi.mettreAJourFiche).not.toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalled();
    });
  });

  describe('après l’admission', () => {
    const inscrit = { eleveId: 'e1', statut: 'INSCRIT' as const };

    /**
     * Volet DÉPLIÉ, parce que c'est le seul état depuis lequel la direction
     * peut enregistrer : le bouton vit dans le volet. C'est aussi le seul où
     * la fiche élève est relue — repliée, la page ne va plus la chercher à
     * chaque rafraîchissement du dossier.
     */
    function creerOuvert() {
      const fixture = creer(inscrit);
      fixture.componentInstance.basculer();
      fixture.detectChanges();
      return fixture;
    }

    it('ne va pas chercher la fiche élève tant que le volet est replié', () => {
      creer(inscrit);

      expect(elevesApi.getFiche).not.toHaveBeenCalled();
    });

    it('relit la fiche élève au dépliage', () => {
      creerOuvert();

      expect(elevesApi.getFiche).toHaveBeenCalledWith('e1');
    });

    it('bascule sur la fiche élève et n’écrit plus le dossier', () => {
      const { componentInstance: comp } = creerOuvert();
      comp.enregistrer();

      expect(elevesApi.mettreAJourFiche).toHaveBeenCalledTimes(1);
      expect(santeApi.updateSante).toHaveBeenCalledTimes(1);
      expect(dossiersApi.mettreAJourFiche).not.toHaveBeenCalled();
    });

    /**
     * Le responsable porte `userId`, le lien vers le compte famille. Le
     * renvoyer sans son `_id` en créerait un neuf et couperait l'accès des
     * parents à leur propre enfant.
     */
    it('conserve l’identifiant des responsables déjà en fiche', () => {
      const { componentInstance: comp } = creerOuvert();
      expect(comp.responsables()[0].emailConnexion).toBe('login@example.org');
      expect(comp.responsables()[0].email).toBe('m@ex.ml');
      comp.majResponsable(0, 'telephone', '+22370000099');
      comp.enregistrer();

      const [, patch] = elevesApi.mettreAJourFiche.mock.calls[0];
      expect(patch.responsablesLegaux[0]._id).toBe('r1');
      expect(patch.responsablesLegaux[0].telephone).toBe('+22370000099');
      // Le compte famille n'est jamais renvoyé : le serveur le conserve seul.
      expect(patch.responsablesLegaux[0].userId).toBeUndefined();
      expect(patch.responsablesLegaux[0].emailConnexion).toBeUndefined();
      expect(patch.responsablesLegaux[0].versionCompte).toBe('v1');
    });

    it('n’horodate pas un examen de situation qui n’a pas eu lieu', () => {
      const { componentInstance: comp } = creerOuvert();
      comp.enregistrer();

      expect(elevesApi.updateVulnerabilite).not.toHaveBeenCalled();
    });

    it('écrit la situation dès qu’un marqueur est touché', () => {
      const { componentInstance: comp } = creerOuvert();
      comp.majSituation('situationHandicap', true);
      comp.enregistrer();

      expect(elevesApi.updateVulnerabilite).toHaveBeenCalledWith('e1', {
        situationHandicap: true,
      });
    });

    /** Un seuil non saisi n'est pas 0 °C : la clé doit sortir du corps. */
    it('omet le seuil Doliprane tant qu’il n’est pas saisi', () => {
      const { componentInstance: comp } = creerOuvert();
      comp.enregistrer();

      const [, patch] = santeApi.updateSante.mock.calls[0];
      expect(patch.seuilTemperatureDoliprane).toBeUndefined();
    });

    it('découpe le nom d’une personne habilitée en prénom et nom', () => {
      const { componentInstance: comp } = creerOuvert();
      comp.ajouterPersonne();
      comp.majPersonne(0, 'nomComplet', 'Awa Diarra');
      comp.majPersonne(0, 'lien', 'nourrice');
      comp.enregistrer();

      const [, patch] = elevesApi.mettreAJourFiche.mock.calls[0];
      expect(patch.personnesAutorisees[0]).toMatchObject({
        prenom: 'Awa',
        nom: 'Diarra',
        lienAvecEnfant: 'nourrice',
      });
    });
  });

  it('remonte le message du serveur quand l’enregistrement échoue', () => {
    dossiersApi.mettreAJourFiche.mockReturnValue(
      throwError(() => ({ error: { message: 'Ce dossier est refusé.' } })),
    );
    const { componentInstance: comp } = creer();
    comp.enregistrer();

    expect(toast.error).toHaveBeenCalledWith('Ce dossier est refusé.');
    expect(comp.enCours()).toBe(false);
  });

  /**
   * Rend le formulaire ENTIER, panneau ouvert.
   *
   * C'est la seule vérification qui compile réellement le gabarit : une
   * liaison fautive, un champ inexistant, un `@if` mal fermé n'apparaissent
   * qu'ici. La CI ne compile pas les templates Angular, et une erreur de
   * gabarit y passe au vert jusqu'à ce qu'un utilisateur ouvre l'écran.
   */
  describe('rendu du formulaire', () => {
    it('affiche la saisie complète du dossier sans erreur de gabarit', () => {
      const fixture = creer({ categorie: 'CRECHE', niveauDemande: 'NIDO' });
      fixture.componentInstance.basculer();
      fixture.detectChanges();

      const texte = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(texte).toContain('Identité de l’enfant');
      expect(texte).toContain('Responsables légaux');
      expect(texte).toContain('Personnes autorisées au retrait');
      expect(texte).toContain('Nombre de biberons');
      // Avant l'admission, ni santé ni situation : elles n'ont pas encore
      // d'endroit où vivre, et le formulaire ne doit pas les proposer.
      expect(texte).not.toContain('Vaccinations à jour');
    });

    it('affiche santé, autorisations et situation une fois l’enfant inscrit', () => {
      const fixture = creer({ eleveId: 'e1', statut: 'INSCRIT' });
      fixture.componentInstance.basculer();
      fixture.detectChanges();

      const texte = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(texte).toContain('Vaccinations à jour');
      expect(texte).toContain('Autorisations');
      expect(texte).toContain('Situation de l’enfant');
      // La classe demandée ne se rectifie plus sur le dossier : elle relève
      // désormais de l'affectation de l'élève.
      expect(texte).not.toContain('Scolarité demandée');
    });

    it('rend chaque ligne d’entourage ajoutée', () => {
      const fixture = creer();
      const comp = fixture.componentInstance;
      comp.basculer();
      comp.ajouterResponsable();
      comp.ajouterContact();
      comp.ajouterPersonne();
      fixture.detectChanges();

      const champs = (fixture.nativeElement as HTMLElement).querySelectorAll('.fe-ligne');
      // Une mère au dossier, un contact d'urgence, plus les trois ajoutées.
      expect(champs.length).toBe(5);
    });
  });

  describe('aller à une donnée manquante (ancres)', () => {
    /** Les ancres ne vivent que volet déplié. */
    function ancresRendues(fixture: ComponentFixture<FicheEditionComponent>) {
      fixture.componentInstance.ouvert.set(true);
      fixture.detectChanges();
      return new Set(
        Array.from(
          fixture.nativeElement.querySelectorAll('[data-ancre]') as NodeListOf<HTMLElement>,
        ).map((el) => el.dataset['ancre'] as string),
      );
    }

    /**
     * Garde-fou anti-dérive : un champ renommé, déplacé ou passé derrière une
     * condition sans mettre à jour la liste rendrait un point cliquable qui
     * n'emmène nulle part — exactement ce que cette fonctionnalité promet
     * d'éviter.
     */
    it.each([
      ['avant admission', { eleveId: null }, 'DOSSIER' as const],
      ['après admission', { eleveId: 'e1' }, 'ELEVE' as const],
    ])('sert exactement ce qu’il annonce (%s)', (_libelle, surcharge, cible) => {
      const rendues = ancresRendues(creer({ niveauDemande: 'PS', ...surcharge }));
      const annonces = [...CODES_ANCRES_FICHE].filter((c) => ficheSertPoint(c, cible));

      const promessesNonTenues = annonces.filter((c) => !rendues.has(c));
      const ancresOrphelines = [...rendues].filter((c) => !annonces.includes(c));

      expect(promessesNonTenues).toEqual([]);
      expect(ancresOrphelines).toEqual([]);
    });

    it('ne promet pas la santé ni les consentements avant l’admission', () => {
      // Le référentiel les réclame dès le stade dossier, mais le formulaire
      // ne les porte qu'ensuite : mieux vaut un point non cliquable qu'un
      // saut vers un champ absent.
      expect(ficheSertPoint('SANTE_VACCINATIONS', 'DOSSIER')).toBe(false);
      expect(ficheSertPoint('ARTCI_REGLEMENT', 'DOSSIER')).toBe(false);
      expect(ficheSertPoint('SANTE_VACCINATIONS', 'ELEVE')).toBe(true);
      expect(ficheSertPoint('ARTCI_REGLEMENT', 'ELEVE')).toBe(true);
      // L'identité et l'entourage, eux, se corrigent à tout moment.
      expect(ficheSertPoint('IDENTITE_LIEU_NAISSANCE', 'DOSSIER')).toBe(true);
      expect(ficheSertPoint('ENTOURAGE_RESPONSABLE', 'DOSSIER')).toBe(true);
    });

    it('déplie le volet quand il est replié', () => {
      const fixture = creer({ eleveId: 'e1' });
      const comp = fixture.componentInstance;
      expect(comp.ouvert()).toBe(false);

      comp.ciblerPoint('SANTE_ALLERGIES');

      expect(comp.ouvert()).toBe(true);
    });

    it('ne referme jamais un volet déjà ouvert', () => {
      const fixture = creer({ eleveId: 'e1' });
      const comp = fixture.componentInstance;
      comp.ouvert.set(true);
      fixture.detectChanges();

      comp.ciblerPoint('SANTE_ALLERGIES');

      // `basculer()` aurait replié le volet, donc caché la donnée visée.
      expect(comp.ouvert()).toBe(true);
    });

    it('donne le focus au champ visé', async () => {
      const fixture = creer({ eleveId: 'e1' });
      const comp = fixture.componentInstance;

      comp.ciblerPoint('SANTE_MEDECIN');
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 60));
      fixture.detectChanges();

      const champ = fixture.nativeElement.querySelector(
        '[data-ancre="SANTE_MEDECIN"] input',
      ) as HTMLInputElement;
      expect(document.activeElement).toBe(champ);
    });

    it('désigne le champ atteint par un halo transitoire', async () => {
      const fixture = creer({ eleveId: 'e1' });
      fixture.componentInstance.ciblerPoint('SANTE_ALLERGIES');
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 60));

      const cible = fixture.nativeElement.querySelector('[data-ancre="SANTE_ALLERGIES"]');
      expect(cible.classList.contains('fe-vise')).toBe(true);
    });

    it('ignore un code que ce formulaire ne sert pas', () => {
      const fixture = creer();
      const comp = fixture.componentInstance;

      comp.ciblerPoint('IDENTITE_PHOTO');

      // Ni ouverture inutile du volet, ni saut sans destination.
      expect(comp.ouvert()).toBe(false);
    });
  });
});
