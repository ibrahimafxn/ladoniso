import { FamilleApiService } from '../../core/services/famille-api.service';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { InscriptionLadonisoComponent } from './inscription-ladoniso.component';
import { InscriptionsPubliquesApiService } from '../../core/services/inscriptions-publiques-api.service';
import { AuthService } from '../../core/auth/auth.service';

describe('InscriptionLadonisoComponent', () => {
  const activatedRoute = {
    snapshot: {
      paramMap: { get: jest.fn((key: string) => (key === 'slug' ? 'ladoniso' : null)) },
    },
  };

  const getMyParentProfile = jest.fn().mockReturnValue(of({}));
  const uploaderJustificatifVersement = jest.fn().mockReturnValue(of({}));
  const api = {
    enfantsReinscription: jest.fn().mockReturnValue(
      of({
        anneeScol: '2026-2027',
        enfants: [
          {
            _id: 'enfant-1',
            prenom: 'Awa',
            nom: 'Coulibaly',
            dateNaissance: '2023-04-12',
            genre: 'Fille',
            nationalite: 'Malienne',
          },
        ],
      }),
    ),
    submitReinscription: jest.fn().mockReturnValue(
      of({
        id: 'reinscription-1',
        numeroDossier: 'REI-2026-00001',
        typeDemande: 'REINSCRIPTION',
        message: 'Dossier reçu',
      }),
    ),
    // La campagne dit quels niveaux sont ouverts et pour quelle année : le
    // formulaire ne peut rien proposer avant cet appel.
    campagne: jest.fn().mockReturnValue(
      of({
        slug: 'ladoniso',
        anneeScol: '2026-2027',
        typesDemandeOuverts: ['INSCRIPTION', 'REINSCRIPTION'],
        niveauxOuverts: [],
        dateFermeture: null,
      }),
    ),
    submit: jest.fn().mockReturnValue(
      of({
        id: '1',
        numeroDossier: 'INS-2026-00001',
        anneeScol: '2026-2027',
        typeDemande: 'INSCRIPTION',
        statut: 'SOUMIS',
        message: 'Votre dossier a bien été reçu.',
      }),
    ),
    submitConnecte: jest.fn().mockReturnValue(
      of({
        id: '1',
        numeroDossier: 'INS-2026-00001',
        anneeScol: '2026-2027',
        typeDemande: 'INSCRIPTION',
        statut: 'SOUMIS',
        message: 'Votre dossier a bien été reçu.',
      }),
    ),
    submitFratrieConnecte: jest.fn().mockReturnValue(
      of({
        groupeFratrieId: 'FRT-test',
        dossiers: [
          {
            id: '1',
            numeroDossier: 'INS-2026-00001',
            anneeScol: '2026-2027',
            typeDemande: 'INSCRIPTION',
            statut: 'SOUMIS',
            message: 'Reçu',
          },
          {
            id: '2',
            numeroDossier: 'INS-2026-00002',
            anneeScol: '2026-2027',
            typeDemande: 'INSCRIPTION',
            statut: 'SOUMIS',
            message: 'Reçu',
          },
        ],
      }),
    ),
    suivi: jest.fn(),
    deposerPiece: jest.fn(),
  };

  /**
   * Remplit un dossier valide. Le niveau est le PREMIER champ : il n'a pas de
   * valeur par défaut et conditionne le reste du formulaire.
   */
  function remplirDossierComplet(
    comp: InscriptionLadonisoComponent,
    niveau: string,
    dateNaissance: string,
  ): void {
    comp.update('niveauDemande', niveau);
    comp.update('enfant.prenom', 'Awa');
    comp.update('enfant.nom', 'Coulibaly');
    comp.update('enfant.dateNaissance', dateNaissance);
    comp.update('enfant.villeNaissance', 'Bamako');
    comp.update('parents.mere.prenom', 'Mariam');
    comp.update('parents.mere.nom', 'Coulibaly');
    comp.update('parents.mere.telephone', '+22370000000');
    // Les deux parents sont exigés depuis le 2026-08-19 : un dossier complet
    // en porte donc deux.
    comp.update('parents.pere.prenom', 'Adama');
    comp.update('parents.pere.nom', 'Coulibaly');
    comp.update('parents.pere.telephone', '+22370000001');
    // Facultatif : le helper renseigne aussi une personne autorisée afin de
    // couvrir la saisie de ce bloc, sans en faire une condition de validation.
    comp.update('contactsUrgence.0.nomComplet', 'Salif Keïta');
    comp.update('contactsUrgence.0.telephone', '+22370000010');
  }

  const mockAuthService = {
    currentUser: jest.fn().mockReturnValue(null),
    isAuthenticated: jest.fn().mockReturnValue(false),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockAuthService.currentUser.mockReturnValue(null);
    mockAuthService.isAuthenticated.mockReturnValue(false);
    await TestBed.configureTestingModule({
      imports: [InscriptionLadonisoComponent],
      providers: [
        provideRouter([]),
        { provide: DossiersApiService, useValue: { uploaderJustificatifVersement } },
        { provide: FamilleApiService, useValue: { getMyParentProfile } },
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: InscriptionsPubliquesApiService, useValue: api },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compileComponents();
  });

  // ── Fratrie / inscription familiale ─────────────────────────────────

  it('ajoute un second enfant sans ressaisir les parents', () => {
    mockAuthService.currentUser.mockReturnValue({
      userId: 'parent-1',
      roles: ['PARENT'],
      prenom: 'Ibrahim',
      nom: 'Coulibaly',
      email: 'parent@example.ml',
    });
    mockAuthService.isAuthenticated.mockReturnValue(true);

    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'PS', '2023-04-12');
    comp.ajouterEnfant();

    expect(comp.nombreEnfants()).toBe(2);
    expect(comp.enfantActifIndex()).toBe(1);
    expect(comp.form().enfant.prenom).toBe('');
    expect(comp.form().niveauDemande).toBe('');
    expect(comp.form().parents.mere.prenom).toBe('Mariam');
    expect(comp.form().parents.pere.prenom).toBe('Adama');

    comp.update('enfant.prenom', 'Moussa');
    comp.selectionnerEnfant(0);
    expect(comp.form().enfant.prenom).toBe('Awa');

    comp.selectionnerEnfant(1);
    expect(comp.form().enfant.prenom).toBe('Moussa');
  });

  it('dépose une fratrie en une requête avec un dossier distinct par enfant', () => {
    mockAuthService.currentUser.mockReturnValue({
      userId: 'parent-1',
      roles: ['PARENT'],
      prenom: 'Ibrahim',
      nom: 'Coulibaly',
      email: 'parent@example.ml',
    });
    mockAuthService.isAuthenticated.mockReturnValue(true);

    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'PS', '2023-04-12');
    comp.choisirQualite('pere');
    const recuAwa = new File(['Awa'], 'awa.jpg', { type: 'image/jpeg' });
    const recuMoussa = new File(['Moussa'], 'moussa.pdf', { type: 'application/pdf' });
    comp.preuve.set(recuAwa);
    comp.ajouterEnfant();
    expect(comp.preuve()).toBeNull();
    comp.preuve.set(recuMoussa);

    comp.update('niveauDemande', 'CE1');
    comp.update('enfant.prenom', 'Moussa');
    comp.update('enfant.nom', 'Coulibaly');
    comp.update('enfant.dateNaissance', '2019-03-18');
    comp.update('enfant.villeNaissance', 'Bamako');

    comp.submit();

    expect(uploaderJustificatifVersement.mock.calls).toEqual([
      ['1', recuAwa],
      ['2', recuMoussa],
    ]);
    expect(api.submitFratrieConnecte).toHaveBeenCalledTimes(1);
    const payload = api.submitFratrieConnecte.mock.calls[0][1] as {
      idempotencyKey: string;
      dossiers: Array<{
        idempotencyKey?: string;
        enfant: { prenom: string };
      }>;
    };

    expect(payload.idempotencyKey).toBeTruthy();
    expect(payload.dossiers).toHaveLength(2);
    expect(payload.dossiers.map((d) => d.enfant.prenom)).toEqual(['Awa', 'Moussa']);
    expect(payload.dossiers[0].idempotencyKey).toBeTruthy();
    expect(payload.dossiers[1].idempotencyKey).toBeTruthy();
    expect(payload.dossiers[0].idempotencyKey).not.toBe(payload.dossiers[1].idempotencyKey);
    expect(comp.inscriptionsConfirmees().map((d) => d.numeroDossier)).toEqual([
      'INS-2026-00001',
      'INS-2026-00002',
    ]);
  });

  it('refuse un second enfant hors espace parent connecté', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.ajouterEnfant();

    expect(comp.nombreEnfants()).toBe(1);
    expect(comp.error()).toContain('connectez-vous');
  });

  // ── Fiche unique, niveau choisi en premier ───────────────────────────

  it('affiche les niveaux du secondaire ouverts par la direction', () => {
    const comp = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
    comp.niveauxOuverts.set(['6e', '1ere', 'Tle']);
    expect(comp.niveaux().map(n => n.value)).toEqual(['6e', '1ere', 'Tle']);
    expect(comp.niveaux()[2].label).toContain('Terminale');
  });

  it('propose toutes les classes, de la crèche au CM2, dans un seul formulaire', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    const valeurs = comp.niveaux().map((n) => n.value);
    expect(valeurs).toEqual([
      'NIDO',
      'NIDO_PLUS',
      'TPS',
      'PS',
      'MS',
      'GS',
      'CP',
      'CE1',
      'CE2',
      'CM1',
      'CM2',
    ]);
  });

  it('n’en propose aucune par défaut : la classe est un choix explicite', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    expect(comp.form().niveauDemande).toBe('');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants()).toContain('classe demandée');
  });

  it('étiquette chaque classe avec l’âge ou l’année de naissance attendus', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const labels = fixture.componentInstance.niveaux().map((n) => n.label);

    expect(labels).toContain('NIDO (2 à 18 mois)');
    // Dérivé de la campagne : à la rentrée 2026, la PS attend 2023.
    expect(labels).toContain('Petite Section (né(e) en 2023)');
    expect(labels).toContain('CM2 (né(e) en 2016)');
  });

  it('adapte les suggestions au CP en deux ans de la campagne', () => {
    api.campagne.mockReturnValueOnce(of({
      anneeScol: '2026-2027', typesDemandeOuverts: ['INSCRIPTION'], niveauxOuverts: ['CP1', 'CP2', 'CE1'],
    }));
    const comp = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
    expect(comp.niveaux().map(n => n.value)).toEqual(['CP1', 'CP2', 'CE1']);
    remplirDossierComplet(comp, 'CE1', '2019-04-12');
    expect(comp.niveauSuggere()).toBe('CP2');
    expect(comp.niveaux()[2].label).toContain('2018');
  });

  it('n’affiche que les classes ouvertes par la campagne', () => {
    api.campagne.mockReturnValueOnce(
      of({
        slug: 'ladoniso',
        anneeScol: '2026-2027',
        typesDemandeOuverts: ['INSCRIPTION'],
        niveauxOuverts: ['CP', 'CE1'],
        dateFermeture: null,
      }),
    );
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);

    expect(fixture.componentInstance.niveaux().map((n) => n.value)).toEqual(['CP', 'CE1']);
  });

  // ── Le niveau commande le reste du formulaire ────────────────────────

  it('n’ouvre le bloc habitudes que pour un niveau de petite enfance (crèche/maternelle)', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'CP');
    expect(comp.isPetiteEnfance()).toBe(false);
    expect(comp.form().creche).toBeUndefined();

    comp.update('niveauDemande', 'NIDO');
    expect(comp.isPetiteEnfance()).toBe(true);
    expect(comp.form().creche).toBeDefined();

    comp.update('niveauDemande', 'PS');
    expect(comp.isPetiteEnfance()).toBe(true);
    expect(comp.form().creche).toBeDefined();
  });

  /**
   * Sans ce nettoyage, un parent qui corrige « NIDO » en « CP » enverrait
   * encore des habitudes de biberon et une formule réservée aux bébés.
   */
  it('nettoie les champs crèche quand on repasse à un niveau scolaire', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'NIDO');
    comp.update('formuleHoraire', 'journee_complete_sans_cantine_bebe');
    comp.update('creche.nombreBiberons', '3');

    comp.update('niveauDemande', 'CE1');

    expect(comp.form().creche).toBeUndefined();
    expect(comp.form().formuleHoraire).toBe('journee_complete_cantine');
  });

  /**
   * Le bloc biberons/couches n'apparaît qu'en crèche, et il est FACULTATIF :
   * ce sont des habitudes utiles à l'équipe le premier jour, pas une
   * condition d'inscription.
   */
  it('affiche le bloc biberons dans le DOM dès qu’une classe de crèche est choisie', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Nombre de biberons');

    comp.update('niveauDemande', 'NIDO');
    fixture.detectChanges();

    const texte = fixture.nativeElement.textContent as string;
    expect(texte).toContain('Nombre de biberons');
    expect(texte).toContain('facultatif');
  });

  it('valide un dossier de crèche sans aucune habitude renseignée', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'NIDO', '2025-06-15');

    expect(comp.isCreche()).toBe(true);
    expect(comp.form().creche?.nombreBiberons).toBe('');
    expect(comp.formValide()).toBe(true);
  });

  it('conserve la formule horaire bébé entre deux niveaux de crèche', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'NIDO');
    comp.update('formuleHoraire', 'journee_complete_sans_cantine_bebe');
    comp.update('niveauDemande', 'NIDO_PLUS');

    expect(comp.form().formuleHoraire).toBe('journee_complete_sans_cantine_bebe');
  });

  // ── L'âge conseille, il ne barre pas la route ────────────────────────

  it('signale un écart entre le niveau choisi et la date de naissance', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    // Né en 2020 : la cohorte est en CP à la rentrée 2026.
    remplirDossierComplet(comp, 'CE1', '2020-04-12');

    expect(comp.niveauSuggere()).toBe('CP');
    expect(comp.ecartNiveauSuggere()).toContain('CP');
    // …mais l'écart n'empêche pas l'envoi : un redoublement est légitime.
    expect(comp.formValide()).toBe(true);
  });

  it('ne signale rien quand le niveau choisi correspond à l’âge', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');

    expect(comp.ecartNiveauSuggere()).toBeNull();
    expect(comp.formValide()).toBe(true);
  });

  it('accepte une date de naissance hors de toute cohorte', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    // Aucun niveau ne correspond à 2010 : on ne suggère rien, on ne bloque pas.
    remplirDossierComplet(comp, 'CM2', '2010-04-12');

    expect(comp.niveauSuggere()).toBeNull();
    expect(comp.ecartNiveauSuggere()).toBeNull();
    expect(comp.formValide()).toBe(true);
  });

  // ── Champs du dossier ────────────────────────────────────────────────

  it('transmet ville et pays de naissance séparément', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.update('enfant.paysNaissance', 'Sénégal');
    comp.submit();

    const envoye = api.submit.mock.calls[0][1];
    expect(envoye.enfant.villeNaissance).toBe('Bamako');
    expect(envoye.enfant.paysNaissance).toBe('Sénégal');
    expect((envoye.enfant as unknown as Record<string, unknown>).lieuNaissance).toBeUndefined();
  });

  it('propose le Mali comme pays de naissance, sans l’imposer', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    expect(comp.form().enfant.paysNaissance).toBe('Mali');
    comp.update('enfant.paysNaissance', 'Côte d’Ivoire');
    expect(comp.form().enfant.paysNaissance).toBe('Côte d’Ivoire');
  });

  /**
   * Arbitrage direction du 2026-08-17. À noter : un consentement pré-coché
   * n'est pas un consentement libre — ce test verrouille le comportement
   * demandé, pas sa conformité.
   */
  /**
   * Décision direction du 2026-08-18 : consentements et engagement financier
   * sortent de la fiche en ligne et se recueillent au guichet. Le test veille
   * à ce qu'ils ne reviennent pas par inadvertance — un consentement
   * pré-coché était le point le plus attaquable du dossier ARTCI.
   */
  it('ne collecte plus ni consentements ni engagement financier', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    const texte = fixture.nativeElement.textContent as string;
    expect(texte).not.toContain('Droit à l’image');
    expect(texte).not.toContain('règlement intérieur');
    expect(texte).not.toContain('Mode de paiement');

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.submit();

    const envoye = api.submit.mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(envoye.autorisations).toBeUndefined();
    expect(envoye.financier).toBeUndefined();
  });

  it('ne transmet ni parcours, ni type de demande, ni fiche médicale', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.submit();

    const envoye = api.submit.mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(envoye.parcours).toBeUndefined();
    expect(envoye.typeDemande).toBeUndefined();
    expect(envoye.jeton).toBeUndefined();
    expect(envoye.medical).toBeUndefined();
    expect(envoye.niveauDemande).toBe('CP');
  });

  // ── Pièce d'identité jointe au formulaire ────────────────────────────

  /**
   * Le dépôt d'une pièce exige un dossier existant : le fichier part donc
   * APRÈS la création, de façon invisible pour la famille. Un envoi qui
   * échoue sans le dire laisserait croire le document transmis.
   */
  describe('pièce d’identité facultative', () => {
    function joindre(comp: InscriptionLadonisoComponent) {
      const fichier = new File(['x'], 'acte-naissance.pdf', {
        type: 'application/pdf',
      });
      comp.choisirPieceIdentite({
        target: { files: [fichier] },
      } as unknown as Event);
      return fichier;
    }

    it('envoie la pièce sur le dossier créé, en visant le bon code', () => {
      api.suivi.mockReturnValue(
        of({
          numeroDossier: 'INS-2026-00001',
          statut: 'SOUMIS',
          motifDecision: null,
          pieces: [
            { id: 'p1', code: 'PHOTO_IDENTITE', libelle: 'Photo' },
            { id: 'p2', code: 'EXTRAIT_NAISSANCE', libelle: 'Extrait' },
          ],
        }),
      );
      api.deposerPiece.mockReturnValue(of({ message: 'ok', piece: { statut: 'DEPOSEE' } }));
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      remplirDossierComplet(comp, 'CP', '2020-04-12');
      const fichier = joindre(comp);
      comp.submit();

      // Le code du référentiel, pas le libellé ni le premier de la liste.
      expect(api.deposerPiece).toHaveBeenCalledWith(
        'ladoniso',
        'p2',
        { numeroDossier: 'INS-2026-00001', dateNaissance: '2020-04-12' },
        fichier,
      );
      expect(comp.pieceIdentiteEnvoyee()).toBe(true);
    });

    it('n’envoie rien quand aucune pièce n’est jointe', () => {
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.submit();

      expect(api.suivi).not.toHaveBeenCalled();
      expect(api.deposerPiece).not.toHaveBeenCalled();
    });

    it('confirme le dossier même si la pièce ne part pas, et le dit', () => {
      api.suivi.mockReturnValue(throwError(() => new Error('réseau')));
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      remplirDossierComplet(comp, 'CP', '2020-04-12');
      joindre(comp);
      comp.submit();
      fixture.detectChanges();

      // Le dossier est bien enregistré : c'est l'essentiel.
      expect(comp.numeroDossier()).toBe('INS-2026-00001');
      expect(comp.pieceIdentiteEnvoyee()).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('n’a pas pu être envoyée');
    });
  });

  it('gère la liste des personnes autorisées au retrait', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    // Une seule ligne facultative au départ pour faciliter la saisie.
    expect(comp.form().contactsUrgence).toHaveLength(1);
    comp.ajouterContactUrgence();
    comp.update('contactsUrgence.1.nomComplet', 'Salif Keïta');
    expect(comp.form().contactsUrgence).toHaveLength(2);

    comp.retirerContactUrgence(0);
    expect(comp.form().contactsUrgence).toHaveLength(1);
    expect(comp.form().contactsUrgence[0].nomComplet).toBe('Salif Keïta');
  });

  /**
   * Le serveur borne désormais chaque texte libre : sans `maxlength` à
   * l'écran, un copier-coller trop long part et revient en 400 après coup.
   */
  it('borne la saisie des champs texte comme le serveur', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    fixture.detectChanges();

    const champ = (name: string): HTMLInputElement =>
      fixture.nativeElement.querySelector(`input[name="${name}"]`);

    expect(champ('enfantPrenom').getAttribute('maxlength')).toBe('80');
    // paysNaissance est désormais un <select>, plus de maxlength
    expect(champ('mereEmail').getAttribute('maxlength')).toBe('160');
    // Les contacts d'urgence lient `[name]` — Angular le consomme pour NgModel
    // et ne le pose pas dans le DOM : on cible la ligne, pas le nom.
    const urgence: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.re-grid--three input'),
    );
    expect(urgence[0].getAttribute('maxlength')).toBe('120');
    expect(urgence[1].getAttribute('maxlength')).toBe('60');
  });

  // ── Validation et dépôt ──────────────────────────────────────────────

  it('désactive le bouton de validation tant que le formulaire est incomplet', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.re-submit');
    expect(fixture.componentInstance.formValide()).toBe(false);
    expect(button.disabled).toBe(true);
  });

  it('active la validation quand tous les prérequis sont remplis', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.re-submit');
    expect(comp.formValide()).toBe(true);
    expect(button.disabled).toBe(false);
  });

  /**
   * L'école pouvait recevoir un dossier sans personne à qui confier l'enfant
   * ni personne à appeler. Un nom sans numéro ne vaut pas mieux.
   */
  // ── Contrôles de fond ────────────────────────────────────────────────

  /**
   * Le format seul laissait passer une date qui n'existe pas et une date à
   * venir. Or elle détermine la classe proposée ET sert de second facteur au
   * suivi public du dossier : une date fausse se propage partout.
   */
  it('refuse une date de naissance impossible ou à venir', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    comp.update('enfant.dateNaissance', '2023-02-31');
    expect(comp.formValide()).toBe(false);

    comp.update('enfant.dateNaissance', '2099-01-01');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain('réelle et passée');
  });

  /**
   * Le téléphone est le SEUL moyen de joindre une famille en urgence : un
   * numéro fautif ne se découvre que le jour où l'école doit appeler.
   */
  it('refuse un téléphone qui ne permet pas d’appeler', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    comp.update('parents.mere.telephone', '12345');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain('téléphone joignable');
  });

  it('tolère les espaces et les points dans un numéro', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    // Une famille n'a pas à soigner sa mise en page pour être jointe.
    comp.update('parents.mere.telephone', '+223 76 12 34 56');
    expect(comp.formValide()).toBe(true);

    comp.update('parents.mere.telephone', '76.12.34.56');
    expect(comp.formValide()).toBe(true);
  });

  /**
   * Toute la chaîne d'information de la famille repose sur cette adresse :
   * une faute de frappe se traduit par un envoi tracé en échec, et une
   * famille qui n'a jamais rien reçu.
   */
  it('refuse une adresse e-mail invalide', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    comp.update('parents.mere.email', 'mariam@');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain('adresse e-mail valide');

    comp.update('parents.mere.email', 'mariam@example.ml');
    expect(comp.formValide()).toBe(true);
  });

  it('n’exige rien d’un champ facultatif laissé vide', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    // Le père n'est pas obligatoire : ses champs vides ne doivent rien
    // déclencher.
    expect(comp.formValide()).toBe(true);
  });

  it('n’exige pas de personne autorisée au retrait pour valider le dossier', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.update('contactsUrgence.0.nomComplet', '');
    comp.update('contactsUrgence.0.telephone', '');

    expect(comp.formValide()).toBe(true);
    expect(comp.champsObligatoiresManquants().join(' ')).not.toContain(
      'personne à contacter en cas d’urgence',
    );
  });

  /**
   * Le portail ne dépose que des premières inscriptions. Une école qui n'a
   * ouvert que la réinscription doit le dire avant que la famille remplisse.
   */
  it('bloque le dépôt si l’école n’ouvre pas la première inscription', () => {
    api.campagne.mockReturnValueOnce(
      of({
        slug: 'ladoniso',
        anneeScol: '2026-2027',
        typesDemandeOuverts: ['REINSCRIPTION'],
        niveauxOuverts: [],
        dateFermeture: null,
      }),
    );
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    expect(comp.inscriptionOuverte()).toBe(false);
    remplirDossierComplet(comp, 'CP', '2020-04-12');
    expect(comp.formValide()).toBe(false);

    comp.submit();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('n’envoie rien tant que la campagne n’est pas connue', () => {
    api.campagne.mockReturnValueOnce(throwError(() => new Error('portail indisponible')));
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    expect(comp.campagneIndisponible()).toBe(true);
    expect(comp.niveaux()).toEqual([]);

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    expect(comp.formValide()).toBe(false);

    comp.submit();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('garde la même clé d’idempotence entre deux envois du même formulaire', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    api.submit.mockReturnValueOnce(throwError(() => new Error('Délai dépassé')));
    comp.submit();
    comp.submit();

    // C'est cette stabilité qui rend un double clic inoffensif.
    expect(api.submit.mock.calls[0][1].idempotencyKey).toBe(
      api.submit.mock.calls[1][1].idempotencyKey,
    );
  });

  it('affiche le numéro de dossier rendu par le serveur', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.submit();
    fixture.detectChanges();

    expect(comp.numeroDossier()).toBe('INS-2026-00001');
    expect(fixture.nativeElement.textContent).toContain('INS-2026-00001');
  });

  it('relaie le motif de refus du serveur au lieu d’un message générique', () => {
    api.submit.mockReturnValueOnce(
      throwError(() => ({
        error: { message: 'Le niveau CP n’est pas ouvert pour cette campagne.' },
      })),
    );
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.submit();

    expect(comp.error()).toBe('Le niveau CP n’est pas ouvert pour cette campagne.');
  });

  /**
   * Un responsable légal à moitié saisi n'est pas un responsable.
   *
   * Le père est facultatif — mais pas partiellement rempli : une fiche où
   * seul son numéro figure crée au dossier un responsable sans identité, donc
   * un téléphone que personne ne sait rattacher à quelqu'un. C'est aussi
   * cette identité qui sert à lui ouvrir son accès famille à l'inscription.
   */
  /*
   * Ancienne règle : le père était facultatif, mais pas à moitié — un numéro
   * sans identité créait un responsable que personne ne savait nommer. La
   * règle a changé le 19/08/2026 (les deux parents sont exigés) ; ce cas de
   * saisie incomplète reste, lui, tout aussi refusé.
   */
  it('refuse un père réduit à un numéro de téléphone', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    comp.update('parents.pere.prenom', '');
    comp.update('parents.pere.nom', '');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain('nom et prénom du père');

    comp.update('parents.pere.prenom', 'Adama');
    comp.update('parents.pere.nom', 'Coulibaly');
    expect(comp.formValide()).toBe(true);
  });

  describe('père exigé', () => {
    it('bloque l’envoi tant que le père n’est pas renseigné', () => {
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.update('parents.pere.prenom', '');
      comp.update('parents.pere.nom', '');
      comp.update('parents.pere.telephone', '');

      expect(comp.formValide()).toBe(false);
      expect(comp.champsObligatoiresManquants().join(' ')).toContain('père');
    });

    it('exige aussi le téléphone du père quand il est renseigné', () => {
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.update('parents.pere.telephone', '');

      expect(comp.formValide()).toBe(false);
      expect(comp.champsObligatoiresManquants().join(' ')).toContain('téléphone du père');
    });
  });

  it('exige le prénom ET le nom de la mère, pas l’un des deux', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;
    remplirDossierComplet(comp, 'CP', '2020-04-12');

    comp.update('parents.mere.nom', '');
    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain('nom et prénom de la mère');

    comp.update('parents.mere.nom', 'Coulibaly');
    expect(comp.formValide()).toBe(true);
  });
  /*
   * Préremplissage depuis le compte connecté.
   *
   * Le jeton ne dit PAS qui est son porteur — père, mère ou tuteur : c'est
   * pourquoi la qualité est demandée avant de recopier quoi que ce soit dans
   * le registre des responsables, qui sert ensuite à autoriser les retraits.
   */
  describe('préremplissage depuis le compte', () => {
    const compte = {
      userId: 'u1',
      email: 'adama@example.ml',
      prenom: 'Adama',
      nom: 'Coulibaly',
      telephone: '+22370000001',
      roles: ['PARENT'],
      ecoleId: 'e1',
      mfaVerified: false,
    };

    it.each(['pere', 'mere', 'tuteur'] as const)(
      'reprend le lien %s choisi sur WhatsApp sans nouvelle saisie',
      (qualite) => {
        mockAuthService.currentUser.mockReturnValue(compte);
        getMyParentProfile.mockReturnValueOnce(of({ ...compte, qualite }));
        const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
        const comp = fixture.componentInstance;
        fixture.detectChanges();
        expect(comp.form().qualiteDeclarant).toBe(qualite);
        expect(comp.form().parents[qualite]?.email).toBe(compte.email);
        expect(fixture.nativeElement.querySelectorAll('.re-qualite-btn')).toHaveLength(0);
        fixture.nativeElement.querySelector('#champ-relation button').click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelectorAll('.re-qualite-btn')).toHaveLength(3);
      },
    );

    it('demande le lien du compte connecté et conserve son rôle avec une autre adresse de contact', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const comp = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
      remplirDossierComplet(comp, 'PS', '2023-04-12');
      comp.submit();
      expect(api.submitConnecte).not.toHaveBeenCalled();
      expect(comp.champsObligatoiresManquants()).toContain('votre lien avec cet enfant');
      comp.choisirQualite('pere');
      comp.update('parents.pere.email', 'contact@example.org');
      comp.submit();
      expect(api.submitConnecte).toHaveBeenCalledWith(
        'ladoniso',
        expect.objectContaining({ qualiteDeclarant: 'pere' }),
      );
    });

    it('ne propose rien à une famille sans compte', () => {
      mockAuthService.currentUser.mockReturnValue(null);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);

      expect(fixture.componentInstance.peutPreremplir()).toBe(false);
    });

    it('recopie le compte dans le bloc choisi, et pas dans l’autre', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('pere');

      expect(comp.form().parents.pere.prenom).toBe('Adama');
      expect(comp.form().parents.pere.email).toBe('adama@example.ml');
      expect(comp.form().parents.mere.prenom).toBe('');
    });

    it('masque le bloc père vide quand la mère remplit le dossier', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('mere');
      fixture.detectChanges();

      expect(comp.afficherBlocPere()).toBe(false);
      expect(fixture.nativeElement.textContent).not.toContain('Père - Prénom');
      expect(fixture.nativeElement.textContent).toContain('Mère - Prénom');
    });

    it('permet de renvoyer la preuve depuis Mon dossier après un échec sans redéposer le dossier', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      mockAuthService.isAuthenticated.mockReturnValue(true);
      const comp = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.choisirQualite('mere');
      const recu = new File(['recu'], 'recu.jpg', { type: 'image/jpeg' });
      comp.preuve.set(recu);
      uploaderJustificatifVersement.mockReturnValueOnce(throwError(() => new Error('Réseau')));
      comp.submit();
      comp.submit();
      expect(comp.submitted()).toBe(true);
      expect(comp.envoisPreuves()['INS-2026-00001']).toBe('erreur');
      expect(api.submitConnecte).toHaveBeenCalledTimes(1);
      expect(uploaderJustificatifVersement).toHaveBeenCalledWith('1', recu);
    });

    it('ne bloque pas une mère connectée sur un père vide masqué', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.update('parents.pere.prenom', '');
      comp.update('parents.pere.nom', '');
      comp.update('parents.pere.telephone', '');

      comp.choisirQualite('mere');
      comp.submit();

      expect(comp.formValide()).toBe(true);
      expect(api.submitConnecte).toHaveBeenCalledWith(
        'ladoniso',
        expect.objectContaining({ pereNonRenseigne: true }),
      );
    });

    it('garde le bloc père visible quand une donnée y existe déjà', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      comp.update('parents.pere.telephone', '+22370000001');

      comp.choisirQualite('mere');

      expect(comp.afficherBlocPere()).toBe(true);
    });

    it('masque le bloc mère vide quand le père remplit le dossier', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('pere');
      fixture.detectChanges();

      expect(comp.afficherBlocMere()).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Père - Prénom');
      expect(fixture.nativeElement.textContent).not.toContain('Mère - Prénom');
    });

    it('ne bloque pas un père connecté sur une mère vide masquée', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.update('parents.mere.prenom', '');
      comp.update('parents.mere.nom', '');
      comp.update('parents.mere.telephone', '');

      comp.choisirQualite('pere');
      comp.submit();

      expect(comp.formValide()).toBe(true);
      expect(api.submitConnecte).toHaveBeenCalledWith(
        'ladoniso',
        expect.objectContaining({ mereNonRenseignee: true }),
      );
    });

    it('garde le bloc mère visible quand une donnée y existe déjà', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      comp.update('parents.mere.telephone', '+22370000002');

      comp.choisirQualite('pere');

      expect(comp.afficherBlocMere()).toBe(true);
    });

    it('déplace le préremplissage quand le parent se corrige', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('pere');
      comp.choisirQualite('mere');

      expect(comp.form().parents.mere.nom).toBe('Coulibaly');
      // Sans ce nettoyage, la même personne figurait comme père ET comme mère.
      expect(comp.form().parents.pere.nom).toBe('');
    });

    it('n’écrase jamais ce que la famille a déjà saisi', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      comp.update('parents.pere.prenom', 'Ibrahim');

      comp.choisirQualite('pere');

      expect(comp.form().parents.pere.prenom).toBe('Ibrahim');
      expect(comp.form().parents.pere.nom).toBe('Coulibaly');
    });

    it('n’efface pas un nom saisi à la main qui ressemble à celui du compte', () => {
      /*
       * Dans une famille, la mère porte très souvent le même nom que le
       * titulaire du compte. Un nettoyage par comparaison de valeurs effaçait
       * ce nom tapé à la main dès que le parent cliquait « Père ». Le clic ne
       * doit pas non plus recopier ce compte dans l'autre parent une fois
       * qu'une fiche parent a été commencée.
       */
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      comp.update('parents.mere.nom', 'Coulibaly');
      comp.update('parents.mere.prenom', 'Mariam');

      comp.choisirQualite('pere');

      expect(comp.form().parents.mere.nom).toBe('Coulibaly');
      expect(comp.form().parents.mere.prenom).toBe('Mariam');
      expect(comp.form().parents.pere.nom).toBe('');
    });

    it('laisse la main à la saisie manuelle après un préremplissage', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('pere');
      // Le parent corrige le nom prérempli, puis se ravise sur la qualité.
      comp.update('parents.pere.nom', 'Coulibaly-Traoré');
      comp.choisirQualite('mere');

      expect(comp.form().parents.pere.nom).toBe('Coulibaly-Traoré');
      // Dès qu'un bloc a été corrigé, il reste au parent concerné.
      expect(comp.form().parents.pere.prenom).toBe('Adama');
      expect(comp.form().parents.mere.nom).toBe('');
    });

    it('ne transfère pas les informations du père vers la mère après saisie du père', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('pere');
      comp.update('parents.pere.prenom', 'Ibrahim');
      comp.update('parents.pere.nom', 'Traoré');
      comp.update('parents.pere.telephone', '+22370000003');

      comp.choisirQualite('mere');

      expect(comp.form().parents.pere).toEqual(
        expect.objectContaining({
          prenom: 'Ibrahim',
          nom: 'Traoré',
          telephone: '+22370000003',
        }),
      );
      expect(comp.form().parents.mere.prenom).toBe('');
      expect(comp.form().parents.mere.nom).toBe('');
      expect(comp.form().parents.mere.telephone).toBe('');
    });

    it('ne recopie rien pour un tuteur : il n’est pas un parent de l’enfant', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('tuteur');

      expect(comp.form().parents.pere.prenom).toBe('');
      expect(comp.form().parents.mere.prenom).toBe('');
    });

    it('affiche le père et la mère quand le déclarant est tuteur', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;

      comp.choisirQualite('tuteur');
      fixture.detectChanges();

      expect(comp.afficherBlocPere()).toBe(true);
      expect(comp.afficherBlocMere()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('Tuteur');
      expect(fixture.nativeElement.textContent).toContain('Père - Prénom');
      expect(fixture.nativeElement.textContent).toContain('Mère - Prénom');
      expect(fixture.nativeElement.textContent).toContain('Renseignez le père et la mère');
    });

    it('exige le père et la mère quand le déclarant est tuteur', () => {
      mockAuthService.currentUser.mockReturnValue(compte);
      const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
      const comp = fixture.componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      comp.update('parents.pere.prenom', '');
      comp.update('parents.pere.nom', '');
      comp.update('parents.pere.telephone', '');
      comp.update('parents.mere.prenom', '');
      comp.update('parents.mere.nom', '');
      comp.update('parents.mere.telephone', '');

      comp.choisirQualite('autre');
      comp.submit();

      expect(comp.formValide()).toBe(false);
      expect(comp.champsObligatoiresManquants().join(' ')).toContain('père');
      expect(comp.champsObligatoiresManquants().join(' ')).toContain('mère');
      expect(api.submitConnecte).not.toHaveBeenCalled();
    });
  });
  it('réinscrit un enfant rattaché depuis le parcours connecté, sans appeler le dépôt public', () => {
    mockAuthService.currentUser.mockReturnValue({ userId: 'parent-1', roles: ['PARENT'] });
    mockAuthService.isAuthenticated.mockReturnValue(true);
    const component = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
    component.choisirType('REINSCRIPTION');
    component.choisirEnfantReinscription('enfant-1');
    component.choisirQualite('pere');
    remplirDossierComplet(component, 'PS', '2023-04-12');
    component.submit();
    expect(api.submitReinscription).toHaveBeenCalledWith(
      'ladoniso',
      'enfant-1',
      expect.any(Object),
    );
    expect(api.submit).not.toHaveBeenCalled();
    expect(api.submitConnecte).not.toHaveBeenCalled();
    expect(component.typeDemande()).toBe('REINSCRIPTION');
  });
  it('ne peut pas soumettre une réinscription sans choisir son enfant', () => {
    mockAuthService.currentUser.mockReturnValue({ userId: 'parent-1', roles: ['PARENT'] });
    mockAuthService.isAuthenticated.mockReturnValue(true);
    const component = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
    component.choisirType('REINSCRIPTION');
    remplirDossierComplet(component, 'PS', '2023-04-12');
    component.submit();
    expect(api.submitReinscription).not.toHaveBeenCalled();
  });
  it('libère le formulaire après un délai dépassé sans répéter la demande', () => {
    jest.useFakeTimers();
    try {
      const comp = TestBed.createComponent(InscriptionLadonisoComponent).componentInstance;
      remplirDossierComplet(comp, 'CP', '2020-04-12');
      api.submit.mockReturnValueOnce(NEVER);
      comp.submit();
      comp.submit();
      expect(comp.loading()).toBe(true);
      jest.advanceTimersByTime(45001);
      expect(comp.loading()).toBe(false);
      expect(comp.error()).toContain('à vérifier');
      expect(api.submit).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
