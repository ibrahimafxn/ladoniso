import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { SanteComponent } from './sante.component';
import { SanteApiService } from '../../core/services/sante-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

const ELEVES: Eleve[] = [
  {
    _id: 'el1',
    ecoleId: 'e1',
    prenom: 'Awa',
    nom: 'Diallo',
    dateNaissance: '2020-01-01',
    actif: true,
  },
  {
    _id: 'el2',
    ecoleId: 'e1',
    prenom: 'Moussa',
    nom: 'Keita',
    dateNaissance: '2021-05-10',
    actif: true,
  },
];

describe('SanteComponent', () => {
  let santeApi: {
    getBySante: jest.Mock;
    getByEleve: jest.Mock;
    getSante: jest.Mock;
    save: jest.Mock;
    updateSante: jest.Mock;
    proposerCorrectionParent: jest.Mock;
  };
  let elevesApi: { getEleves: jest.Mock };
  let sectionsApi: { getByEcole: jest.Mock };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    santeApi = {
      getBySante: jest.fn().mockReturnValue(of(null)),
      getByEleve: jest.fn().mockReturnValue(of(null)),
      getSante: jest
        .fn()
        .mockReturnValue(
          of({ allergies: '', pathologies: '', traitements: '', medecinContact: '' }),
        ),
      save: jest.fn().mockReturnValue(of({})),
      updateSante: jest.fn().mockReturnValue(of({})),
      proposerCorrectionParent: jest.fn().mockReturnValue(of({ statut: 'en_attente' })),
    };
    elevesApi = { getEleves: jest.fn().mockReturnValue(of(ELEVES)) };
    sectionsApi = { getByEcole: jest.fn().mockReturnValue(of([])) };
    authService = {
      currentUser: jest.fn().mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['DIRECTEUR'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [SanteComponent],
      providers: [
        provideRouter([]),
        { provide: SanteApiService, useValue: santeApi },
        { provide: ElevesApiService, useValue: elevesApi },
        { provide: SectionsApiService, useValue: sectionsApi },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(SanteComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge la liste des élèves au démarrage', () => {
    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();

    expect(elevesApi.getEleves).toHaveBeenCalledWith('e1');
    expect(fixture.componentInstance.eleves()).toEqual(ELEVES);
  });

  it('affiche aussi les élèves sans dossier santé renseigné', () => {
    santeApi.getSante
      .mockReturnValueOnce(of(null))
      .mockReturnValueOnce(
        of({ allergies: '', pathologies: 'Asthme', traitements: '', medecinContact: '' }),
      );

    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.eleves()).toEqual(ELEVES);
    expect(fixture.componentInstance.stats().total).toBe(2);
    expect(fixture.componentInstance.stats().avecPathologies).toBe(1);
  });

  it('continue la liste si une fiche santé individuelle ne peut pas être lue', () => {
    santeApi.getSante.mockReturnValueOnce(throwError(() => new Error('decrypt')));
    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBeNull();
    expect(fixture.componentInstance.rows()).toHaveLength(2);
    expect(fixture.componentInstance.rows()[0].sante.allergies).toBe('');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('affiche une erreur si le chargement des élèves échoue', () => {
    elevesApi.getEleves.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe('Impossible de charger la liste des élèves.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it('isole la fiche indisponible côté parent et permet de réessayer', () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'PARENT');
    santeApi.getSante.mockReturnValueOnce(throwError(() => new Error('offline')));
    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(page.eleves()).toEqual([ELEVES[1]]);
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Awa');
    page.openFiche('el1');
    expect(page.view()).toBe('liste');
    fixture.nativeElement.querySelector('[role=alert] button').click();
    expect(page.unavailable()).toEqual([]);
    expect(page.eleves()).toEqual(ELEVES);
  });

  it('annule une confirmation si le parent change de fiche', async () => {
    (authService.hasRole as jest.Mock).mockImplementation((role) => role === 'PARENT');
    const fixture = TestBed.createComponent(SanteComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.openFiche('el1');
    page.enableEdit();
    const pending = page.saveSante();
    page.openFiche('el2');
    await pending;
    expect(santeApi.proposerCorrectionParent).not.toHaveBeenCalled();
  });
});
