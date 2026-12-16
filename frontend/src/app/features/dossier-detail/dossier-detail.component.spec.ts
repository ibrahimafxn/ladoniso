import { SectionsApiService } from '../../core/services/sections-api.service';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DossierDetailComponent } from './dossier-detail.component';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmService } from '../../core/services/confirm.service';

describe('DossierDetailComponent', () => {
  let confirmSvc: { confirm: jest.Mock };
  const dossier = {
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
    statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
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
      { type: 'mere', prenom: 'Mariam', nom: 'Traoré', telephone: '+223700', email: 'm@ex.ml' },
    ],
    contactsUrgence: [{ nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+223701' }],
    personnesAutorisees: [],
    autorisations: {},
    financier: {},
    creche: null,
  };

  const completude = {
    score: 68,
    bloquants: 2,
    calculeLe: '2026-08-18T09:00:00.000Z',
    eleveId: null,
    nomComplet: 'Awa Coulibaly',
    domaines: [
      { domaine: 'PIECES', libelle: 'Pièces justificatives', score: 60, acquis: 3, total: 5 },
      { domaine: 'CRECHE', libelle: 'Habitudes de crèche', score: null, acquis: 0, total: 0 },
    ],
    manquants: [
      {
        code: 'PIECE_0',
        domaine: 'PIECES',
        libelle: 'Extrait de naissance',
        action: 'Obtenir et valider : Extrait de naissance',
        poids: 5,
        bloquant: true,
        rasPossible: false,
        gain: 12,
      },
      {
        code: 'SANTE_ALLERGIES',
        domaine: 'SANTE',
        libelle: 'Allergies',
        action: 'Saisir les allergies, ou marquer « aucune »',
        poids: 2,
        bloquant: false,
        rasPossible: true,
        gain: 5,
      },
      {
        code: 'SANTE_MEDECIN',
        domaine: 'SANTE',
        libelle: 'Médecin traitant',
        action: 'Renseigner le médecin',
        poids: 2,
        bloquant: false,
        rasPossible: true,
        gain: 5,
      },
      {
        code: 'IDENTITE_PHOTO',
        domaine: 'IDENTITE',
        libelle: 'Photo',
        action: 'Ajouter une photo',
        poids: 1,
        bloquant: false,
        rasPossible: true,
        gain: 2,
      },
    ],
  };

  const api = {
    detail: jest.fn(),
    completudeDossier: jest.fn(),
    marquerRienASignaler: jest.fn(),
    pieces: jest.fn(),
    changerStatut: jest.fn(),
    inscrire: jest.fn(),
    enregistrerEntretien: jest.fn(),
    validerPiece: jest.fn(),
    refuserPiece: jest.fn(),
    regenererPieces: jest.fn(),
    urlFichier: jest.fn(),
    deposerFichier: jest.fn(),
    envoyerIdentifiantsParents: jest.fn(),
    urlJustificatif: jest.fn(),
    blobJustificatif: jest.fn(),
    refuserJustificatif: jest.fn(),
    enregistrerVersement: jest.fn(),
  };
  const toast = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() };

  let cibleUrl: string | null = null;

  function creer() {
    const fixture = TestBed.createComponent(DossierDetailComponent);
    return { fixture, comp: fixture.componentInstance };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    cibleUrl = null;
    api.detail.mockReturnValue(of(dossier));
    api.completudeDossier.mockReturnValue(of(completude));
    api.pieces.mockReturnValue(
      of({
        dossierId: 'd1',
        numeroDossier: 'INS-2026-00001',
        statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        complet: false,
        manquantes: ['Extrait de naissance'],
        totalPieces: 2,
        validees: 1,
        pieces: [],
      }),
    );

    await TestBed.configureTestingModule({
      imports: [DossierDetailComponent],
      providers: [
        provideRouter([{ path: 'inscriptions', children: [] }]),
        { provide: DossiersApiService, useValue: api },
        { provide: SectionsApiService, useValue: { classesActives: () => of([]) } },
        { provide: ToastService, useValue: toast },
        // Les actions conséquentes passent par une modale ; les tests qui
        // ne la visent pas répondent « oui » pour observer l'action.
        {
          provide: ConfirmService,
          useValue: (confirmSvc = { confirm: jest.fn().mockResolvedValue(true) }),
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => 'd1' },
              queryParamMap: { get: () => cibleUrl },
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('signale un dossier hors année active', () => {
    api.detail.mockReturnValue(of({ ...dossier, anneeScolaireActive: '2027-2028' }));
    expect(creer().comp.anneeIncompatible()).toBe('2027-2028');
  });

  it('limite les choix au niveau, à l’année et aux classes actives et transmet la classe choisie', async () => {
    const { comp } = creer();
    const classe = {
      _id: 's1',
      ecoleId: 'e1',
      nom: 'PS A',
      anneeScol: '2026-2027',
      niveau: 'PS' as const,
      active: true,
      capacite: 25,
    };
    comp.classes.set([
      classe,
      { ...classe, _id: 's2', active: false },
      { ...classe, _id: 's3', niveau: 'TPS' },
      { ...classe, _id: 's4', anneeScol: '2027-2028' },
    ]);
    expect(comp.classesDuNiveau()).toEqual([classe]);
    comp.sectionId.set('s1');
    api.inscrire.mockReturnValueOnce(of({ message: 'Ok' }));
    await comp.inscrire(comp.dossier()!);
    expect(api.inscrire).toHaveBeenCalledWith('d1', 's1', undefined, undefined);
    comp.niveauInscription.set('TPS');
    expect(comp.classeChoisie()).toBeUndefined();
  });

  it('affiche la configuration pour un engagement sans grille, même avec un montant de campagne', () => {
    api.detail.mockReturnValue(
      of({
        ...dossier,
        financier: { engagementAccepte: true },
        montantAttendu: 120000,
        grillePubliee: false,
      }),
    );
    const { comp } = creer();
    expect(comp.grilleManquante()).toBe(true);
    comp.niveauInscription.set('MS');
    expect(comp.grilleManquante()).toBe(false);
  });

  it('renvoie vers la grille du niveau corrigé si la validation échoue', async () => {
    api.inscrire.mockReturnValueOnce(
      throwError(() => ({ error: { code: 'GRILLE_TARIFAIRE_MANQUANTE' } })),
    );
    const { comp } = creer();
    comp.niveauInscription.set('MS');
    await comp.inscrire(comp.dossier()!);
    expect(comp.grilleManquante()).toBe(true);
    comp.niveauInscription.set('PS');
    expect(comp.grilleManquante()).toBe(false);
  });

  it('charge le dossier et sa complétude à l’ouverture', () => {
    const { comp } = creer();

    expect(api.detail).toHaveBeenCalledWith('d1');
    expect(api.completudeDossier).toHaveBeenCalledWith('d1');
    expect(comp.dossier()?.numeroDossier).toBe('INS-2026-00001');
    expect(comp.completude()?.score).toBe(68);
  });

  /**
   * Le rouge est réservé à ce qui BLOQUE : un dossier jeune à 40 % n'est pas
   * alarmant, il est jeune. Confondre les deux userait l'alerte.
   */
  it('réserve le ton d’alerte aux points bloquants', () => {
    const { comp } = creer();
    expect(comp.ton()).toBe('bloc');
    expect(comp.verdict()).toContain('bloquent l’inscription');

    comp.completude.set({ ...completude, bloquants: 0, score: 80 });
    expect(comp.ton()).toBe('warn');

    comp.completude.set({ ...completude, bloquants: 0, score: 100, manquants: [] });
    expect(comp.ton()).toBe('ok');
    expect(comp.verdict()).toBe('Dossier complet');
  });

  it('n’affiche pas de jauge pour un domaine sans objet', () => {
    const { comp } = creer();

    // La crèche ne s'applique pas en Petite Section : elle sort des jauges
    // au lieu d'apparaître à zéro, ce qui se lirait comme un manque.
    expect(comp.domaines().map((d) => d.domaine)).toEqual(['PIECES']);
    expect(comp.sansObjet().map((d) => d.domaine)).toEqual(['CRECHE']);
  });

  it('ne montre que trois actions, puis le reste sur demande', () => {
    const { comp } = creer();

    expect(comp.prioritaires()).toHaveLength(3);
    expect(comp.resteCache()).toBe(1);

    comp.toutAfficher.set(true);
    expect(comp.prioritaires()).toHaveLength(4);
  });

  it('colore les icônes des actions selon le domaine métier du point', () => {
    const { comp } = creer();

    expect(comp.couleurPoint(completude.manquants[0])).toBe('#7c3aed');
    expect(comp.couleurPoint(completude.manquants[1])).toBe('#e11d48');
    expect(
      comp.couleurPoint({
        ...completude.manquants[0],
        code: 'PIECE_CARNET_VACCINATION',
        libelle: 'Carnet de vaccination',
      }),
    ).toBe('#e11d48');
  });

  describe('rien à signaler', () => {
    /**
     * La déclaration est datée et signée sur la FICHE de l'élève : tant qu'il
     * n'existe pas, il n'y a personne à qui l'attribuer.
     */
    it('n’est pas proposé tant que l’élève n’existe pas', () => {
      const { comp } = creer();
      const allergies = completude.manquants[1];

      expect(allergies.rasPossible).toBe(true);
      expect(comp.peutMarquerRas(allergies)).toBe(false);
    });

    it('est proposé une fois l’élève créé, et met le score à jour', () => {
      api.completudeDossier.mockReturnValue(of({ ...completude, eleveId: 'e1' }));
      api.marquerRienASignaler.mockReturnValue(of({ ...completude, eleveId: 'e1', score: 73 }));
      const { comp } = creer();
      const allergies = completude.manquants[1];

      expect(comp.peutMarquerRas(allergies)).toBe(true);
      comp.marquerRas(allergies);

      expect(api.marquerRienASignaler).toHaveBeenCalledWith('e1', 'SANTE_ALLERGIES');
      expect(comp.completude()?.score).toBe(73);
    });

    it('ne s’applique jamais à un point qui l’interdit', () => {
      api.completudeDossier.mockReturnValue(of({ ...completude, eleveId: 'e1' }));
      const { comp } = creer();

      // Une pièce obligatoire ne se déclare pas « sans objet ».
      expect(comp.peutMarquerRas(completude.manquants[0])).toBe(false);
    });
  });

  describe('entretien de présentation', () => {
    it('ne présume aucune réponse : tout part « sans réponse »', () => {
      const { comp } = creer();

      // Ces champs valaient `false` : une question jamais posée partait donc
      // en REFUS, et la complétude la comptait comme renseignée — le score
      // montait sans que personne ait répondu.
      expect(comp.entretien().droitImage).toBeNull();
      expect(comp.entretien().reglementInterieurAccepte).toBeNull();
      expect(comp.entretien().modePaiement).toBeNull();
      expect(comp.reponseEntretien('droitImage')).toBe('');
    });

    it('distingue un refus explicite d’une absence de réponse', () => {
      const { comp } = creer();

      comp.changerReponseEntretien('droitImage', 'non');
      expect(comp.entretien().droitImage).toBe(false);
      expect(comp.reponseEntretien('droitImage')).toBe('non');

      comp.changerReponseEntretien('droitImage', '');
      expect(comp.entretien().droitImage).toBeNull();
    });

    it('énumère ce qui reste sans réponse et interdit la validation', () => {
      const { comp } = creer();

      expect(comp.entretienValidable()).toBe(false);
      expect(comp.reponsesManquantes()).toContain('Droit à l’image');
      expect(comp.reponsesManquantes()).toContain('Mode de paiement');

      for (const q of comp.questionsEntretien) {
        comp.changerReponseEntretien(q.cle, 'oui');
      }
      comp.changerModePaiement('annuel');
      comp.changerReponseEntretien('engagementAccepte', 'oui');

      expect(comp.reponsesManquantes()).toEqual([]);
      expect(comp.entretienValidable()).toBe(true);
    });

    it('active le bouton de validation quand toutes les réponses sont saisies à l’écran', async () => {
      const { fixture } = creer();
      fixture.detectChanges();

      const selects = Array.from(
        fixture.nativeElement.querySelectorAll<HTMLSelectElement>('.dos-entretien select'),
      );
      expect(selects).toHaveLength(9);

      const boutonValider = fixture.nativeElement.querySelector<HTMLButtonElement>(
        '.dos-entretien .dos-actions button:last-child',
      );
      expect(boutonValider?.disabled).toBe(true);

      for (const select of selects.slice(0, 7)) {
        select.value = 'oui';
        select.dispatchEvent(new Event('change'));
      }
      selects[7].value = 'annuel';
      selects[7].dispatchEvent(new Event('change'));
      selects[8].value = 'oui';
      selects[8].dispatchEvent(new Event('change'));

      await fixture.whenStable();
      fixture.detectChanges();

      expect(boutonValider?.disabled).toBe(false);
    });

    it('refuse de valider un entretien incomplet, même si on le demande', async () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok', valide: true }));
      const { comp } = creer();

      await comp.enregistrerEntretien(true);

      expect(api.enregistrerEntretien).not.toHaveBeenCalled();
    });

    it('enregistre un brouillon sans transformer les silences en refus', async () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok', valide: false }));
      const { comp } = creer();

      comp.changerReponseEntretien('vaccinationsAJour', 'oui');
      comp.changerModePaiement('annuel');
      comp.signataire.set('Mariam Traoré');
      await comp.enregistrerEntretien();

      expect(api.enregistrerEntretien).toHaveBeenCalledWith(
        'd1',
        expect.objectContaining({
          vaccinationsAJour: true,
          // Question non posée : elle reste ouverte, elle n'est pas refusée.
          droitImage: null,
          modePaiement: 'annuel',
          valide: false,
          signataireNom: 'Mariam Traoré',
        }),
      );
    });

    /**
     * L'entretien apporte consentements, santé et engagement d'un coup :
     * c'est le geste qui fait le plus monter le score. Laisser l'anneau figé
     * priverait la direction du seul retour qui récompense son effort.
     */
    it('rafraîchit le score dès l’entretien enregistré', async () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok', valide: false }));
      const { comp } = creer();
      api.detail.mockClear();
      api.completudeDossier.mockClear();
      api.completudeDossier.mockReturnValue(of({ ...completude, score: 91, bloquants: 0 }));

      await comp.enregistrerEntretien();

      expect(api.completudeDossier).toHaveBeenCalledWith('d1');
      expect(api.detail).toHaveBeenCalledWith('d1');
      expect(comp.completude()?.score).toBe(91);
      // Le ton suit : plus aucun point ne bloque.
      expect(comp.ton()).toBe('warn');
    });

    it('reflète un entretien déjà mené', () => {
      api.detail.mockReturnValue(
        of({
          ...dossier,
          autorisations: { droitImage: true, vaccinationsAJour: true },
          financier: { modePaiement: 'trimestriel', engagementAccepte: true },
          entretien: {
            faitLe: '2026-08-18T09:00:00.000Z',
            faitPar: 'bintou@ladoniso.ml',
            signataireNom: 'Adama Coulibaly',
          },
        }),
      );
      const { comp } = creer();

      expect(comp.entretien().droitImage).toBe(true);
      expect(comp.entretien().modePaiement).toBe('trimestriel');
      expect(comp.signataire()).toBe('Adama Coulibaly');
    });

    it('relit un brouillon même sans entretien attesté', () => {
      api.detail.mockReturnValue(
        of({
          ...dossier,
          // Réponses obtenues, entretien pas encore validé.
          autorisations: { vaccinationsAJour: true, droitImage: false },
          financier: null,
          entretien: null,
        }),
      );
      const { comp } = creer();

      // Sans cette relecture, ré-enregistrer aurait effacé le travail déjà fait.
      expect(comp.entretien().vaccinationsAJour).toBe(true);
      expect(comp.entretien().droitImage).toBe(false);
      expect(comp.entretien().reglementInterieurAccepte).toBeNull();
    });
  });

  describe('décision et inscription', () => {
    it('transmet le motif saisi avec la décision', async () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'REFUSE' }));
      const { comp } = creer();

      comp.motif.set('Effectif complet.');
      await comp.changerStatut(comp.dossier()!, 'REFUSE');

      expect(api.changerStatut).toHaveBeenCalledWith('d1', 'REFUSE', 'Effectif complet.');
    });

    it('revient à la liste une fois la décision prise', async () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'REFUSE' }));
      const { comp } = creer();
      const naviguer = jest.spyOn(TestBed.inject(Router), 'navigate');

      await comp.changerStatut(comp.dossier()!, 'REFUSE');

      expect(naviguer).toHaveBeenCalledWith(['/inscriptions']);
    });

    /**
     * Les identifiants ne transitent qu'une fois : la page ne doit pas se
     * refermer toute seule pendant que la direction les recopie.
     */
    it('affiche les accès ouverts et reste sur place', async () => {
      api.inscrire.mockReturnValue(
        of({
          message: 'Inscrit en PS A',
          eleveId: 'e1',
          sectionId: 's1',
          sectionNom: 'PS A',
          niveauDemande: 'PS',
          comptesParents: [
            {
              nomComplet: 'Mariam Traoré',
              email: 'm@ex.ml',
              statut: 'CREE',
              motDePasseTemporaire: 'Kfrb7Mzq4Xtn',
            },
          ],
        }),
      );
      const { comp } = creer();
      const naviguer = jest.spyOn(TestBed.inject(Router), 'navigate');

      await comp.inscrire(comp.dossier()!);

      expect(comp.comptesOuverts()).toHaveLength(1);
      expect(comp.aDesIdentifiants()).toBe(true);
      expect(naviguer).not.toHaveBeenCalled();
    });

    /**
     * Le cadre de route porte `isolation: isolate` : une surcouche en
     * `position: fixed` y reste enfermée et passe sous le bandeau. Le panneau
     * doit être un <dialog> réellement ouvert, pas un bloc simplement affiché.
     */
    it('présente la dérogation dans un <dialog> ouvert', async () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { code: 'DOSSIER_INCOMPLET', manquantes: ['Extrait de naissance'] },
        })),
      );
      const { fixture, comp } = creer();
      fixture.detectChanges();

      const dialogue: HTMLDialogElement = fixture.nativeElement.querySelector(
        'dialog[aria-label="Dossier incomplet"]',
      );
      expect(dialogue).toBeTruthy();
      expect(dialogue.open).toBe(false);

      await comp.inscrire(comp.dossier()!);
      fixture.detectChanges();

      expect(dialogue.open).toBe(true);
      expect(dialogue.textContent).toContain('Extrait de naissance');

      comp.abandonnerDerogation();
      fixture.detectChanges();

      expect(dialogue.open).toBe(false);
    });

    it('propose la dérogation quand le dossier est incomplet', async () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { code: 'DOSSIER_INCOMPLET', manquantes: ['Extrait de naissance'] },
        })),
      );
      const { comp } = creer();

      await comp.inscrire(comp.dossier()!);

      expect(comp.blocageCompletude()?.manquantes).toEqual(['Extrait de naissance']);
      expect(toast.error).not.toHaveBeenCalled();
    });

    /** L'entretien, lui, n'a pas de dérogation : le volet est sur la page. */
    it('renvoie un message quand l’entretien manque, sans dérogation', async () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { code: 'ENTRETIEN_REQUIS', message: 'L’entretien est requis.' },
        })),
      );
      const { comp } = creer();

      await comp.inscrire(comp.dossier()!);

      expect(comp.blocageCompletude()).toBeNull();
      expect(toast.error).toHaveBeenCalledWith('L’entretien est requis.');
    });
  });

  /**
   * Le glisser-déposer du tableau vise une décision : la page doit la mettre
   * en avant, sinon la direction cherche le bouton qu'elle venait de viser.
   */
  it('met en avant la décision visée depuis le tableau', () => {
    cibleUrl = 'REFUSE';
    const { comp } = creer();

    expect(comp.cibleProposee()).toBe('REFUSE');
  });

  it('signale un dossier introuvable au lieu d’une page vide', () => {
    api.detail.mockReturnValue(throwError(() => new Error('404')));
    const { fixture, comp } = creer();
    fixture.detectChanges();

    expect(comp.introuvable()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('introuvable');
  });

  describe('aller à la donnée manquante', () => {
    const point = (code: string) => ({
      code,
      domaine: 'X',
      libelle: code,
      action: 'Renseigner',
      poids: 1,
      bloquant: false,
      rasPossible: false,
      gain: 3,
    });

    it('rend cliquables les points que l’écran sait atteindre', () => {
      const { comp } = creer();

      expect(comp.estAtteignable(point('IDENTITE_LIEU_NAISSANCE'))).toBe(true);
      expect(comp.estAtteignable(point('ENTOURAGE_RESPONSABLE'))).toBe(true);
      // Les pièces et l'affectation de classe se règlent ailleurs sur l'écran,
      // mais restent atteignables.
      expect(comp.estAtteignable(point('PIECE_0'))).toBe(true);
      expect(comp.estAtteignable(point('PIECE_7'))).toBe(true);
      expect(comp.estAtteignable(point('IDENTITE_CLASSE'))).toBe(true);
    });

    it('laisse en texte simple ce qui ne se règle pas ici', () => {
      const { comp } = creer();

      // Photo et accès des parents n'ont aucun champ sur cet écran : un lien
      // promettrait un saut sans destination. Ils se traitent ailleurs.
      expect(comp.estAtteignable(point('IDENTITE_PHOTO'))).toBe(false);
      expect(comp.estAtteignable(point('ENTOURAGE_ACCES_FAMILLE'))).toBe(false);
    });

    it('emmène aux questions de l’entretien dès le stade dossier', () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();

      // Consentements, vaccinations et Doliprane ne s'écrivent qu'à
      // l'entretien avant l'admission : c'est là qu'il faut emmener.
      for (const code of [
        'ARTCI_DROIT_IMAGE',
        'ARTCI_REGLEMENT',
        'SANTE_VACCINATIONS',
        'SANTE_DOLIPRANE',
      ]) {
        expect(comp.estAtteignable(point(code))).toBe(true);
      }

      comp.allerAuPoint(point('ARTCI_DROIT_IMAGE'));
      fixture.detectChanges();

      const cible = fixture.nativeElement.querySelector('[data-ancre="ARTCI_DROIT_IMAGE"]');
      expect(cible).toBeTruthy();
      expect(cible.classList.contains('dd-vise')).toBe(true);
    });

    it('ne promet la santé qu’une fois l’enfant admis', () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();
      const charge = comp.dossier()!;

      comp.dossier.set({ ...charge, eleveId: null });
      expect(comp.estAtteignable(point('SANTE_ALLERGIES'))).toBe(false);

      comp.dossier.set({ ...charge, eleveId: 'e1' });
      expect(comp.estAtteignable(point('SANTE_ALLERGIES'))).toBe(true);
    });

    it('emmène au bloc des pièces, sans dépendre de leur ordre', () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();

      comp.allerAuPoint(point('PIECE_3'));
      fixture.detectChanges();

      const cible = fixture.nativeElement.querySelector('[data-ancre="PIECES"]');
      expect(cible).toBeTruthy();
      expect(cible.classList.contains('dd-vise')).toBe(true);
    });

    it('ne fait rien sur un point sans destination', () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();

      expect(() => comp.allerAuPoint(point('IDENTITE_PHOTO'))).not.toThrow();
      expect(fixture.nativeElement.querySelector('.dd-vise')).toBeNull();
    });
    /*
     * Garde-fou anti-dérive, au niveau de la PAGE cette fois — le pendant de
     * celui de la fiche.
     *
     * Un bloc renommé, déplacé ou passé derrière une condition rendait le
     * point « cliquable » sans destination : le clic ne faisait alors
     * strictement rien, sans erreur. C'est exactement le défaut qui a été
     * trouvé sur le bouton de dépôt de pièces du portail famille.
     */
    it('offre une destination réelle à chaque point annoncé atteignable', () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();

      const codesDePage = [
        'PIECE_0',
        'IDENTITE_CLASSE',
        'FINANCES_PREMIER_VERSEMENT',
        ...comp.questionsEntretien.map((q) => q.code),
      ];

      const sansDestination = codesDePage.filter((code) => {
        const cible = point(code);
        if (!comp.estAtteignable(cible)) return false;
        comp.allerAuPoint(cible);
        fixture.detectChanges();
        const vise = fixture.nativeElement.querySelector('.dd-vise');
        vise?.classList.remove('dd-vise');
        return !vise;
      });

      expect(sansDestination).toEqual([]);
    });
  });
  it('affiche une seule fiche famille et conserve les réponses en lecture seule après admission', () => {
    api.detail.mockReturnValue(
      of({
        ...dossier,
        statut: 'INSCRIT',
        eleveId: 'eleve1',
        autorisations: { droitImage: false },
      }),
    );
    const { fixture } = creer();
    fixture.detectChanges();
    const page = fixture.nativeElement;
    expect(page.querySelectorAll('app-fiche-edition')).toHaveLength(1);
    expect(page.querySelector('.dos-entretien select')).toBeNull();
    expect(page.querySelector('.dos-entretien').textContent).toContain('Droit à l’image');
    expect(page.querySelector('.dos-versement')).toBeNull();
    expect(page.textContent.match(/m@ex.ml/g)).toHaveLength(1);
  });

  describe('contrôle des paiements', () => {
    const preuve = {
      deposeParFamille: true,
      mimeType: 'image/png',
      nomOriginal: 'recu.png',
      deposeLe: '2026-07-12',
    };
    const depose = { ...dossier, montantAttendu: 40000, justificatifsVersement: [preuve] };

    it('exige un contrôle avant de valider le versement partiel de la première preuve', async () => {
      api.detail.mockReturnValue(of(depose));
      const { comp } = creer();
      comp.versementMontant.set(15000);
      await comp.enregistrerVersement();
      expect(api.enregistrerVersement).not.toHaveBeenCalled();
      expect(comp.paiementSuffisant()).toBe(false);
      URL.createObjectURL = jest.fn().mockReturnValue('blob:recu');
      api.blobJustificatif.mockReturnValue(of(new Blob(['recu'], { type: 'image/png' })));
      comp.ouvrirJustificatif(0);
      comp.versementMontant.set(45000);
      expect(comp.versementValide()).toBe(false);
      comp.versementMontant.set(15000);
      comp.versementMoyen.set('mobile_money');
      const versement = { montant: 15000, moyen: 'mobile_money', justificatifIndex: 0 };
      api.enregistrerVersement.mockReturnValue(
        of({ ...depose, financier: { premierVersement: versement } }),
      );
      await comp.enregistrerVersement();
      expect(api.enregistrerVersement).toHaveBeenCalledWith('d1', versement);
      expect(comp.paiementSuffisant()).toBe(true);
    });

    it('transmet le motif du refus sans enregistrer de versement', async () => {
      api.detail.mockReturnValue(of(depose));
      const { comp } = creer();
      comp.preuveChoisie.set(0);
      await comp.refuserPreuve();
      expect(api.refuserJustificatif).not.toHaveBeenCalled();
      comp.motifRefusPreuve.set('  Référence illisible ');
      api.refuserJustificatif.mockReturnValue(
        of({
          ...depose,
          justificatifsVersement: [{ ...preuve, motifRefus: 'Référence illisible' }],
        }),
      );
      await comp.refuserPreuve();
      expect(api.refuserJustificatif).toHaveBeenCalledWith('d1', 0, 'Référence illisible');
      expect(comp.preuveEnAttente()).toBe(false);
      expect(comp.paiementSuffisant()).toBe(false);
    });
  });

  describe('identifiants des parents', () => {
    const comptes = [
      {
        nomComplet: 'Amara Diaby',
        email: 'mr.amara.diaby@gmail.com',
        statut: 'RATTACHE' as const,
      },
      {
        nomComplet: 'Ali Ioiikhkh',
        email: 'briwinzin10@gmail.com',
        statut: 'CREE' as const,
        motDePasseTemporaire: 'Nnbypx38G8Dc',
      },
      {
        nomComplet: 'Sans adresse',
        email: null,
        statut: 'IGNORE' as const,
      },
    ];

    it('conserve les accès du parent déjà rattaché', async () => {
      const { comp } = creer();
      comp.comptesOuverts.set([{ ...comptes[0], motDePasseTemporaire: 'obsolete' }]);
      expect(comp.aDesIdentifiants()).toBe(false);
      await comp.envoyerIdentifiants();
      expect(api.envoyerIdentifiantsParents).not.toHaveBeenCalled();
    });

    it('n’envoie les accès qu’aux comptes créés', async () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();
      comp.comptesOuverts.set(comptes);
      api.envoyerIdentifiantsParents.mockReturnValue(of({ envoyes: 1, echecs: [] }));

      await comp.envoyerIdentifiants();

      const envoyes = api.envoyerIdentifiantsParents.mock.calls[0][1] as Array<{ email: string }>;
      expect(envoyes.map((d) => d.email)).toEqual(['briwinzin10@gmail.com']);
    });

    it('garde le panneau ouvert quand un envoi échoue', async () => {
      const { fixture, comp } = creer();
      fixture.detectChanges();
      comp.comptesOuverts.set(comptes);
      api.envoyerIdentifiantsParents.mockReturnValue(
        of({
          envoyes: 1,
          echecs: [{ email: 'briwinzin10@gmail.com', motif: 'Envoi refusé' }],
        }),
      );

      await comp.envoyerIdentifiants();

      // Le mot de passe provisoire n'existe nulle part ailleurs.
      expect(comp.comptesOuverts().length).toBeGreaterThan(0);
      expect(toast.error).toHaveBeenCalled();
    });
  });

  describe('confirmation des actions conséquentes', () => {
    it('n’inscrit pas l’enfant si la modale est annulée', async () => {
      const { comp } = creer();
      confirmSvc.confirm.mockResolvedValue(false);

      await comp.inscrire(comp.dossier()!);

      expect(api.inscrire).not.toHaveBeenCalled();
    });

    it('n’ajoute pas de modale par-dessus la dérogation', async () => {
      const { comp } = creer();
      api.inscrire.mockReturnValue(of({ message: 'ok', comptesParents: [] }));
      comp['blocageCompletude'].set({
        dossier: comp.dossier()!,
        manquantes: ['acte de naissance'],
      });

      comp.inscrireMalgreIncompletude();
      await Promise.resolve();

      // Le panneau d'incomplétude a déjà servi de confirmation : une modale
      // de plus ferait trois gestes pour une seule décision.
      expect(confirmSvc.confirm).not.toHaveBeenCalled();
      expect(api.inscrire).toHaveBeenCalledWith('d1', undefined, undefined, true);
    });

    it('n’envoie pas les identifiants si la modale est annulée', async () => {
      const { comp } = creer();
      confirmSvc.confirm.mockResolvedValue(false);

      await comp.envoyerIdentifiants();

      expect(api.envoyerIdentifiantsParents).not.toHaveBeenCalled();
    });

    it('enregistre le brouillon d’entretien sans rien demander', async () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok', valide: false }));
      const { comp } = creer();

      await comp.enregistrerEntretien();

      // Un brouillon se reprend : le confirmer à chaque frappe userait la
      // modale jusqu'à ce qu'on la clique sans lire.
      expect(confirmSvc.confirm).not.toHaveBeenCalled();
      expect(api.enregistrerEntretien).toHaveBeenCalled();
    });

    it('demande confirmation avant de VALIDER l’entretien', async () => {
      const { comp } = creer();
      // Sans un entretien réellement validable, la méthode sort avant la
      // modale et le test passerait sans rien prouver.
      for (const q of comp.questionsEntretien) {
        comp.changerReponseEntretien(q.cle, 'oui');
      }
      comp.changerModePaiement('annuel');
      comp.changerReponseEntretien('engagementAccepte', 'oui');
      expect(comp.entretienValidable()).toBe(true);
      confirmSvc.confirm.mockResolvedValue(false);

      await comp.enregistrerEntretien(true);

      expect(confirmSvc.confirm).toHaveBeenCalled();
      expect(api.enregistrerEntretien).not.toHaveBeenCalled();
    });
  });
  it('propose la reprise d’une inscription sans transmettre une nouvelle affectation', async () => {
    api.detail.mockReturnValue(
      of({
        ...dossier,
        statut: 'INSCRIT',
        eleveId: 'eleve1',
        synchronisationAdmissionRequise: true,
      }),
    );
    api.inscrire.mockReturnValue(
      of({
        message: 'Éléments repris',
        comptesParents: [],
        synchronisationAdmissionRequise: false,
      }),
    );
    const { comp, fixture } = creer();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Reprendre la finalisation');
    comp.niveauInscription.set('CM2');
    await comp.inscrire(comp.dossier()!);
    expect(api.inscrire).toHaveBeenCalledWith('d1', undefined, undefined, undefined);
    expect(confirmSvc.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: 'Reprendre la finalisation' }),
    );
  });

  it('annonce une inscription conservée lorsque sa finalisation reste en attente', async () => {
    api.inscrire.mockReturnValue(
      of({ message: 'Inscrit', comptesParents: [], synchronisationAdmissionRequise: true }),
    );
    const { comp } = creer();
    await comp.inscrire(comp.dossier()!);
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('L’enfant est inscrit'));
  });
});
