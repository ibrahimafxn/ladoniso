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
