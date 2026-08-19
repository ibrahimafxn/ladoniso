import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AffectationClassesComponent } from './affectation-classes.component';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/services/toast.service';

/**
 * Ce qui se joue ici : la PROPOSITION. Affecter deux cents enfants un par un
 * est irréaliste ; proposer la classe d'après l'âge rend le geste tenable, à
 * condition que la proposition reste discutable et jamais imposée.
 */
describe('AffectationClassesComponent', () => {
  const classes = [
    {
      _id: 'ps',
      nom: 'Petite Section',
      niveau: 'PS',
      capacite: 25,
      anneeScol: '2026-2027',
      active: true,
    },
    {
      _id: 'cp',
      nom: 'CP',
      niveau: 'CP',
      capacite: 2,
      anneeScol: '2026-2027',
      active: true,
    },
  ];

  const api = {
    getByEcole: jest.fn(),
    elevesSansClasse: jest.fn(),
    affecterEnLot: jest.fn(),
  };
  const toast = { success: jest.fn(), error: jest.fn() };

  function creer() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AffectationClassesComponent],
      providers: [
        provideRouter([]),
        { provide: SectionsApiService, useValue: api },
        { provide: ToastService, useValue: toast },
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ ecoleId: 'e1' }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(AffectationClassesComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    api.getByEcole.mockReturnValue(of(classes));
    api.affecterEnLot.mockReturnValue(of({ affectes: 1, refuses: [] }));
  });

  it('propose la classe correspondant à l’âge de l’enfant', () => {
    // Né en 2023 → Petite Section à la rentrée 2026 (2026 − 3).
    api.elevesSansClasse.mockReturnValue(
      of([
        { _id: 'e1', prenom: 'Awa', nom: 'Coulibaly', dateNaissance: '2023-04-12' },
      ]),
    );

    const fixture = creer();

    expect(fixture.componentInstance.lignes()[0].sectionId).toBe('ps');
    expect(fixture.componentInstance.lignes()[0].propose).toBe(true);
  });

  it('ne propose rien quand la date de naissance manque', () => {
    // Deviner reviendrait à décider à la place de la direction.
    api.elevesSansClasse.mockReturnValue(
      of([{ _id: 'e2', prenom: 'Salif', nom: 'Keïta', dateNaissance: null }]),
    );

    const fixture = creer();

    expect(fixture.componentInstance.lignes()[0].sectionId).toBeNull();
    expect(fixture.componentInstance.sansProposition()).toHaveLength(1);
  });

  it('n’envoie pas les élèves laissés sans classe', () => {
    api.elevesSansClasse.mockReturnValue(
      of([
        { _id: 'e1', prenom: 'Awa', nom: 'Coulibaly', dateNaissance: '2023-04-12' },
        { _id: 'e2', prenom: 'Salif', nom: 'Keïta', dateNaissance: null },
      ]),
    );

    const fixture = creer();
    fixture.componentInstance.enregistrer();

    const envoi = api.affecterEnLot.mock.calls[0][0] as Array<{
      eleveId: string;
    }>;
    expect(envoi).toHaveLength(1);
    expect(envoi[0].eleveId).toBe('e1');
  });

  it('remplace la proposition par le choix de la direction', () => {
    // Un redoublement ou une avance ne se devine pas.
    api.elevesSansClasse.mockReturnValue(
      of([
        { _id: 'e1', prenom: 'Awa', nom: 'Coulibaly', dateNaissance: '2023-04-12' },
      ]),
    );

    const fixture = creer();
    const comp = fixture.componentInstance;
    comp.changerSection('e1', 'cp');

    expect(comp.lignes()[0].sectionId).toBe('cp');
    // La ligne n'est plus signalée comme non relue.
    expect(comp.lignes()[0].propose).toBe(false);
  });

  it('annonce le dépassement de capacité avant l’envoi', () => {
    // Le serveur refuserait de toute façon ; le dire avant évite à la
    // direction de découvrir le problème dans un compte rendu d'erreurs.
    api.elevesSansClasse.mockReturnValue(
      of([
        { _id: 'a', prenom: 'A', nom: 'A', dateNaissance: '2020-01-01' },
        { _id: 'b', prenom: 'B', nom: 'B', dateNaissance: '2020-01-01' },
        { _id: 'c', prenom: 'C', nom: 'C', dateNaissance: '2020-01-01' },
      ]),
    );

    const fixture = creer();

    // Trois enfants nés en 2020 → CP (2026 − 6), dont la capacité est de 2.
    expect(fixture.componentInstance.effectifPrevu('cp')).toBe(3);
    expect(fixture.nativeElement.querySelector('.af-depasse')).not.toBeNull();
  });
});
