import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { MonDossierComponent } from './mon-dossier.component';
import { DossiersApiService } from '../../core/services/dossiers-api.service';
import { DossierAutorisationsFamilleApiService } from '../../core/services/dossier-autorisations-famille-api.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/auth/auth.service';
import { Router } from '@angular/router';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';

describe('MonDossierComponent', () => {
  const resume = {
    id: 'd1',
    numeroDossier: 'INS-2026-00042',
    anneeScol: '2026-2027',
    typeDemande: 'INSCRIPTION',
    niveauDemande: 'PS',
    statut: 'EN_INSTRUCTION',
    motifDecision: null,
    enfantNomComplet: 'Awa Coulibaly',
    premierVersementRecu: false,
    inscrit: false,
    misAJourLe: '2026-08-18T09:00:00.000Z',
  };

  const detail = {
    ...resume,
    categorie: 'MATERNELLE',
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
    responsables: [
      {
        type: 'mere',
        prenom: 'Mariam',
        nom: 'Traoré',
        telephone: '+223700',
        email: 'm@ex.ml',
      },
    ],
    contactsUrgence: [{ nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+223701' }],
    personnesAutorisees: [],
    creche: null,
    financier: {
      modePaiement: 'mensuel',
      engagementAccepte: true,
      premierVersement: null,
    },
    entretienFaitLe: null,
    pieces: [
      {
        id: 'p1',
        code: 'ACTE_NAISSANCE',
        libelle: 'Extrait de naissance',
        obligatoire: true,
        statut: 'ATTENDUE',
        motifRefus: null,
        deposes: 0,
        attendus: 1,
      },
    ],
    modifiable: true,
    misAJourLe: '2026-08-18T09:00:00.000Z',
  };

  const completude = {
    score: 82,
    bloquants: 1,
    calculeLe: '2026-08-18T09:00:00.000Z',
    eleveId: null,
    nomComplet: 'Awa Coulibaly',
    domaines: [],
    manquants: [
      {
        code: 'FINANCES_PREMIER_VERSEMENT',
        domaine: 'FINANCES',
        libelle: 'Premier versement des frais d’inscription',
        action: 'Encaisser et enregistrer le premier versement',
        gain: 5,
        bloquant: true,
        rasPossible: false,
      },
    ],
  };

  const autorisationsVue = {
    modifiable: true,
    autorisations: {
      vaccinationsAJour: null,
      autorisationDoliprane: null,
      droitImage: null,
      activitesSorties: null,
      retraitParPersonnesAutorisees: null,
      initiationIslamique: null,
      reglementInterieurAccepte: null,
    },
  };

  const api = {
    mesDossiersFamille: jest.fn(),
    detailFamille: jest.fn(),
    completudeFamille: jest.fn(),
    majDossierFamille: jest.fn(),
  };

  const autorisationsApi = {
    lire: jest.fn(),
    mettreAJour: jest.fn(),
  };

  const toast = { success: jest.fn(), error: jest.fn() };
  const anneeScolaireActive = {
    fallback: jest.fn(() => '2026-2027'),
    resolve: jest.fn(() => of('2026-2027')),
  };

  function creer(idRoute: string | null = null, queryParams: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      imports: [MonDossierComponent],
      providers: [
        provideRouter([]),
        { provide: DossiersApiService, useValue: api },
        { provide: DossierAutorisationsFamilleApiService, useValue: autorisationsApi },
        { provide: ToastService, useValue: toast },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleSlug: 'ladoniso' }) },
        },
        { provide: AnneeScolaireActiveService, useValue: anneeScolaireActive },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => idRoute },
              queryParamMap: { get: (cle: string) => queryParams[cle] ?? null },
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(MonDossierComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.resetTestingModule();
    api.detailFamille.mockReturnValue(of(detail));
    api.completudeFamille.mockReturnValue(of(completude));
    autorisationsApi.lire.mockReturnValue(of(autorisationsVue));
    autorisationsApi.mettreAJour.mockReturnValue(of(autorisationsVue));
    anneeScolaireActive.fallback.mockReturnValue('2026-2027');
    anneeScolaireActive.resolve.mockReturnValue(of('2026-2027'));
  });

  it('ouvre directement le dossier quand il n’y en a qu’un', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer();

    expect(api.detailFamille).toHaveBeenCalledWith('d1');
    expect(autorisationsApi.lire).toHaveBeenCalledWith('d1');
    expect(fixture.componentInstance.dossier()?.numeroDossier).toBe('INS-2026-00042');
  });

  it("revient de la fiche ouverte vers l'accueil dossiers avec les deux actions", () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    const fixture = creer();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    const retour: HTMLButtonElement = fixture.nativeElement.querySelector('.dn-retour');
    retour.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.dossier()).toBeNull();
    expect(fixture.componentInstance.accueilDossiers()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Vos dossiers d’inscription');
    expect(fixture.nativeElement.textContent).toContain('Dossier d’inscription 2026-2027');
    expect(fixture.nativeElement.textContent).toContain('Mes dossiers d’inscription');
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { accueil: '1', liste: null },
      queryParamsHandling: 'merge',
    });
  });

  /*
   * Le compte fraîchement créé par code WhatsApp n'a AUCUN numéro de dossier :
   * le parcours normal est de remplir le formulaire. Réclamer un numéro
   * d'entrée de jeu laissait ces parents sans issue.
   */
  it('met le formulaire d’inscription en premier quand le compte n’a pas de dossier', () => {
    api.mesDossiersFamille.mockReturnValue(of([]));

    const fixture = creer();

    expect(api.detailFamille).not.toHaveBeenCalled();
    const lien: HTMLAnchorElement = fixture.nativeElement.querySelector('a.md-btn--primaire');
    expect(lien.textContent).toContain('Dossier d’inscription 2026-2027');
    expect(lien.getAttribute('href')).toContain('inscription');
    expect(fixture.nativeElement.querySelector('#num')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('J’ai déjà déposé un dossier');
  });

  it('remplace le rattachement manuel par un accès direct aux dossiers du parent', () => {
    api.mesDossiersFamille.mockReturnValue(of([]));

    const fixture = creer();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));
    const bouton: HTMLButtonElement = fixture.nativeElement.querySelector('button.md-btn--fantome');

    expect(bouton.textContent).toContain('Mes dossiers d’inscription');
    expect(fixture.nativeElement.querySelector('#num')).toBeNull();
    expect(fixture.nativeElement.querySelector('#ddn')).toBeNull();

    bouton.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.listeDemandee()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Aucun dossier rattaché');
    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: { liste: '1' },
      queryParamsHandling: 'merge',
    });
  });

  it("affiche la liste des dossiers quand l'accès direct demande la liste", () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer(null, { liste: '1' });

    expect(api.detailFamille).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Mes dossiers d’inscription');
    expect(fixture.nativeElement.textContent).toContain('INS-2026-00042');
  });

  it('signale le versement attendu tant que rien n’est encaissé', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer();

    expect(fixture.componentInstance.versementAttendu()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Le premier versement des frais d’inscription n’a pas encore été enregistré',
    );
  });

  it('affiche le même point bloquant que la direction', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer();

    expect(fixture.nativeElement.textContent).toContain(
      'Premier versement des frais d’inscription',
    );
    expect(fixture.componentInstance.ton()).toBe('bloc');
  });

  it('remplace les consignes internes par une action claire pour le parent', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.completudeFamille.mockReturnValue(
      of({
        ...completude,
        manquants: [
          {
            code: 'SANTE_DOLIPRANE',
            domaine: 'SANTE',
            libelle: 'Autorisation de soins d’urgence',
            action: 'Recueillir l’autorisation Doliprane à l’entretien',
            gain: 5,
            bloquant: true,
            rasPossible: false,
          },
        ],
      }),
    );

    const fixture = creer();
    const texte: string = fixture.nativeElement.textContent;

    expect(texte).toContain('Donner ou refuser l’autorisation de soins d’urgence');
    expect(texte).toContain('Répondre');
    expect(texte).not.toContain('Recueillir l’autorisation Doliprane à l’entretien');
  });

  it('enregistre un refus explicite sans le transformer en valeur manquante', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    const apres = {
      ...autorisationsVue,
      autorisations: {
        ...autorisationsVue.autorisations,
        autorisationDoliprane: false,
        droitImage: true,
      },
    };
    autorisationsApi.mettreAJour.mockReturnValue(of(apres));

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.commencerEditionAutorisations();
    comp.choisirAutorisation('autorisationDoliprane', false);
    comp.choisirAutorisation('droitImage', true);
    comp.enregistrerAutorisations();

    expect(autorisationsApi.mettreAJour).toHaveBeenCalledWith('d1', {
      autorisationDoliprane: false,
      droitImage: true,
    });
    expect(comp.autorisations()?.autorisations.autorisationDoliprane).toBe(false);
    expect(api.completudeFamille).toHaveBeenCalledTimes(2);
  });

  it('ouvre le formulaire existant depuis le point personne autorisée au retrait', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.traiterPoint({
      code: 'ENTOURAGE_RETRAIT',
      domaine: 'ENTOURAGE',
      libelle: 'Personne autorisée au retrait',
      action: 'Indiquer qui peut venir chercher l’enfant',
      gain: 5,
      bloquant: true,
      rasPossible: false,
    });

    expect(comp.edition()).toBe(true);
    expect(comp.brouillon()).not.toBeNull();
  });

  /*
   * La liste blanche vit côté serveur — mais l'écran ne doit même pas
   * proposer d'envoyer ce qui sera écarté : un champ qui semble modifiable
   * et ne l'est pas est pire qu'un champ absent.
   */
  it('n’envoie ni la classe demandée ni la date de naissance', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.majDossierFamille.mockReturnValue(of(detail));

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.commencerEdition();
    comp.enregistrer();

    const patch = api.majDossierFamille.mock.calls[0][1] as Record<string, Record<string, unknown>>;
    expect(patch.niveauDemande).toBeUndefined();
    expect(patch.enfant.dateNaissance).toBeUndefined();
    expect(patch.enfant.villeNaissance).toBe('Bamako');
  });

  it('n’envoie pas une ligne de responsable ouverte puis abandonnée', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.majDossierFamille.mockReturnValue(of(detail));

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.commencerEdition();
    comp.ajouterResponsable();
    comp.enregistrer();

    const patch = api.majDossierFamille.mock.calls[0][1] as {
      responsables: unknown[];
    };
    expect(patch.responsables).toHaveLength(1);
  });

  it('transmet le responsable manquant que la famille déclare', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.majDossierFamille.mockReturnValue(of(detail));

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.commencerEdition();
    comp.ajouterResponsable();
    const brouillon = comp.brouillon()!;
    const ajoute = brouillon.responsables[brouillon.responsables.length - 1];
    ajoute.prenom = 'Adama';
    ajoute.nom = 'Coulibaly';
    ajoute.telephone = '+22370000001';
    comp.enregistrer();

    const patch = api.majDossierFamille.mock.calls[0][1] as {
      responsables: Array<Record<string, unknown>>;
    };
    expect(patch.responsables).toHaveLength(2);
    expect(patch.responsables[1]).toMatchObject({
      type: 'pere',
      prenom: 'Adama',
      telephone: '+22370000001',
    });
  });

  it('ferme la correction quand l’école a décidé', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.detailFamille.mockReturnValue(of({ ...detail, modifiable: false }));
    autorisationsApi.lire.mockReturnValue(of({ ...autorisationsVue, modifiable: false }));

    const fixture = creer();

    expect(fixture.componentInstance.modifiable()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('ne sont plus modifiables en ligne');
  });

  it('renvoie au dépôt de pièces avec le slug et le couple prérempli', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));

    const fixture = creer();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    fixture.componentInstance.allerAuxPieces();

    expect(navigate).toHaveBeenCalledWith(['/suivi-dossier', 'ladoniso'], {
      queryParams: {
        numeroDossier: 'INS-2026-00042',
        dateNaissance: '2023-04-12',
      },
    });
  });

  it('cache le bouton de dépôt pendant la vérification et conserve l’état visible', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.detailFamille.mockReturnValue(
      of({
        ...detail,
        pieces: [
          {
            ...detail.pieces[0],
            statut: 'DEPOSEE',
            deposes: 1,
          },
        ],
      }),
    );

    const fixture = creer();

    expect(fixture.componentInstance.piecesAEnvoyer()).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('Reçue, en cours de vérification');
    expect(fixture.nativeElement.textContent).not.toContain('Déposer mes documents');
  });

  it('n’interroge plus le score ni les autorisations une fois l’enfant inscrit', () => {
    api.mesDossiersFamille.mockReturnValue(of([{ ...resume, inscrit: true }]));
    api.detailFamille.mockReturnValue(of({ ...detail, inscrit: true, modifiable: true }));

    const fixture = creer();

    expect(api.completudeFamille).not.toHaveBeenCalled();
    expect(autorisationsApi.lire).not.toHaveBeenCalled();
    expect(fixture.componentInstance.modifiable()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Votre enfant est inscrit');
    expect(fixture.nativeElement.textContent).not.toContain('Corriger ces informations');
  });

  it('propose de réessayer plutôt que de rattacher un dossier déjà lié', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.detailFamille.mockReturnValue(throwError(() => new Error('réseau')));

    const fixture = creer();

    const texte: string = fixture.nativeElement.textContent;
    expect(texte).toContain('Dossier momentanément indisponible');
    expect(texte).not.toContain('Aucun dossier rattaché');
  });

  it('reste lisible si le score ne peut pas être calculé', () => {
    api.mesDossiersFamille.mockReturnValue(of([resume]));
    api.completudeFamille.mockReturnValue(throwError(() => new Error('500')));

    const fixture = creer();

    expect(fixture.componentInstance.completude()).toBeNull();
    expect(fixture.componentInstance.dossier()).not.toBeNull();
  });
});
