import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DossierDetailComponent } from './dossier-detail.component';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { ToastService } from '../../core/services/toast.service';

describe('DossierDetailComponent', () => {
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
  };
  const toast = { success: jest.fn(), error: jest.fn(), info: jest.fn() };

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
        { provide: ToastService, useValue: toast },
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
    it('part de cases toutes décochées, sans consentement présumé', () => {
      const { comp } = creer();

      // La fiche en ligne pré-cochait le droit à l'image : un accord jamais
      // donné, et le point le plus attaquable du dossier ARTCI.
      expect(comp.caseEntretien('droitImage')).toBe(false);
      expect(comp.caseEntretien('reglementInterieurAccepte')).toBe(false);
    });

    it('transmet les cases cochées et le signataire', () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok' }));
      const { comp } = creer();

      comp.basculerCaseEntretien('vaccinationsAJour', true);
      comp.changerModePaiement('annuel');
      comp.signataire.set('Mariam Traoré');
      comp.enregistrerEntretien();

      expect(api.enregistrerEntretien).toHaveBeenCalledWith(
        'd1',
        expect.objectContaining({
          vaccinationsAJour: true,
          // Non cochée : refusée, pas oubliée.
          droitImage: false,
          modePaiement: 'annuel',
          signataireNom: 'Mariam Traoré',
        }),
      );
    });

    /**
     * L'entretien apporte consentements, santé et engagement d'un coup :
     * c'est le geste qui fait le plus monter le score. Laisser l'anneau figé
     * priverait la direction du seul retour qui récompense son effort.
     */
    it('rafraîchit le score dès l’entretien enregistré', () => {
      api.enregistrerEntretien.mockReturnValue(of({ message: 'ok' }));
      const { comp } = creer();
      api.detail.mockClear();
      api.completudeDossier.mockClear();
      api.completudeDossier.mockReturnValue(of({ ...completude, score: 91, bloquants: 0 }));

      comp.enregistrerEntretien();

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

      expect(comp.caseEntretien('droitImage')).toBe(true);
      expect(comp.entretien().modePaiement).toBe('trimestriel');
      expect(comp.signataire()).toBe('Adama Coulibaly');
    });
  });

  describe('décision et inscription', () => {
    it('transmet le motif saisi avec la décision', () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'REFUSE' }));
      const { comp } = creer();

      comp.motif.set('Effectif complet.');
      comp.changerStatut(comp.dossier()!, 'REFUSE');

      expect(api.changerStatut).toHaveBeenCalledWith('d1', 'REFUSE', 'Effectif complet.');
    });

    it('revient à la liste une fois la décision prise', () => {
      api.changerStatut.mockReturnValue(of({ message: 'ok', statut: 'REFUSE' }));
      const { comp } = creer();
      const naviguer = jest.spyOn(TestBed.inject(Router), 'navigate');

      comp.changerStatut(comp.dossier()!, 'REFUSE');

      expect(naviguer).toHaveBeenCalledWith(['/inscriptions']);
    });

    /**
     * Les identifiants ne transitent qu'une fois : la page ne doit pas se
     * refermer toute seule pendant que la direction les recopie.
     */
    it('affiche les accès ouverts et reste sur place', () => {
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

      comp.inscrire(comp.dossier()!);

      expect(comp.comptesOuverts()).toHaveLength(1);
      expect(comp.aDesIdentifiants()).toBe(true);
      expect(naviguer).not.toHaveBeenCalled();
    });

    /**
     * Le cadre de route porte `isolation: isolate` : une surcouche en
     * `position: fixed` y reste enfermée et passe sous le bandeau. Le panneau
     * doit être un <dialog> réellement ouvert, pas un bloc simplement affiché.
     */
    it('présente la dérogation dans un <dialog> ouvert', () => {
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

      comp.inscrire(comp.dossier()!);
      fixture.detectChanges();

      expect(dialogue.open).toBe(true);
      expect(dialogue.textContent).toContain('Extrait de naissance');

      comp.abandonnerDerogation();
      fixture.detectChanges();

      expect(dialogue.open).toBe(false);
    });

    it('propose la dérogation quand le dossier est incomplet', () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { code: 'DOSSIER_INCOMPLET', manquantes: ['Extrait de naissance'] },
        })),
      );
      const { comp } = creer();

      comp.inscrire(comp.dossier()!);

      expect(comp.blocageCompletude()?.manquantes).toEqual(['Extrait de naissance']);
      expect(toast.error).not.toHaveBeenCalled();
    });

    /** L'entretien, lui, n'a pas de dérogation : le volet est sur la page. */
    it('renvoie un message quand l’entretien manque, sans dérogation', () => {
      api.inscrire.mockReturnValue(
        throwError(() => ({
          error: { code: 'ENTRETIEN_REQUIS', message: 'L’entretien est requis.' },
        })),
      );
      const { comp } = creer();

      comp.inscrire(comp.dossier()!);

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
});
