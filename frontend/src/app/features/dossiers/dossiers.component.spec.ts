import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { DossiersComponent } from './dossiers.component';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { AuthService } from '../../core/auth/auth.service';
import { InvitationsApiService } from '../../core/services/invitations-api.service';

describe('DossiersComponent', () => {
  let invitationsApi: { campaignCommunication: jest.Mock; sendCampaignEmail: jest.Mock };
  // Les actions conséquentes passent par une modale ; les tests qui ne la
  // visent pas répondent « oui » pour continuer d'observer l'action.
  let confirmSvc: { confirm: jest.Mock };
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
    relancerPaiements: jest.fn(),
    regenererPieces: jest.fn(),
    enregistrerEntretien: jest.fn(),
    supprimer: jest.fn(),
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
        // La liste NAVIGUE vers la page d'instruction : sans cette route,
        // le routeur de test lève au lieu de laisser passer.
        provideRouter([{ path: 'inscriptions/:id', children: [] }]),
        { provide: DossiersApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        {
          provide: ConfirmService,
          useValue: (confirmSvc = { confirm: jest.fn().mockResolvedValue(true) }),
        },
        { provide: AnneeScolaireActiveService, useValue: anneeActive },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleId: 'ecole-1', ecoleSlug: 'ecole-a' }) },
        },
        {
          provide: InvitationsApiService,
          useValue: (invitationsApi = {
            campaignCommunication: jest.fn().mockReturnValue(
              of({
                success: true,
                code: 'ECOLE-2026',
                token: 'tok-grp-123',
                registrationUrl: 'http://localhost:4200/invitation/ecole-a?code=ECOLE-2026',
                familyUrl: 'http://localhost:4200/login/ecole-a?audience=family',
                anneeScol: '2027-2028',
                typesDemande: ['INSCRIPTION', 'REINSCRIPTION'],
                mailStatus: { available: true },
                whatsappMessage: '📢 Inscriptions ouvertes...',
                schoolName: 'École A',
                schoolSlug: 'ecole-a',
              }),
            ),
            sendCampaignEmail: jest.fn().mockReturnValue(
              of({
                success: true,
                message: 'Invitation envoyée',
                accessUrl: 'http://localhost:4200/invitation/ecole-a?token=tok-123',
                emailSent: true,
                invitation: { id: 'inv1', email: 'parent@example.com', status: 'PENDING' },
              }),
            ),
          }),
        },
      ],
    }).compileComponents();
  });

  it('conserve l’année du tableau de bord et distingue les trois dossiers COSSEF', async () => {
    await TestBed.inject(Router).navigateByUrl('/?suivi=ouverts&anneeScol=2026-2027');
    api.campagnes.mockReturnValue(of([{ anneeScol: '2027-2028', ouverte: true }]));
    api.lister.mockReturnValue(of({
      total: 4,
      compteurs: { EN_INSTRUCTION: 1, PIECES_MANQUANTES: 1, LISTE_ATTENTE: 1, INSCRIT: 1 },
      items: ['EN_INSTRUCTION', 'PIECES_MANQUANTES', 'LISTE_ATTENTE', 'INSCRIT'].map(
        (statut, i) => ({ ...dossierSoumis, _id: String(i), statut }),
      ),
    }));
    const { comp } = creer();
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: '2026-2027' });
    expect(comp.suivi().map((g) => g.nombre)).toEqual([3, 2, 1]);
    expect(comp.dossiersAffiches()).toHaveLength(3);
    comp.filtreStatut.set('A_TRAITER');
    expect(comp.dossiersAffiches().map((d) => d.statut)).toEqual(['EN_INSTRUCTION', 'PIECES_MANQUANTES']);
    comp.filtreStatut.set('LISTE_ATTENTE');
    expect(comp.dossiersAffiches().map((d) => d.statut)).toEqual(['LISTE_ATTENTE']);
  });

  it('actualise les boutons de suivi et les lignes lors du choix des réinscriptions', () => {
    const { comp, fixture } = creer();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const type = page.querySelector<HTMLOptionElement>('option[value="REINSCRIPTION"]')!
      .closest('select')!;
    const attente = page.querySelector<HTMLButtonElement>('.dos-suivi [data-statut="LISTE_ATTENTE"]')!;
    api.lister.mockReturnValue(of({
      total: 1,
      compteurs: { LISTE_ATTENTE: 1 },
      items: [{ ...dossierSoumis, typeDemande: 'REINSCRIPTION', statut: 'LISTE_ATTENTE' }],
    }));
    type.value = 'REINSCRIPTION';
    type.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(api.lister).toHaveBeenLastCalledWith({
      anneeScol: '2026-2027', typeDemande: 'REINSCRIPTION',
    });
    expect(attente.querySelector('strong')?.textContent).toBe('1');
    attente.click();
    fixture.detectChanges();
    expect(attente.getAttribute('aria-pressed')).toBe('true');
    expect(comp.dossiersAffiches().map((d) => d.typeDemande)).toEqual(['REINSCRIPTION']);
    expect(comp.aTraiter()).toBe(0);
  });

  it('charge les dossiers de l’année active de l’école', () => {
    const { comp } = creer();

    expect(api.lister).toHaveBeenCalledWith({ anneeScol: '2026-2027' });
    expect(comp.dossiers()).toHaveLength(2);
  });

  it('affiche les dossiers de la campagne ouverte même si l’année active est différente', () => {
    api.campagnes.mockReturnValue(of([{ anneeScol: '2027-2028', ouverte: true }]));
    const { comp } = creer();
    expect(comp.anneeActiveEcole()).toBe('2026-2027');
    expect(comp.anneeScol()).toBe('2027-2028');
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: '2027-2028' });
    expect(api.lister).not.toHaveBeenCalledWith({ anneeScol: '2026-2027' });
  });

  it('préserve le filtre choisi lors d’une actualisation et permet de revenir à la campagne', () => {
    api.campagnes.mockReturnValue(of([{ anneeScol: '2027-2028', ouverte: true }]));
    const { comp } = creer();
    comp.changerAnneeDossiers('2026-2027');
    comp.chargerCampagnes();
    expect(comp.anneeScol()).toBe('2026-2027');
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: '2026-2027' });
    comp.afficherCampagneActive();
    expect(comp.anneeScol()).toBe('2027-2028');
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: '2027-2028' });
  });

  it('permet toutes les années sans étendre les relances de paiement', async () => {
    const { comp } = creer();
    comp.changerAnneeDossiers('');
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: undefined });
    await comp.relancerPaiements();
    expect(api.relancerPaiements).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Sélectionnez une année'));
    comp.chargerCampagnes();
    expect(comp.anneeScol()).toBe('');
  });

  it('charge les dossiers malgré une indisponibilité de la configuration de campagne', () => {
    api.campagnes.mockReturnValue(throwError(() => new Error('indisponible')));
    const { comp } = creer();
    expect(comp.campagnesErreur()).toBe(true);
    expect(api.lister).toHaveBeenLastCalledWith({ anneeScol: '2026-2027' });
    expect(comp.dossiers()).toHaveLength(2);
  });

  it('ne choisit pas une campagne dont la date d’ouverture est future', () => {
    api.campagnes.mockReturnValue(
      of([{ anneeScol: '2027-2028', ouverte: true, dateOuverture: '2099-01-01T00:00:00Z' }]),
    );
    const { comp } = creer();
    expect(comp.anneeScol()).toBe('2026-2027');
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

  it('affiche la naissance sur sa propre ligne de carte mobile', () => {
    const { fixture } = creer();
    fixture.detectChanges();

    const naissance = fixture.nativeElement.querySelector<HTMLTableCellElement>(
      'td[data-label="Naissance"]',
    );

    expect(naissance?.textContent).toContain('12-04-2023');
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

  it('relaie le refus du serveur au lieu d’un message générique', async () => {
    api.changerStatut.mockReturnValue(
      throwError(() => ({
        error: {
          message: 'Transition interdite : un dossier REFUSE ne peut pas passer à EN_INSTRUCTION.',
        },
      })),
    );
    const { comp } = creer();

    await comp.changerStatut(dossierSoumis as never, 'EN_INSTRUCTION');

    expect(toast.error).toHaveBeenCalledWith(
      'Transition interdite : un dossier REFUSE ne peut pas passer à EN_INSTRUCTION.',
    );
  });

  // ── Campagne ─────────────────────────────────────────────────────────

  it('sélectionne l’année active en l’absence de campagne', () => {
    const { comp } = creer();
    expect(comp.anneeCampagne()).toBe('2026-2027');
    expect(comp.anneesCampagne()).toEqual(['2026-2027', '2027-2028', '2028-2029']);
  });

  it('répercute la bascule vers une année antérieure et conserve les réglages de la suivante', async () => {
    api.campagnes.mockReturnValue(
      of([
        {
          anneeScol: '2027-2028',
          ouverte: true,
          typesDemandeOuverts: ['REINSCRIPTION'],
          fraisInscription: { REINSCRIPTION: 25000 },
        },
      ]),
    );
    api.definirCampagne.mockReturnValue(of({ anneeScol: '2026-2027', ouverte: true }));
    const { comp } = creer();
    comp.changerAnneeDossiers('2027-2028');
    comp.changerAnneeCampagne('2026-2027');
    comp.campagneOuverte.set(true);
    await comp.enregistrerCampagne();
    expect(comp.anneeScol()).toBe('2026-2027');
    expect(comp.campagneActive()?.anneeScol).toBe('2026-2027');
    comp.changerAnneeCampagne('2027-2028');
    expect(comp.campagneOuverte()).toBe(false);
    expect(comp.fraisReinscription()).toBe(25000);
    expect(comp.campagneAccessible()).toBe(false);
  });

  it('affiche la dernière année explicitement ouverte en cas de doublon historique', () => {
    api.campagnes.mockReturnValue(
      of([
        { anneeScol: '2027-2028', ouverte: true, updatedAt: '2026-12-11' },
        { anneeScol: '2026-2027', ouverte: true, updatedAt: '2026-12-16' },
      ]),
    );
    const { comp } = creer();
    expect(comp.anneeCampagne()).toBe('2026-2027');
    expect(comp.anneeScol()).toBe('2026-2027');
  });

  it('permet une campagne CP1 et CP2 sans ouvrir le CP unique', async () => {
    api.definirCampagne.mockReturnValue(of({ anneeScol: '2026-2027', ouverte: true }));
    const { comp } = creer();
    comp.changerNiveauCampagne('CP1', true);
    comp.changerNiveauCampagne('CP2', true);
    await comp.enregistrerCampagne();
    const selection = api.definirCampagne.mock.calls.at(-1)?.[0].niveauxOuverts;
    expect(selection).toEqual(expect.arrayContaining(['CP1','CP2']));
    expect(selection).not.toContain('CP');
  });

  it('permet de fermer sans écraser les niveaux indisponibles', async () => {
    api.definirCampagne.mockReturnValue(of({ anneeScol: '2026-2027', ouverte: false }));
    const { comp } = creer();
    comp.campagneOuverte.set(false);
    comp.campagneNiveaux.set([]);
    await comp.enregistrerCampagne();
    const patch = api.definirCampagne.mock.calls.at(-1)?.[0];
    expect(patch.ouverte).toBe(false);
    expect(patch).not.toHaveProperty('niveauxOuverts');
  });

  it('ouvre la campagne sur l’année choisie', async () => {
    api.definirCampagne.mockReturnValue(of({ anneeScol: '2027-2028', ouverte: true }));
    const { comp } = creer();

    comp.changerAnneeCampagne('2027-2028');
    comp.campagneOuverte.set(true);
    await comp.enregistrerCampagne();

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
   * Fermer les deux types reviendrait à fermer la campagne sans le dire :
   * le portail refuserait tout dépôt en s'affichant « ouvert ».
   */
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

  /**
   * Le cadre de route porte `isolation: isolate` : une surcouche en
   * `position: fixed` y reste enfermée et passe sous le bandeau. Le panneau
   * doit donc être un <dialog> réellement ouvert, pas un simple bloc affiché.
   */
  it('ouvre le panneau de relance dans un <dialog>, hors du cadre de route', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { fixture, comp } = creer();
    fixture.detectChanges();

    const dialogue: HTMLDialogElement = fixture.nativeElement.querySelector('dialog.dos-dialogue');
    expect(dialogue).toBeTruthy();
    expect(dialogue.open).toBe(false);

    comp.ouvrirRelances();
    fixture.detectChanges();

    expect(dialogue.open).toBe(true);
    expect(dialogue.textContent).toContain('Pièces manquantes');

    comp.fermerRelances();
    fixture.detectChanges();

    expect(dialogue.open).toBe(false);
    expect(comp.relancesOuvertes()).toBe(false);
  });

  it('charge la liste de relance sur l’année active', () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();

    comp.ouvrirRelances();

    expect(api.relances).toHaveBeenCalledWith('2026-2027');
    expect(comp.relances()).toHaveLength(1);
    expect(comp.relancesOuvertes()).toBe(true);
  });

  it('refuse une relance sans sélection', async () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    const { comp } = creer();
    comp.ouvrirRelances();

    await comp.envoyerRelances();

    expect(api.marquerRelance).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalled();
  });

  it('bascule la sélection et relance les dossiers retenus', async () => {
    api.relances.mockReturnValue(of({ total: 1, items: [ligneRelance] }));
    api.marquerRelance.mockReturnValue(
      of({ relances: 1, le: '2026-08-16', message: '1 dossier(s) marqué(s).' }),
    );
    const { comp } = creer();
    comp.ouvrirRelances();

    comp.basculerRelance('d1');
    expect(comp.relanceSelectionnee('d1')).toBe(true);

    await comp.envoyerRelances();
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

    it('applique directement une transition qui n’a rien à motiver', async () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'EN_INSTRUCTION' }));
      const { comp } = creer();

      await comp.deposer(depot(dossierSoumis, 'EN_INSTRUCTION'));

      // Sans motif : le geste vaut la décision, il n'y a rien à écrire.
      expect(api.changerStatut).toHaveBeenCalledWith('d1', 'EN_INSTRUCTION');
    });

    /**
     * Le cœur du garde-fou : refuser un enfant ou réclamer une pièce part
     * chez la famille. Le geste emmène sur la page du dossier pour que la
     * direction écrive ce qu'elle lira — il ne décide pas tout seul.
     */
    it('emmène sur le dossier au lieu de refuser d’un geste de souris', () => {
      const { comp } = creer();
      const naviguer = jest.spyOn(TestBed.inject(Router), 'navigate');

      comp.deposer(depot(dossierSoumis, 'PIECES_MANQUANTES'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      // La cible visée voyage en paramètre : la direction n'a pas à
      // retrouver le bouton qu'elle venait de viser.
      expect(naviguer).toHaveBeenCalledWith(['/inscriptions', 'd1'], {
        queryParams: { cible: 'PIECES_MANQUANTES' },
      });
    });

    /**
     * `ANNULE` est terminal : aucune transition n'en repart. Une carte lâchée
     * trop tôt ne doit pas pouvoir clore un dossier sans un clic explicite.
     */
    it('ne clôt pas un dossier d’un simple geste', () => {
      const { comp } = creer();
      const naviguer = jest.spyOn(TestBed.inject(Router), 'navigate');

      comp.deposer(depot(dossierSoumis, 'ANNULE'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(naviguer).toHaveBeenCalledWith(['/inscriptions', 'd1'], {
        queryParams: { cible: 'ANNULE' },
      });
    });

    it('ne fait rien quand la carte retombe dans sa propre colonne', () => {
      const { comp } = creer();

      comp.deposer(depot(dossierSoumis, 'SOUMIS'));

      expect(api.changerStatut).not.toHaveBeenCalled();
      expect(toast.info).not.toHaveBeenCalled();
    });
  });

  describe('invitation d’un parent', () => {
    it('envoie un courriel après confirmation et permet de copier le lien', async () => {
      const { comp } = creer();
      comp.ouvrirModalInvitation();
      expect(comp.invitationOuverte()).toBe(true);
      expect(comp.communication()?.anneeScol).toBe('2027-2028');

      comp.invitationEmail.set('parent@example.com');
      comp.invitationPrenom.set('Aminata');
      comp.invitationNom.set('Touré');

      await comp.genererInvitation();

      expect(comp.invitationGeneree()).toEqual({
        url: 'http://localhost:4200/invitation/ecole-a?token=tok-123',
      });
      expect(toast.success).toHaveBeenCalled();
    });

    it('permet de copier et de personnaliser le message WhatsApp du groupe', async () => {
      const { comp } = creer();
      comp.ouvrirModalInvitation();

      Object.assign(navigator, {
        clipboard: {
          writeText: jest.fn().mockResolvedValue(undefined),
        },
      });

      expect(comp.messageWhatsappPersonnalise()).toBe('📢 Inscriptions ouvertes...');

      comp.messageWhatsappPersonnalise.set('Message sur mesure pour la rentrée');
      comp.copierMessageWhatsapp();
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        'Message sur mesure pour la rentrée',
      );

      comp.reinitialiserMessageWhatsapp();
      expect(comp.messageWhatsappPersonnalise()).toBe('📢 Inscriptions ouvertes...');
    });
  });

  it("dit pourquoi le code d'accès manque au lieu d'un écran vide", () => {
    // Le serveur refuse de fabriquer un lien qui pointerait sur « localhost » ;
    // ce refus doit arriver jusqu'à la direction, sinon elle voit un blanc.
    const fixture = TestBed.createComponent(DossiersComponent);
    fixture.detectChanges();
    invitationsApi.campaignCommunication.mockReturnValue(
      throwError(() => ({
        error: {
          message:
            "Lien d'invitation indisponible : la variable APP_URL n'est pas configurée sur le serveur.",
        },
      })),
    );

    fixture.componentInstance.chargerCodeGroupeWhatsapp();

    expect(fixture.componentInstance.erreurCodeGroupe()).toContain('APP_URL');
    expect(fixture.componentInstance.communication()).toBeNull();
  });

  describe('confirmation des actions conséquentes', () => {
    it('n’enregistre aucune décision si la modale est annulée', async () => {
      confirmSvc.confirm.mockResolvedValue(false);
      const { comp } = creer();

      await comp.changerStatut(dossierSoumis as never, 'EN_INSTRUCTION');

      expect(api.changerStatut).not.toHaveBeenCalled();
    });

    it('n’enregistre pas la campagne si la modale est annulée', async () => {
      confirmSvc.confirm.mockResolvedValue(false);
      const { comp } = creer();

      await comp.enregistrerCampagne();

      expect(api.definirCampagne).not.toHaveBeenCalled();
    });

    it('ne relance aucune famille si la modale est annulée', async () => {
      confirmSvc.confirm.mockResolvedValue(false);
      const { comp } = creer();

      await comp.relancerPaiements();

      expect(api.relancerPaiements).not.toHaveBeenCalled();
    });

    it('annonce la conséquence de la décision, pas seulement la question', async () => {
      const { comp } = creer();

      await comp.changerStatut(dossierSoumis as never, 'ACCEPTE_SOUS_RESERVE_PAIEMENT');

      // Ce qui retient la main, c'est de lire ce qui part chez la famille.
      expect(confirmSvc.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.arrayContaining([expect.stringContaining('courriel d’admission')]),
        }),
      );
    });
  });
  it('ne confirme pas un email refusé et garde le lien de secours', async () => {
    const { comp } = creer();
    comp.ouvrirModalInvitation();
    comp.invitationEmail.set('parent@example.invalid');
    invitationsApi.sendCampaignEmail.mockReturnValueOnce(
      of({
        emailSent: false,
        accessUrl: 'https://app.example.invalid/login/ecole-a',
        accountExists: true,
      }),
    );
    await comp.genererInvitation();
    expect(comp.emailEnvoye()).toBe(false);
    expect(comp.invitationErreur()).toContain('n’a pas pu être envoyé');
    expect(comp.invitationGeneree()?.url).toContain('/login/ecole-a');
    expect(toast.success).not.toHaveBeenCalled();
  });
  it('ne transmet aucun courriel si la confirmation est annulée', async () => {
    const { comp } = creer();
    comp.ouvrirModalInvitation();
    comp.invitationEmail.set('parent@example.invalid');
    confirmSvc.confirm.mockResolvedValueOnce(false);
    await comp.genererInvitation();
    expect(invitationsApi.sendCampaignEmail).not.toHaveBeenCalled();
    expect(comp.invitationChargement()).toBe(false);
  });
  it('ignore les réponses de diffusion d’une ancienne sélection', () => {
    const { comp } = creer();
    const old = new Subject<any>();
    invitationsApi.campaignCommunication.mockReturnValueOnce(old);
    comp.ouvrirModalInvitation();
    comp.changerCibleDiffusion('REINSCRIPTION');
    const currentMessage = comp.messageWhatsappPersonnalise();
    old.next({ whatsappMessage: 'ancienne campagne', familyUrl: 'https://obsolete.invalid' });
    expect(comp.messageWhatsappPersonnalise()).toBe(currentMessage);
    expect(invitationsApi.campaignCommunication).toHaveBeenLastCalledWith(
      expect.any(String),
      'REINSCRIPTION',
    );
  });
  it('ignore une erreur tardive de la campagne précédente', () => {
    const { comp } = creer();
    const ancienne = new Subject<never>();
    const actuelle = new Subject<never>();
    api.lister.mockReturnValueOnce(ancienne).mockReturnValueOnce(actuelle);
    comp.charger();
    comp.charger();
    toast.error.mockClear();
    ancienne.error(new Error('ancienne'));
    expect(comp.chargement()).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
    actuelle.error(new Error('actuelle'));
    expect(comp.chargement()).toBe(false);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});
