import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { EleveDetailComponent } from './eleve-detail.component';
import { ElevesApiService, Eleve } from '../../../core/services/eleves-api.service';
import { FamilleApiService } from '../../../core/services/famille-api.service';
import { ConsentsApiService } from '../../../core/services/consentements-api.service';
import { AppreciationsApiService } from '../../../core/services/appreciations-api.service';
import { AuthService } from '../../../core/auth/auth.service';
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
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    elevesApi = {
      getEleve: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
      updateEleve: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
      toggleCantine: jest.fn().mockReturnValue(of(MOCK_ELEVE)),
    };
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
        { provide: AuthService, useValue: authService },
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
});
