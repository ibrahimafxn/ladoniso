import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { EleveDetailComponent } from './eleve-detail.component';
import { ElevesApiService, Eleve } from '../../../core/services/eleves-api.service';
import { FamilleApiService } from '../../../core/services/famille-api.service';
import { ConsentsApiService } from '../../../core/services/consentements-api.service';
import { AppreciationsApiService } from '../../../core/services/appreciations-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { DossiersApiService } from '../../../core/services/dossiers-api.service';
import { Router } from '@angular/router';
import { ConfirmService } from '../../../core/services/confirm.service';
import { TranslationService } from '../../../core/services/translation.service';
import { translationStub } from '../../../../testing/translation-stub';

const MOCK_ELEVE: Eleve = {
  _id: 'id1',
  ecoleId: 'ecole1',
  prenom: 'Awa',
  nom: 'Diallo',
  dateNaissance: '2020-01-01',
  genre: 'Fille',
  actif: true,
  inscritCantine: false,
  nationalite: 'CI',
};

describe('EleveDetailComponent', () => {
  let elevesApi: { getEleve: jest.Mock; updateEleve: jest.Mock; toggleCantine: jest.Mock };
  let dossiersApi: { dossierDeLEleve: jest.Mock };
  // `currentUser` est un signal côté service : un jest.fn() ne s'y assigne
  // pas sans mentir au compilateur. On type le double par ce qu'il EST.
  let authService: { currentUser: jest.Mock; hasRole: jest.Mock };

  beforeEach(async () => {
    elevesApi = {
      getEleve: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
      updateEleve: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
      toggleCantine: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
    };
    dossiersApi = { dossierDeLEleve: jest.fn().mockReturnValue(of(null)) };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'ecole1', userId: 'u1', roles: ['DIRECTEUR'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [EleveDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ElevesApiService, useValue: elevesApi },
        {
          provide: FamilleApiService,
          useValue: {
            getResponsables: jest.fn().mockReturnValue(of([])),
            getParents: jest.fn().mockReturnValue(of([])),
            updateResponsables: jest.fn().mockImplementation((_id, liste) => of(liste)),
            listUsers: jest.fn().mockReturnValue(of([])),
          },
        },
        {
          provide: ConsentsApiService,
          useValue: { getByEleve: jest.fn().mockReturnValue(of(null)) },
        },
        {
          provide: AppreciationsApiService,
          useValue: { getByEleve: jest.fn().mockReturnValue(of([])) },
        },
        { provide: DossiersApiService, useValue: dossiersApi },
        { provide: AuthService, useValue: authService as unknown as AuthService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it.each(['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'PARENT'])(
    'affiche les transferts uniquement à la direction et aux admins (%s)',
    (role) => {
      authService.hasRole.mockImplementation((r) => r === role);
      const fixture = TestBed.createComponent(EleveDetailComponent);
      fixture.componentInstance.eleve.set({ ...MOCK_ELEVE, sectionId: 'cp' });
      fixture.detectChanges();
      expect(!!fixture.nativeElement.querySelector('app-transfert-classe')).toBe(
        role === 'DIRECTEUR' || role === 'ADMIN',
      );
    },
  );

  it('propose le compte déjà rattaché sans rôle pour associer un tuteur sans doublon', () => {
    const comp = TestBed.createComponent(EleveDetailComponent).componentInstance;
    const parent = {
      _id: 'u1',
      nom: 'Koné',
      prenom: 'Awa',
      email: 'a@example.org',
      roles: ['PARENT'],
      createdAt: '2026-01-01',
    };
    comp.responsables.set([
      { id: 'r1', nom: 'Koné', prenom: 'Awa', type: 'tuteur', autoriteParentale: true },
    ]);
    comp.parents.set([parent, { ...parent, _id: 'u2', responsableType: 'pere' }]);
    comp.allParents.set([parent, { ...parent, _id: 'u2' }]);
    expect(comp.responsablesLiables().map((r) => r.type)).toEqual(['tuteur']);
    expect(comp.filteredParents().map((p) => p._id)).toEqual(['u1']);
  });

  const responsable = {
    id: 'r1',
    userId: 'u1',
    nom: 'Koné',
    prenom: 'Awa',
    type: 'mere' as const,
    autoriteParentale: false,
    telephone: '+22370000099',
    email: 'contact@example.org',
    emailConnexion: 'connexion@example.org',
    adresse: 'Rue 1',
    situationFamiliale: 'Mariée',
    versionCompte: 'version1',
  };

  it('ouvre le formulaire prérempli et modifie uniquement le responsable lié, sans doublon', async () => {
    authService.hasRole.mockImplementation((role) => role === 'DIRECTEUR');
    const api = TestBed.inject(FamilleApiService);
    const fixture = TestBed.createComponent(EleveDetailComponent);
    const comp = fixture.componentInstance;
    comp.eleve.set(MOCK_ELEVE);
    comp.responsables.set([responsable]);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.ed-resp-card .ed-resp-actions button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#resp-connexion').readOnly).toBe(true);
    expect(fixture.nativeElement.querySelector('#resp-connexion').value).toBe(
      responsable.emailConnexion,
    );
    expect(fixture.nativeElement.querySelector('#resp-contact').value).toBe(responsable.email);
    expect(fixture.nativeElement.querySelector('#resp-lien').value).toBe('mere');
    expect(fixture.nativeElement.querySelector('#resp-situationFamiliale').value).toBe('Mariée');
    expect(comp.respAutorite()).toBe(false);
    expect(comp.respAdresse()).toBe('Rue 1');
    expect(comp.respSituation()).toBe('Mariée');
    comp.id = 'id1';
    comp.respEmail.set('autre@example.org');
    comp.respPrenom.set('Aya');
    await comp.enregistrerResponsable();
    expect(comp.responsables()).toEqual([
      { ...responsable, prenom: 'Aya', email: 'autre@example.org' },
    ]);
    expect(api.getParents).toHaveBeenCalledWith('id1');
    expect(comp.showResponsableForm()).toBe(false);
    comp.ouvrirResponsable();
    expect(comp.respConnexion()).toBeUndefined();
    expect(comp.respEmail()).toBe('');
    expect(comp.respAutorite()).toBe(true);
  });

  it('garde la saisie après un conflit de modification, puis permet d’annuler', async () => {
    const comp = TestBed.createComponent(EleveDetailComponent).componentInstance;
    const api = TestBed.inject(FamilleApiService);
    jest
      .mocked(api.updateResponsables)
      .mockReturnValue(throwError(() => ({ error: { message: 'Rechargez la fiche.' } })));
    comp.responsables.set([responsable]);
    comp.ouvrirResponsable(responsable);
    comp.respNom.set('Diallo');
    await comp.enregistrerResponsable();
    expect(comp.respErreur()).toBe('Rechargez la fiche.');
    expect(comp.showResponsableForm()).toBe(true);
    expect(comp.respNom()).toBe('Diallo');
    comp.fermerResponsable();
    expect(comp.responsables()).toEqual([responsable]);
  });

  it('réutilise les coordonnées de la fiche direction et conserve l’identifiant stable', () => {
    authService.hasRole.mockImplementation((role) => role === 'DIRECTEUR');
    const { id, ...r } = responsable;
    elevesApi.getEleve.mockReturnValue(
      of({ ...MOCK_ELEVE, responsablesLegaux: [{ ...r, _id: id }] }),
    );
    const comp = TestBed.createComponent(EleveDetailComponent).componentInstance;
    comp.id = 'id1';
    comp.loadEleve();
    expect(comp.responsables()).toEqual([responsable]);
    expect(TestBed.inject(FamilleApiService).getResponsables).not.toHaveBeenCalled();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it("charge l'élève au démarrage si un id est fourni", () => {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    fixture.componentInstance.id = 'id1';
    fixture.detectChanges();

    expect(elevesApi.getEleve).toHaveBeenCalledWith('id1');
    expect(fixture.componentInstance.eleve()).toEqual(MOCK_ELEVE);
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('ne fait pas de requête si id est absent', () => {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    fixture.componentInstance.id = '';
    fixture.detectChanges();

    expect(elevesApi.getEleve).not.toHaveBeenCalled();
  });

  it('affiche une erreur si le chargement échoue', () => {
    elevesApi.getEleve.mockReturnValue(throwError(() => new Error('404')));
    const fixture = TestBed.createComponent(EleveDetailComponent);
    fixture.componentInstance.id = 'id1';
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe('Impossible de charger le dossier.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('enregistre les modifications après confirmation', async () => {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    const component = fixture.componentInstance;
    component.id = 'id1';
    fixture.detectChanges();
    component.startEdit();
    component.prenom.set('  Aminata  ');

    await component.saveEdit();

    expect(elevesApi.updateEleve).toHaveBeenCalledWith(
      'id1',
      expect.objectContaining({
        prenom: 'Aminata',
        nom: 'Diallo',
        dateNaissance: '2020-01-01',
        genre: 'Fille',
        nationalite: 'CI',
      }),
    );
    expect(component.editMode()).toBe(false);
    expect(component.editSuccess()).toContain('enregistré');
  });

  it("bloque l'enregistrement si un champ obligatoire est vide", async () => {
    const fixture = TestBed.createComponent(EleveDetailComponent);
    const component = fixture.componentInstance;
    component.id = 'id1';
    fixture.detectChanges();
    component.startEdit();
    component.prenom.set('');

    await component.saveEdit();

    expect(elevesApi.updateEleve).not.toHaveBeenCalled();
    expect(component.editError()).toContain('obligatoires');
  });

  describe('aiguillage fiche ou dossier', () => {
    function monter(dossier: unknown, role = 'DIRECTEUR') {
      dossiersApi.dossierDeLEleve.mockReturnValue(of(dossier));
      (authService.hasRole as jest.Mock).mockImplementation((r) => r === role);
      const fixture = TestBed.createComponent(EleveDetailComponent);
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      fixture.componentInstance.id = 'id1';
      fixture.detectChanges();
      return navigate;
    }

    it("ouvre le dossier quand l'instruction n'est pas terminée", () => {
      const navigate = monter({ id: 'dos1', statut: 'EN_INSTRUCTION', typeDemande: 'INSCRIPTION' });

      // `replaceUrl` : sans lui, le bouton Retour du navigateur ramènerait
      // sur la fiche, qui redirigerait aussitôt — l'utilisateur serait pris.
      expect(navigate).toHaveBeenCalledWith(['/inscriptions', 'dos1'], {
        replaceUrl: true,
      });
    });

    it('reste sur la fiche pour un élève inscrit', () => {
      const navigate = monter({ id: 'dos1', statut: 'INSCRIT', typeDemande: 'INSCRIPTION' });

      expect(navigate).not.toHaveBeenCalled();
    });

    it('reste sur la fiche pour un dossier refusé ou annulé', () => {
      expect(
        monter({ id: 'dos1', statut: 'REFUSE', typeDemande: 'INSCRIPTION' }),
      ).not.toHaveBeenCalled();
    });

    it("reste sur la fiche quand l'élève vient d'un import", () => {
      const navigate = monter(null);

      expect(navigate).not.toHaveBeenCalled();
    });

    it('laisse la fiche visible pendant une réinscription', () => {
      // L'enfant est en classe cette année : sa fiche porte bulletins et
      // appréciations, c'est elle qu'on vient voir.
      const navigate = monter({
        id: 'dos1',
        statut: 'EN_INSTRUCTION',
        typeDemande: 'REINSCRIPTION',
      });

      expect(navigate).not.toHaveBeenCalled();
    });

    it("n'interroge pas la route direction pour un enseignant", () => {
      const navigate = monter(
        { id: 'dos1', statut: 'SOUMIS', typeDemande: 'INSCRIPTION' },
        'ENSEIGNANT',
      );

      expect(dossiersApi.dossierDeLEleve).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
