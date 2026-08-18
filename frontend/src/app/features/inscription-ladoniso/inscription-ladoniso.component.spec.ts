import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { InscriptionLadonisoComponent } from './inscription-ladoniso.component';
import { InscriptionsPubliquesApiService } from '../../core/services/inscriptions-publiques-api.service';

describe('InscriptionLadonisoComponent', () => {
  const activatedRoute = {
    snapshot: {
      paramMap: { get: jest.fn((key: string) => (key === 'slug' ? 'ladoniso' : null)) },
    },
  };

  const api = {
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
    // Obligatoire depuis le 2026-08-18 : au moins une personne autorisée au
    // retrait, joignable. Consentements et engagement ne sont plus collectés
    // en ligne.
    comp.update('contactsUrgence.0.nomComplet', 'Salif Keïta');
    comp.update('contactsUrgence.0.telephone', '+22370000010');
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [InscriptionLadonisoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: InscriptionsPubliquesApiService, useValue: api },
      ],
    }).compileComponents();
  });

  // ── Fiche unique, niveau choisi en premier ───────────────────────────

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

  it('n’ouvre le bloc crèche que pour un niveau de crèche', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'CP');
    expect(comp.isCreche()).toBe(false);
    expect(comp.form().creche).toBeUndefined();

    comp.update('niveauDemande', 'NIDO');
    expect(comp.isCreche()).toBe(true);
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

    // Une seule ligne au départ, puisqu'elle est désormais obligatoire.
    expect(comp.form().contactsUrgence).toHaveLength(1);
    comp.ajouterContactUrgence();
    comp.update('contactsUrgence.1.nomComplet', 'Salif Keïta');
    expect(comp.form().contactsUrgence).toHaveLength(2);

    comp.retirerContactUrgence(0);
    expect(comp.form().contactsUrgence).toHaveLength(1);
    expect(comp.form().contactsUrgence[0].nomComplet).toBe('Salif Keïta');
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
  it('exige une personne autorisée au retrait, nom ET téléphone', () => {
    const fixture = TestBed.createComponent(InscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    remplirDossierComplet(comp, 'CP', '2020-04-12');
    comp.update('contactsUrgence.0.telephone', '');

    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants().join(' ')).toContain(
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
});
