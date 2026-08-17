import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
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
    api.detail.mockReturnValue(of({ ...dossierSoumis, historique: [] }));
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
});
