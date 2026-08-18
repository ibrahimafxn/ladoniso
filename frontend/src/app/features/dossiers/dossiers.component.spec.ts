import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { DossiersComponent } from './dossiers.component';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/auth/auth.service';

describe('DossiersComponent', () => {
  const dossierSoumis = {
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
    statut: 'SOUMIS',
    eleveId: null,
    sectionAffecteeId: null,
    motifDecision: null,
    decideLe: null,
    decidePar: null,
    createdAt: '2026-08-01T09:00:00.000Z',
  };
  const dossierAccepte = {
    ...dossierSoumis,
    _id: 'd2',
    numeroDossier: 'REI-2026-00001',
    typeDemande: 'REINSCRIPTION',
    statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
  };

  const pieceAttendue = {
    id: 'pi1',
    code: 'EXTRAIT_NAISSANCE',
    libelle: "Extrait d'acte de naissance",
    obligatoire: true,
    statut: 'ATTENDUE',
    quantiteAttendue: 1,
    fichiers: [],
    motifRefus: null,
    rattacheA: { type: 'DOSSIER', index: null, libelle: null },
    reportee: false,
  };
  const pieceDeposee = {
    ...pieceAttendue,
    id: 'pi2',
    code: 'PHOTO_IDENTITE',
    libelle: "Photo d'identité",
    statut: 'DEPOSEE',
    quantiteAttendue: 4,
    fichiers: [
      {
        index: 0,
        nomOriginal: 'photo.jpg',
        mimeType: 'image/jpeg',
        tailleOctets: 12,
        deposeLe: null,
      },
    ],
  };

  function voletPieces(overrides: Record<string, unknown> = {}) {
    return {
      dossierId: 'd1',
      numeroDossier: 'INS-2026-00001',
      statut: 'PIECES_MANQUANTES',
      complet: false,
      manquantes: ["Extrait d'acte de naissance"],
      totalPieces: 2,
      validees: 0,
      pieces: [pieceAttendue, pieceDeposee],
      ...overrides,
    };
  }

  const api = {
    lister: jest.fn(),
    detail: jest.fn(),
    changerStatut: jest.fn(),
    inscrire: jest.fn(),
    campagnes: jest.fn(),
    definirCampagne: jest.fn(),
    pieces: jest.fn(),
    urlFichier: jest.fn(),
    deposerFichier: jest.fn(),
    validerPiece: jest.fn(),
    refuserPiece: jest.fn(),
    relances: jest.fn(),
    marquerRelance: jest.fn(),
    regenererPieces: jest.fn(),
    enregistrerEntretien: jest.fn(),
  };
  const toast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
  const anneeActive = { resolve: jest.fn() };

  function creer() {
    const fixture = TestBed.createComponent(DossiersComponent);
    return { fixture, comp: fixture.componentInstance };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    anneeActive.resolve.mockReturnValue(of('2026-2027'));
    api.lister.mockReturnValue(
      of({
        total: 2,
        compteurs: { SOUMIS: 1, ACCEPTE_SOUS_RESERVE_PAIEMENT: 1 },
        items: [dossierSoumis, dossierAccepte],
      }),
    );
    api.detail.mockReturnValue(
      of({
        ...dossierSoumis,
        historique: [],
        responsables: [],
        contactsUrgence: [],
        personnesAutorisees: [],
        autorisations: {},
        financier: {},
        creche: null,
      }),
    );
    api.pieces.mockReturnValue(of(voletPieces()));
    api.campagnes.mockReturnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [DossiersComponent],
      providers: [
        provideRouter([]),
        { provide: DossiersApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        { provide: AnneeScolaireActiveService, useValue: anneeActive },
        { provide: AuthService, useValue: { currentUser: () => null } },
      ],
    }).compileComponents();
  });

  it('charge les dossiers de l’année active de l’école', () => {
    const { comp } = creer();

    expect(api.lister).toHaveBeenCalledWith({ anneeScol: '2026-2027' });
    expect(comp.dossiers()).toHaveLength(2);
  });

  it('compte ce qui appelle une décision, pas les dossiers déjà tranchés', () => {
    const { comp } = creer();

    // SOUMIS compte, ACCEPTE_SOUS_RESERVE_PAIEMENT non : la place y est
    // déjà promise, la balle est dans le camp de la famille.
    expect(comp.aTraiter()).toBe(1);
  });

  it('filtre la liste par statut', () => {
    const { comp } = creer();

    comp.filtreStatut.set('SOUMIS');
    expect(comp.dossiersAffiches().map((d) => d._id)).toEqual(['d1']);

    comp.filtreStatut.set('');
    expect(comp.dossiersAffiches()).toHaveLength(2);
  });

  it('n’offre l’inscription qu’aux dossiers acceptés', () => {
    const { comp } = creer();

    expect(comp.peutInscrire(dossierSoumis as never)).toBe(false);
    expect(comp.peutInscrire(dossierAccepte as never)).toBe(true);
  });

  it('propose les transitions de la table serveur, sans INSCRIT', () => {
    const { comp } = creer();

    const depuisSoumis = comp.transitionsPossibles('SOUMIS');
    expect(depuisSoumis).toContain('EN_INSTRUCTION');
    expect(depuisSoumis).not.toContain('INSCRIT');

    // États terminaux : aucune décision proposée.
    expect(comp.transitionsPossibles('REFUSE')).toEqual([]);
    expect(comp.transitionsPossibles('ANNULE')).toEqual([]);
  });

  it('transmet le motif saisi avec la décision et recharge', () => {
    api.changerStatut.mockReturnValue(
      of({ message: 'Dossier mis à jour', statut: 'PIECES_MANQUANTES' }),
    );
    const { comp } = creer();
    api.lister.mockClear();

    comp.motif.set('Extrait de naissance manquant');
    comp.changerStatut(dossierSoumis as never, 'PIECES_MANQUANTES');

    expect(api.changerStatut).toHaveBeenCalledWith(
      'd1',
      'PIECES_MANQUANTES',
      'Extrait de naissance manquant',
    );
    expect(api.lister).toHaveBeenCalled();
  });

  it('relaie le refus du serveur au lieu d’un message générique', () => {
    api.changerStatut.mockReturnValue(
      throwError(() => ({
        error: {
          message: 'Transition interdite : un dossier REFUSE ne peut pas passer à EN_INSTRUCTION.',
        },
      })),
    );
    const { comp } = creer();

    comp.changerStatut(dossierSoumis as never, 'EN_INSTRUCTION');

    expect(toast.error).toHaveBeenCalledWith(
      'Transition interdite : un dossier REFUSE ne peut pas passer à EN_INSTRUCTION.',
    );
  });

  /**
   * Régression : `niveauInscription` était posé par `ouvrirDetail` et jamais
   * remis à zéro. Le bouton « Inscrire » de la LISTE appelant la même
   * méthode, la classe d'un dossier consulté juste avant repartait en
   * correction sur un autre enfant — avec une trace dans l'historique que
   * personne n'avait demandée.
   */
  it('n’applique aucune correction de classe depuis la liste', () => {
    api.inscrire.mockReturnValue(
      of({
        message: 'ok',
        eleveId: 'e1',
        sectionId: 's1',
        sectionNom: 'PS A',
        niveauDemande: 'PS',
      }),
    );
    const { comp } = creer();

    // On consulte un dossier demandé en PS, puis on referme.
    comp.ouvrirDetail(dossierSoumis as never);
    expect(comp.niveauInscription()).toBe('PS');
    comp.fermerDetail();
    expect(comp.niveauInscription()).toBe('');

    // Puis on inscrit, depuis la liste, un dossier demandé en CM2.
    const dossierCM2 = { ...dossierAccepte, _id: 'd9', niveauDemande: 'CM2' };
    comp.inscrire(dossierCM2 as never);

    // Aucune correction : l'enfant reste en CM2.
    expect(api.inscrire).toHaveBeenCalledWith('d9', undefined, undefined, undefined);
  });

  it('applique la correction de classe du dossier réellement ouvert', () => {
    api.inscrire.mockReturnValue(
      of({
        message: 'ok',
        eleveId: 'e1',
        sectionId: 's1',
        sectionNom: 'MS A',
        niveauDemande: 'MS',
      }),
    );
    // Le panneau doit porter CE dossier-là : c'est la condition même du
    // garde-fou, donc le double doit la respecter.
    api.detail.mockReturnValue(
      of({
        ...dossierAccepte,
        historique: [],
        responsables: [],
        contactsUrgence: [],
        personnesAutorisees: [],
        autorisations: {},
        financier: {},
        creche: null,
      }),
    );
    const { comp } = creer();

    comp.ouvrirDetail(dossierAccepte as never);
    comp.niveauInscription.set('MS');
    comp.inscrire(dossierAccepte as never);

    expect(api.inscrire).toHaveBeenCalledWith('d2', undefined, 'MS', undefined);
  });

  /**
   * Le panneau se remplit de façon asynchrone. Cliquer « Inscrire » avant
   * que le dossier soit chargé ne doit rien corriger — mieux vaut la classe
   * demandée qu'une classe devinée.
   */
  it('n’applique pas de correction tant que le dossier n’est pas chargé', () => {
    api.inscrire.mockReturnValue(
      of({
        message: 'ok',
        eleveId: 'e1',
        sectionId: 's1',
        sectionNom: 'PS A',
        niveauDemande: 'PS',
      }),
    );
    api.detail.mockReturnValue(new Subject());
    const { comp } = creer();

    comp.ouvrirDetail(dossierAccepte as never);
    expect(comp.detail()).toBeNull();
    comp.niveauInscription.set('MS');
    comp.inscrire(dossierAccepte as never);

    expect(api.inscrire).toHaveBeenCalledWith('d2', undefined, undefined, undefined);
  });

  it('remonte le motif métier quand l’inscription échoue', () => {
    api.inscrire.mockReturnValue(
      throwError(() => ({
        error: {
          message: 'Toutes les classes de niveau PS (2026-2027) sont complètes.',
        },
      })),
    );
    const { comp } = creer();

    comp.inscrire(dossierAccepte as never);

    expect(toast.error).toHaveBeenCalledWith(
      'Toutes les classes de niveau PS (2026-2027) sont complètes.',
    );
  });

  // ── Campagne ─────────────────────────────────────────────────────────

  /**
   * Une campagne prépare la RENTRÉE À VENIR. La caler sur l'année active
   * créait une campagne pour une année déjà commencée, pendant que le
   * portail public en demandait une autre : la direction ouvrait, voyait un
   * message de succès, et le portail restait fermé.
   */
  it('vise la rentrée suivante, pas l’année en cours', () => {
    const { comp } = creer();

    expect(comp.anneeScol()).toBe('2026-2027');
    expect(comp.anneeCampagne()).toBe('2027-2028');
    expect(comp.anneesCampagne()).toEqual(['2026-2027', '2027-2028', '2028-2029']);
  });

  it('ouvre la campagne sur l’année choisie', () => {
    api.definirCampagne.mockReturnValue(of({ anneeScol: '2027-2028', ouverte: true }));
    const { comp } = creer();

    comp.campagneOuverte.set(true);
    comp.enregistrerCampagne();

    expect(api.definirCampagne).toHaveBeenCalledWith(
      expect.objectContaining({ anneeScol: '2027-2028', ouverte: true }),
    );
  });

  /**
   * Régression : l'écran n'allait jamais lire la campagne existante. Il
   * partait donc d'un état « fermé » inventé, qu'un simple enregistrement
   * suffisait à rendre vrai — refermant une campagne ouverte.
   */
  it('reflète l’état réel de la campagne au chargement', () => {
    api.campagnes.mockReturnValue(
      of([
        {
          anneeScol: '2027-2028',
          ouverte: true,
          typesDemandeOuverts: ['INSCRIPTION'],
          niveauxOuverts: [],
          dateOuverture: null,
          dateFermeture: null,
        },
      ]),
    );
    const { comp } = creer();

    expect(comp.campagneOuverte()).toBe(true);
    expect(comp.campagneTypes()).toEqual(['INSCRIPTION']);
    expect(comp.portailOuvert()).toBe(true);
  });

  it('signale un portail fermé faute de campagne', () => {
    const { comp } = creer();

    expect(comp.campagne()).toBeNull();
    expect(comp.portailOuvert()).toBe(false);
  });

  /**
   * Une campagne ouverte qui n'accepte que la réinscription laisse le portail
   * fermé : il ne dépose que des premières inscriptions.
   */
  it('considère le portail fermé si la première inscription n’est pas ouverte', () => {
    api.campagnes.mockReturnValue(
      of([
        {
          anneeScol: '2027-2028',
          ouverte: true,
          typesDemandeOuverts: ['REINSCRIPTION'],
          niveauxOuverts: [],
          dateOuverture: null,
          dateFermeture: null,
        },
      ]),
    );
    const { comp } = creer();

    expect(comp.portailOuvert()).toBe(false);
  });

  it('change d’année sans perdre l’état des autres campagnes', () => {
    api.campagnes.mockReturnValue(
      of([
        {
          anneeScol: '2026-2027',
          ouverte: false,
          typesDemandeOuverts: ['INSCRIPTION'],
          niveauxOuverts: [],
          dateOuverture: null,
          dateFermeture: null,
        },
        {
          anneeScol: '2027-2028',
          ouverte: true,
          typesDemandeOuverts: ['INSCRIPTION'],
          niveauxOuverts: [],
          dateOuverture: null,
          dateFermeture: null,
        },
      ]),
    );
    const { comp } = creer();

    expect(comp.campagneOuverte()).toBe(true);
    comp.changerAnneeCampagne('2026-2027');
    expect(comp.campagneOuverte()).toBe(false);
    expect(comp.portailOuvert()).toBe(false);
  });

  /**
   * Une campagne neuve n'ouvre que la première inscription : c'est tout ce
   * que le portail public dépose aujourd'hui.
   */
  it('propose la première inscription par défaut sur une campagne neuve', () => {
    const { comp } = creer();
    expect(comp.campagneTypes()).toEqual(['INSCRIPTION']);
  });

  /**
   * Régression : le panneau lisait encore `lieuNaissance`, champ que le
   * dossier n'écrit plus depuis la scission ville/pays. Le `@if` masquait
   * l'absence — la direction ne voyait simplement plus le lieu de naissance.
   */
  it('affiche la ville ET le pays de naissance dans le panneau de détail', () => {
    const { fixture, comp } = creer();

    comp.ouvrirDetail(dossierSoumis as never);
    fixture.detectChanges();

    const texte = fixture.nativeElement.textContent as string;
    expect(texte).toContain('Bamako');
    expect(texte).toContain('Mali');
    expect(texte).toContain('Classe demandée');
  });

  /**
   * La direction valide sur ce qu'elle lit. Consentements, paiement et
   * formule horaire n'étaient affichés NULLE PART : la décision se prenait
   * sur une fraction du dossier.
   */
  it('affiche tout ce que la famille a rempli avant la décision', () => {
    api.detail.mockReturnValue(
      of({
        ...dossierSoumis,
        historique: [],
        responsables: [
          {
            type: 'mere',
            prenom: 'Mariam',
            nom: 'Traoré',
            telephone: '+22370000002',
            email: 'mariam@example.ml',
          },
        ],
        contactsUrgence: [{ nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+22370000010' }],
        personnesAutorisees: [],
        autorisations: {
          vaccinationsAJour: true,
          autorisationDoliprane: true,
          seuilTemperatureDoliprane: 38.5,
          droitImage: false,
          initiationIslamique: null,
          activitesSorties: true,
          retraitParPersonnesAutorisees: true,
          reglementInterieurAccepte: true,
        },
        financier: { modePaiement: 'trimestriel', engagementAccepte: true },
        creche: null,
      }),
    );
    const { fixture, comp } = creer();

    comp.ouvrirDetail(dossierSoumis as never);
    fixture.detectChanges();
    const texte = fixture.nativeElement.textContent as string;

    // Formule horaire en clair, pas le code brut.
    expect(texte).toContain('Demi-journée sans cantine');
    expect(texte).not.toContain('demi_journee_sans_cantine');
    // Coordonnées complètes des parents, courriel compris.
    expect(texte).toContain('mariam@example.ml');
    // Les sept consentements, refus inclus.
    expect(texte).toContain('Droit à l’image');
    expect(texte).toContain('Règlement intérieur accepté');
    expect(texte).toContain('Seuil Doliprane');
    // Paiement.
    expect(texte).toContain('Trimestriel');
    expect(texte).toContain('Engagement signé');
  });

  it('n’affiche les habitudes de crèche que sur un dossier de crèche', () => {
    const { fixture, comp } = creer();

    // dossierSoumis est de catégorie MATERNELLE.
    comp.ouvrirDetail(dossierSoumis as never);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Habitudes de crèche');

    const dossierCreche = { ...dossierSoumis, categorie: 'CRECHE', niveauDemande: 'NIDO' };
    api.detail.mockReturnValue(
      of({
        ...dossierCreche,
        historique: [],
        responsables: [],
        contactsUrgence: [],
        personnesAutorisees: [],
        autorisations: {},
        financier: {},
        creche: { nombreBiberons: '3', couches: 'journee', toilettes: 'accompagne' },
      }),
    );
    comp.ouvrirDetail(dossierCreche as never);
    fixture.detectChanges();

    const texte = fixture.nativeElement.textContent as string;
    expect(texte).toContain('Habitudes de crèche');
    expect(texte).toContain('Nombre de biberons');
    // Les codes deviennent lisibles, et les champs vides restent visibles.
    expect(texte).toContain('Journée');
    expect(texte).toContain('Besoin d’être accompagné');
    expect(texte).toContain('Non renseigné');
  });

  it('refuse de fermer les deux types de demande à la fois', () => {
    const { comp } = creer();

    comp.basculerType('REINSCRIPTION');
    expect(comp.campagneTypes()).toEqual(['INSCRIPTION', 'REINSCRIPTION']);

    comp.basculerType('INSCRIPTION');
    expect(comp.campagneTypes()).toEqual(['REINSCRIPTION']);

    // Fermer le dernier type reviendrait à fermer la campagne sans le dire.
    comp.basculerType('REINSCRIPTION');
    expect(comp.campagneTypes()).toEqual(['REINSCRIPTION']);
    expect(toast.info).toHaveBeenCalled();
  });

  // ── Pièces justificatives ────────────────────────────────────────────

  it('charge le volet pièces à l’ouverture d’un dossier', () => {
    const { comp } = creer();

    comp.ouvrirDetail(dossierSoumis as never);

    expect(api.pieces).toHaveBeenCalledWith('d1');
    expect(comp.pieces()!.complet).toBe(false);
    expect(comp.pieces()!.pieces).toHaveLength(2);
  });

  it('n’empêche pas l’instruction si le volet pièces échoue', () => {
    api.pieces.mockReturnValue(throwError(() => ({ error: {} })));
    const { comp } = creer();

    comp.ouvrirDetail(dossierSoumis as never);

    // Le dossier reste ouvert : la décision doit rester possible.
    expect(comp.detailOuvert()).toBe(true);
    expect(comp.pieces()).toBeNull();
  });

  it('recharge le volet ET la liste après validation — la complétude change l’état', () => {
    api.validerPiece.mockReturnValue(
      of({ message: 'Pièce validée.', complet: true, manquantes: [] }),
    );
    const { comp } = creer();
    comp.ouvrirDetail(dossierSoumis as never);
    api.pieces.mockClear();
    api.lister.mockClear();

    comp.validerPiece(pieceDeposee as never);

    expect(api.validerPiece).toHaveBeenCalledWith('pi2');
    expect(api.pieces).toHaveBeenCalledWith('d1');
    expect(api.lister).toHaveBeenCalled();
  });

  it('refuse d’envoyer un refus sans motif', () => {
    const { comp } = creer();
    comp.ouvrirDetail(dossierSoumis as never);

    comp.refuserPiece(pieceDeposee as never);

    // Le serveur refuserait de toute façon : autant le dire ici.
    expect(api.refuserPiece).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith('Indiquez ce que la famille doit corriger.');
  });

  it('transmet le motif de refus et vide le champ de la pièce concernée', () => {
    api.refuserPiece.mockReturnValue(
      of({ message: 'Pièce refusée.', complet: false, manquantes: ['Photo'] }),
    );
    const { comp } = creer();
    comp.ouvrirDetail(dossierSoumis as never);

    comp.setMotifRefus('pi2', '  Photo trop sombre  ');
    comp.refuserPiece(pieceDeposee as never);

    expect(api.refuserPiece).toHaveBeenCalledWith('pi2', 'Photo trop sombre');
    expect(comp.motifRefus('pi2')).toBe('');
  });

  it('garde les motifs de refus distincts d’une pièce à l’autre', () => {
    const { comp } = creer();

    comp.setMotifRefus('pi1', 'Acte illisible');
    comp.setMotifRefus('pi2', 'Photo floue');

    expect(comp.motifRefus('pi1')).toBe('Acte illisible');
    expect(comp.motifRefus('pi2')).toBe('Photo floue');
  });

  it('n’envoie rien quand aucun scan n’a été choisi', () => {
    const { comp } = creer();
    const champ = { files: [], value: '' } as unknown as HTMLInputElement;

    comp.deposerFichier(pieceAttendue as never, { target: champ } as unknown as Event);

    expect(api.deposerFichier).not.toHaveBeenCalled();
  });

  it('permet de générer le référentiel d’un dossier qui n’en a pas', () => {
    // Cas des dossiers repris de l'ancienne collection : sans ce rattrapage,
    // ils resteraient sans pièces pour toujours.
    api.pieces.mockReturnValue(of(voletPieces({ totalPieces: 0, pieces: [] })));
    api.regenererPieces.mockReturnValue(
      of({ creees: 5, echecs: 0, message: '5 pièce(s) ajoutée(s).' }),
    );
    const { comp } = creer();
    comp.ouvrirDetail(dossierSoumis as never);

    comp.regenererPieces();

    expect(api.regenererPieces).toHaveBeenCalledWith('d1');
    expect(toast.success).toHaveBeenCalledWith('5 pièce(s) ajoutée(s).');
  });

  it('demande une URL signée à chaque ouverture de document', () => {
    const ouvrir = jest.spyOn(window, 'open').mockImplementation(() => null);
    api.urlFichier.mockReturnValue(
      of({ url: 'https://minio/signe', expireDansSecondes: 300, nomOriginal: 'photo.jpg' }),
    );
    const { comp } = creer();

    comp.ouvrirFichier(pieceDeposee as never, 0);

    expect(api.urlFichier).toHaveBeenCalledWith('pi2', 0);
    expect(ouvrir).toHaveBeenCalledWith('https://minio/signe', '_blank', 'noopener');
    ouvrir.mockRestore();
  });

  // ── Relances ─────────────────────────────────────────────────────────

  const ligneRelance = {
    dossierId: 'd1',
    numeroDossier: 'INS-2026-00001',
    enfant: 'Awa Coulibaly',
    niveauDemande: 'PS',
    typeDemande: 'INSCRIPTION',
    statut: 'PIECES_MANQUANTES',
    anneeScol: '2026-2027',
    ancienneteJours: 21,
    derniereRelanceLe: null,
    nombreRelances: 0,
    complet: false,
    manquantes: ["Extrait d'acte de naissance"],
    totalPieces: 2,
    validees: 1,
  };

  it('charge la liste de relance sur l’année active', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();

    comp.ouvrirRelances();

    expect(api.relances).toHaveBeenCalledWith('2026-2027');
    expect(comp.relances()).toHaveLength(1);
    expect(comp.relancesOuvertes()).toBe(true);
  });

  it('refuse une relance sans sélection', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();
    comp.ouvrirRelances();

    comp.envoyerRelances();

    expect(api.marquerRelance).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalled();
  });

  it('bascule la sélection et relance les dossiers retenus', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    api.marquerRelance.mockReturnValue(
      of({ relances: 1, le: '2026-08-16', message: '1 dossier(s) marqué(s).' }),
    );
    const { comp } = creer();
    comp.ouvrirRelances();

    comp.basculerRelance('d1');
    expect(comp.relanceSelectionnee('d1')).toBe(true);

    comp.envoyerRelances();
    expect(api.marquerRelance).toHaveBeenCalledWith(['d1']);
    // La liste est relue et la sélection remise à zéro : relancer deux fois
    // de suite le même foyer par simple double-clic n'a pas de sens.
    expect(comp.relanceSelectionnee('d1')).toBe(false);
    expect(api.relances).toHaveBeenCalledTimes(2);
  });

  it('désélectionne un dossier au second clic', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();
    comp.ouvrirRelances();

    comp.basculerRelance('d1');
    comp.basculerRelance('d1');

    expect(comp.relanceSelectionnee('d1')).toBe(false);
  });

  it('inverse la sélection globale au second appel', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();
    comp.ouvrirRelances();

    comp.toutSelectionner();
    expect(comp.relanceSelectionnee('d1')).toBe(true);

    comp.toutSelectionner();
    expect(comp.relanceSelectionnee('d1')).toBe(false);
  });

  // ── Entretien de présentation ──────────────────────────────────────

  /**
   * Seule porte d'entrée des consentements depuis qu'ils ont quitté la fiche
   * en ligne, et prérequis bloquant de l'inscription.
   */
  describe('entretien de présentation', () => {
    it('part de cases toutes décochées, sans consentement présumé', () => {
      const { comp } = creer();

      comp.ouvrirDetail(dossierSoumis as never);

      // La fiche en ligne pré-cochait le droit à l'image : un accord jamais
      // donné, et le point le plus attaquable du dossier ARTCI.
      expect(comp.caseEntretien('droitImage')).toBe(false);
      expect(comp.caseEntretien('reglementInterieurAccepte')).toBe(false);
      expect(comp.entretien().modePaiement).toBe('mensuel');
    });

    it('transmet les cases cochées et le signataire', () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'Entretien enregistré.' }));
      const { comp } = creer();
      comp.ouvrirDetail(dossierSoumis as never);

      comp.basculerCaseEntretien('vaccinationsAJour', true);
      comp.basculerCaseEntretien('droitImage', true);
      comp.changerModePaiement('annuel');
      comp.signataire.set('Mariam Traoré');
      comp.enregistrerEntretien();

      expect(api.enregistrerEntretien).toHaveBeenCalledWith(
        'd1',
        expect.objectContaining({
          vaccinationsAJour: true,
          droitImage: true,
          // Non cochée : refusée, pas oubliée.
          initiationIslamique: false,
          modePaiement: 'annuel',
          signataireNom: 'Mariam Traoré',
        }),
      );
    });

    it('n’envoie pas de signataire vide', () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok' }));
      const { comp } = creer();
      comp.ouvrirDetail(dossierSoumis as never);

      comp.enregistrerEntretien();

      const envoye = api.enregistrerEntretien.mock.calls[0][1] as Record<string, unknown>;
      expect(envoye.signataireNom).toBeUndefined();
    });

    it('reflète un entretien déjà mené à l’ouverture du dossier', () => {
      api.detail.mockReturnValue(
        of({
          ...dossierSoumis,
          historique: [],
          responsables: [],
          contactsUrgence: [],
          personnesAutorisees: [],
          autorisations: { droitImage: true, vaccinationsAJour: true },
          financier: { modePaiement: 'trimestriel', engagementAccepte: true },
          creche: null,
          entretien: {
            faitLe: '2026-08-18T09:00:00.000Z',
            faitPar: 'bintou@ladoniso.ml',
            signataireNom: 'Adama Coulibaly',
          },
        }),
      );
      const { fixture, comp } = creer();

      comp.ouvrirDetail(dossierSoumis as never);
      fixture.detectChanges();

      expect(comp.caseEntretien('droitImage')).toBe(true);
      expect(comp.entretien().modePaiement).toBe('trimestriel');
      expect(comp.signataire()).toBe('Adama Coulibaly');
      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('bintou@ladoniso.ml');
      expect(texte).toContain('Adama Coulibaly');
    });

    /**
     * L'entretien n'a pas de dérogation, contrairement aux pièces : le refus
     * doit renvoyer la direction vers le volet, pas vers une impasse.
     */
    it('renvoie vers le volet quand l’inscription est refusée faute d’entretien', () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: {
            code: 'ENTRETIEN_REQUIS',
            message: 'L’entretien de présentation n’a pas été enregistré.',
          },
        })),
      );
      const { comp } = creer();

      comp.inscrire(dossierAccepte as never);

      // Pas de panneau de dérogation : il n'y en a pas pour l'entretien.
      expect(comp.blocageCompletude()).toBeNull();
      expect(comp.detailOuvert()).toBe(true);
      expect(toast.error).toHaveBeenCalledWith(
        'L’entretien de présentation n’a pas été enregistré.',
      );
    });
  });

  // ── Dossier incomplet : dérogation ─────────────────────────────────

  /**
   * Le serveur refuse d'inscrire un dossier incomplet. Ce n'est pas une
   * impasse mais une décision : l'écran doit la présenter, pas se contenter
   * d'un message d'erreur sans suite.
   */
  describe('dérogation sur dossier incomplet', () => {
    const refusIncomplet = throwError(() => ({
      error: {
        code: 'DOSSIER_INCOMPLET',
        manquantes: ["Extrait d'acte de naissance", 'Carnet de vaccination'],
        message: 'Dossier incomplet : …',
      },
    }));

    it('présente les pièces manquantes au lieu d’un simple message d’erreur', () => {
      api.inscrire.mockReturnValue(refusIncomplet);
      const { fixture, comp } = creer();

      comp.inscrire(dossierAccepte as never);
      fixture.detectChanges();

      expect(toast.error).not.toHaveBeenCalled();
      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('Dossier incomplet');
      expect(texte).toContain("Extrait d'acte de naissance");
      expect(texte).toContain('Carnet de vaccination');
    });

    it('n’envoie la dérogation qu’au second geste', () => {
      api.inscrire.mockReturnValue(refusIncomplet);
      const { comp } = creer();

      comp.inscrire(dossierAccepte as never);
      // Premier appel : jamais de dérogation.
      expect(api.inscrire).toHaveBeenCalledWith('d2', undefined, undefined, undefined);

      api.inscrire.mockReturnValue(
        of({
          message: 'ok',
          eleveId: 'e1',
          sectionId: 's1',
          sectionNom: 'PS A',
          niveauDemande: 'PS',
          comptesParents: [],
        }),
      );
      comp.inscrireMalgreIncompletude();

      expect(api.inscrire).toHaveBeenLastCalledWith('d2', undefined, undefined, true);
      expect(comp.blocageCompletude()).toBeNull();
    });

    it('renonce sans rien envoyer quand la direction préfère réclamer les pièces', () => {
      api.inscrire.mockReturnValue(refusIncomplet);
      const { comp } = creer();
      comp.inscrire(dossierAccepte as never);
      api.inscrire.mockClear();

      comp.abandonnerDerogation();

      expect(comp.blocageCompletude()).toBeNull();
      expect(api.inscrire).not.toHaveBeenCalled();
    });

    /**
     * Les autres refus métier (classe pleine, aucune classe du niveau) ne
     * sont pas des dérogations possibles : ils restent des messages.
     */
    it('laisse les autres refus en message', () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { message: 'La classe "PS A" est complète (25 élèves max).' },
        })),
      );
      const { comp } = creer();

      comp.inscrire(dossierAccepte as never);

      expect(comp.blocageCompletude()).toBeNull();
      expect(toast.error).toHaveBeenCalledWith('La classe "PS A" est complète (25 élèves max).');
    });
  });

  // ── Information de la famille ──────────────────────────────────────

  /**
   * La direction doit voir l'écart entre « décidé » et « transmis ». Un envoi
   * échoué affiché comme un succès enverrait la directrice attendre un rappel
   * de la famille qui n'a jamais rien reçu.
   */
  describe('information de la famille', () => {
    it('montre ce qui est parti, et à qui', () => {
      api.detail.mockReturnValue(
        of({
          ...dossierSoumis,
          historique: [],
          responsables: [],
          contactsUrgence: [],
          personnesAutorisees: [],
          autorisations: {},
          financier: {},
          creche: null,
          notificationsFamille: [
            {
              moment: 'REFUSE',
              canal: 'email',
              destinataire: 'adama@example.ml',
              succes: true,
              erreur: null,
              le: '2026-08-17T10:00:00.000Z',
            },
          ],
        }),
      );
      const { fixture, comp } = creer();

      comp.ouvrirDetail(dossierSoumis as never);
      fixture.detectChanges();

      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('Refus transmis');
      expect(texte).toContain('adama@example.ml');
    });

    it('affiche un envoi échoué comme un échec, avec sa cause', () => {
      api.detail.mockReturnValue(
        of({
          ...dossierSoumis,
          historique: [],
          responsables: [],
          contactsUrgence: [],
          personnesAutorisees: [],
          autorisations: {},
          financier: {},
          creche: null,
          notificationsFamille: [
            {
              moment: 'ACCEPTE',
              canal: 'email',
              destinataire: null,
              succes: false,
              erreur: 'Aucune adresse e-mail au dossier.',
              le: '2026-08-17T10:00:00.000Z',
            },
          ],
        }),
      );
      const { fixture, comp } = creer();

      comp.ouvrirDetail(dossierSoumis as never);
      fixture.detectChanges();

      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('non transmis');
      expect(texte).toContain('Aucune adresse e-mail au dossier.');
    });

    it('dit clairement quand rien n’est encore parti', () => {
      const { fixture, comp } = creer();

      // Le mock par défaut ne porte aucune trace.
      comp.ouvrirDetail(dossierSoumis as never);
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).toContain(
        "La famille n'a encore été informée de rien",
      );
    });
  });

  // ── Accès famille ouverts à l'inscription ──────────────────────────

  /**
   * Le mot de passe provisoire ne transite qu'une fois et n'est stocké nulle
   * part. S'il ne s'affiche pas, il est perdu et la famille reste dehors :
   * c'est une panne silencieuse, donc elle se teste.
   */
  describe('accès des parents', () => {
    const reponseInscription = {
      message: 'Dossier inscrit en PS A',
      eleveId: 'e1',
      sectionId: 's1',
      sectionNom: 'PS A',
      niveauDemande: 'PS',
      comptesParents: [
        {
          nomComplet: 'Adama Coulibaly',
          email: 'adama@example.ml',
          statut: 'CREE',
          motDePasseTemporaire: 'Kfrb7Mzq4Xtn',
        },
        { nomComplet: 'Mariam Traoré', email: 'mariam@example.ml', statut: 'RATTACHE' },
      ],
    };

    it('affiche l’identifiant et le mot de passe provisoire après inscription', () => {
      api.inscrire.mockReturnValue(of(reponseInscription));
      const { fixture, comp } = creer();

      comp.inscrire(dossierAccepte as never);
      fixture.detectChanges();

      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('adama@example.ml');
      expect(texte).toContain('Kfrb7Mzq4Xtn');
      // L'avertissement doit accompagner tout identifiant affiché.
      expect(texte).toContain("ne s'afficheront plus");
    });

    it('n’annonce pas de nouveau mot de passe pour un compte rattaché', () => {
      api.inscrire.mockReturnValue(
        of({ ...reponseInscription, comptesParents: [reponseInscription.comptesParents[1]] }),
      );
      const { fixture, comp } = creer();

      comp.inscrire(dossierAccepte as never);
      fixture.detectChanges();

      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('Compte existant rattaché');
      expect(comp.aDesIdentifiants()).toBe(false);
      // Rien à noter : pas d'avertissement anxiogène.
      expect(texte).not.toContain("ne s'afficheront plus");
    });

    it('ne se referme que sur le geste explicite de la direction', () => {
      api.inscrire.mockReturnValue(of(reponseInscription));
      const { comp } = creer();
      comp.inscrire(dossierAccepte as never);

      expect(comp.comptesOuverts()).toHaveLength(2);

      comp.fermerComptes();

      expect(comp.comptesOuverts()).toHaveLength(0);
    });

    /**
     * Sans adresse au dossier, l'enfant est inscrit quand même : l'écran doit
     * dire que l'accès reste à ouvrir, pas rester muet.
     */
    it('signale qu’aucun compte n’a pu être ouvert', () => {
      api.inscrire.mockReturnValue(
        of({
          ...reponseInscription,
          comptesParents: [
            {
              nomComplet: 'Adama Coulibaly',
              email: null,
              statut: 'IGNORE',
              motif: 'Aucune adresse e-mail au dossier.',
            },
          ],
        }),
      );
      const { fixture, comp } = creer();

      comp.inscrire(dossierAccepte as never);
      fixture.detectChanges();

      const texte = fixture.nativeElement.textContent as string;
      expect(texte).toContain('Aucun compte');
      expect(texte).toContain('Aucune adresse e-mail au dossier.');
    });

    it('ne laisse pas les identifiants derrière le panneau d’instruction', () => {
      api.inscrire.mockReturnValue(of(reponseInscription));
      const { comp } = creer();
      comp.ouvrirDetail(dossierAccepte as never);

      comp.inscrire(dossierAccepte as never);

      expect(comp.detailOuvert()).toBe(false);
      expect(comp.comptesOuverts()).toHaveLength(2);
    });
  });

  // ── Vue tableau ────────────────────────────────────────────────────

  /**
   * Un dépôt VAUT transition. Ces tests tiennent la seule chose qui rend le
   * geste sûr : la colonne d'arrivée est un statut réel, et le serveur n'est
   * appelé que pour un passage qu'il accepte.
   */
  describe('vue tableau', () => {
    /** Événement CDK réduit à ce que `deposer` lit réellement. */
    function depot(dossier: unknown, cible: string) {
      return { container: { data: cible }, item: { data: dossier } } as never;
    }

    it('range chaque dossier dans la colonne de son statut', () => {
      const { comp } = creer();

      const colonnes = comp.colonnes();
      const parCode = Object.fromEntries(colonnes.map((c) => [c.code, c.dossiers.length]));

      // Une colonne par statut déclaré, pas un regroupement.
      expect(colonnes).toHaveLength(comp.statuts.length);
      expect(parCode['SOUMIS']).toBe(1);
      expect(parCode['ACCEPTE_SOUS_RESERVE_PAIEMENT']).toBe(1);
      expect(parCode['REFUSE']).toBe(0);
    });

    it('n’offre pas « Inscrit » comme case où déposer', () => {
      const { comp } = creer();

      // Le serveur refuse ce passage par la voie des statuts : proposer le
      // geste reviendrait à promettre une erreur.
      expect(comp.peutRecevoir('INSCRIT')).toBe(false);
      expect(comp.peutRecevoir('EN_INSTRUCTION')).toBe(true);
    });

    it('refuse un dépôt que la table serveur n’autorise pas', () => {
      const { comp } = creer();

      // SOUMIS ne peut pas sauter directement à l'acceptation.
      comp.deposer(depot(dossierSoumis, 'ACCEPTE_SOUS_RESERVE_PAIEMENT'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalled();
    });

    it('éteint les colonnes interdites pendant le glissement', () => {
      const { comp } = creer();
      comp.carteSaisie.set(dossierSoumis as never);

      expect(comp.depotAutorise('EN_INSTRUCTION')()).toBe(true);
      expect(comp.depotAutorise('ACCEPTE_SOUS_RESERVE_PAIEMENT')()).toBe(false);
      expect(comp.depotAutorise('INSCRIT')()).toBe(false);
    });

    it('applique directement une transition qui n’a rien à motiver', () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'EN_INSTRUCTION' }));
      const { comp } = creer();

      comp.deposer(depot(dossierSoumis, 'EN_INSTRUCTION'));

      expect(api.changerStatut).toHaveBeenCalledWith('d1', 'EN_INSTRUCTION', undefined);
    });

    /**
     * Le cœur du garde-fou : refuser un enfant ou réclamer une pièce part
     * chez la famille. Le geste ouvre le dossier pour que la direction écrive
     * ce qu'elle lira — il ne décide pas tout seul.
     */
    it('ouvre le dossier au lieu de refuser d’un geste de souris', () => {
      const { comp } = creer();

      comp.deposer(depot(dossierSoumis, 'PIECES_MANQUANTES'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(comp.detailOuvert()).toBe(true);
      expect(comp.cibleProposee()).toBe('PIECES_MANQUANTES');
    });

    /**
     * `ANNULE` est terminal : aucune transition n'en repart. Une carte lâchée
     * trop tôt ne doit pas pouvoir clore un dossier sans un clic explicite.
     */
    it('ne clôt pas un dossier sans passer par le panneau', () => {
      const { comp } = creer();

      comp.deposer(depot(dossierSoumis, 'ANNULE'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(comp.cibleProposee()).toBe('ANNULE');
    });

    it('oublie la cible visée dès que le panneau se ferme', () => {
      const { comp } = creer();
      comp.deposer(depot(dossierSoumis, 'PIECES_MANQUANTES'));

      comp.fermerDetail();

      expect(comp.cibleProposee()).toBeNull();
    });

    it('ne fait rien quand la carte retombe dans sa propre colonne', () => {
      const { comp } = creer();

      comp.deposer(depot(dossierSoumis, 'SOUMIS'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(toast.info).not.toHaveBeenCalled();
    });
  });
});
