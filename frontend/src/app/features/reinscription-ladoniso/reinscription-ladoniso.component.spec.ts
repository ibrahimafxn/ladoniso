import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ReinscriptionLadonisoComponent } from './reinscription-ladoniso.component';
import { ReinscriptionsApiService } from '../../core/services/reinscriptions-api.service';

describe('ReinscriptionLadonisoComponent', () => {
  const activatedRoute = {
    snapshot: {
      paramMap: {
        get: jest.fn((key: string) => {
          if (key === 'slug') return 'ladoniso-bamako';
          if (key === 'parcours') return 'creche';
          return null;
        }),
      },
    },
  };

  const api = {
    submit: jest.fn().mockReturnValue(
      of({
        id: '1',
        anneeScol: '2026-2027',
        statut: 'soumise',
        message: 'Votre dossier de réinscription a bien été soumis.',
      }),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [ReinscriptionLadonisoComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: ReinscriptionsApiService, useValue: api },
      ],
    }).compileComponents();
  });

  it('filtre les niveaux crèche selon la date de naissance', () => {
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('enfant.dateNaissance', '2026-06-15');
    expect(comp.crecheNiveauxAutorises()).toEqual(['NIDO']);
    expect(comp.niveaux().map((niveau) => niveau.value)).toEqual(['NIDO']);

    comp.update('enfant.dateNaissance', '2024-03-20');
    expect(comp.crecheNiveauxAutorises()).toEqual(['TPS']);
    expect(comp.niveaux().map((niveau) => niveau.value)).toEqual(['TPS']);
  });

  it('bloque l’envoi si le niveau demandé ne correspond pas à la date de naissance', () => {
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('enfant.dateNaissance', '2024-03-20');
    comp.update('niveauDemande', 'NIDO');
    comp.submit();

    expect(api.submit).not.toHaveBeenCalled();
    expect(comp.error()).toContain('Merci de remplir');
  });

  it('réinitialise le niveau crèche quand la date de naissance change', () => {
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'TPS');
    comp.update('enfant.dateNaissance', '2026-06-15');

    expect(comp.form().niveauDemande).toBe('NIDO');
  });

  it('autorise le redoublement avec une marge sur la date de naissance', () => {
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('redoublant', true);
    comp.update('enfant.dateNaissance', '2023-05-20');

    expect(comp.crecheNiveauxAutorises()).toContain('TPS');
  });

  it('désactive le bouton de validation tant que le formulaire est incomplet', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) => {
      if (key === 'slug') return 'ladoniso-bamako';
      if (key === 'parcours') return 'maternelle-elementaire';
      return null;
    });
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.re-submit');
    expect(fixture.componentInstance.formValide()).toBe(false);
    expect(button.disabled).toBe(true);
  });

  it('active la validation maternelle/élémentaire quand tous les prérequis sont remplis', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) => {
      if (key === 'slug') return 'ladoniso-bamako';
      if (key === 'parcours') return 'maternelle-elementaire';
      return null;
    });
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'CP');
    comp.update('enfant.nomComplet', 'Awa Coulibaly');
    comp.update('enfant.dateNaissance', '2020-04-12');
    comp.update('enfant.lieuNaissance', 'Bamako');
    comp.update('parents.mere.nomComplet', 'Mariam Coulibaly');
    comp.update('parents.mere.telephone', '+22370000000');
    comp.update('financier.responsableNom', 'Mariam Coulibaly');
    comp.update('medical.vaccinationsAJour', true);
    comp.update('medical.autorisationUrgenceDoliprane', true);
    comp.update('autorisations.reglementInterieurAccepte', true);
    comp.update('financier.engagementAccepte', true);
    fixture.detectChanges();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.re-submit');
    expect(comp.formValide()).toBe(true);
    expect(button.disabled).toBe(false);
  });

  it('bloque la validation si le niveau maternelle/élémentaire ne correspond pas à la naissance', () => {
    activatedRoute.snapshot.paramMap.get.mockImplementation((key: string) => {
      if (key === 'slug') return 'ladoniso-bamako';
      if (key === 'parcours') return 'maternelle-elementaire';
      return null;
    });
    const fixture = TestBed.createComponent(ReinscriptionLadonisoComponent);
    const comp = fixture.componentInstance;

    comp.update('niveauDemande', 'CP');
    comp.update('enfant.nomComplet', 'Awa Coulibaly');
    comp.update('enfant.dateNaissance', '2021-04-12');
    comp.update('enfant.lieuNaissance', 'Bamako');
    comp.update('parents.mere.nomComplet', 'Mariam Coulibaly');
    comp.update('parents.mere.telephone', '+22370000000');
    comp.update('financier.responsableNom', 'Mariam Coulibaly');
    comp.update('medical.vaccinationsAJour', true);
    comp.update('medical.autorisationUrgenceDoliprane', true);
    comp.update('autorisations.reglementInterieurAccepte', true);
    comp.update('financier.engagementAccepte', true);

    expect(comp.formValide()).toBe(false);
    expect(comp.champsObligatoiresManquants()).toContain(
      'niveau demandé compatible avec l’année de naissance',
    );
  });
});
