import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ParametresEcoleComponent } from './parametres-ecole.component';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';

describe('ParametresEcoleComponent', () => {
  let fixture: ComponentFixture<ParametresEcoleComponent>;
  let component: ParametresEcoleComponent;
  let schoolsApi: {
    getMonEcole: jest.Mock;
    updateMonEcole: jest.Mock;
    updateAnneesScolaires: jest.Mock;
    uploadMonEcoleLogo: jest.Mock;
    uploadMonEcoleLoginVisual: jest.Mock;
  };
  let confirmService: { confirm: jest.Mock };
  let toastService: {
    success: jest.Mock;
    error: jest.Mock;
    info: jest.Mock;
  };
  let pwaBranding: PwaBrandingService;

  beforeEach(async () => {
    schoolsApi = {
      getMonEcole: jest.fn().mockReturnValue(
        of({
          _id: 'school-1',
          nom: 'École Test',
          ville: 'Abidjan',
          pays: 'CI',
          typeEtablissement: 'college',
          adminEmail: 'admin@test.ci',
          statut: 'active',
          devise: 'XOF',
          telephone: null,
          adresse: null,
          typeGestion: 'public',
          anneeScolaireActive: '2025-2026',
          anneesScolaires: [
            {
              code: '2025-2026',
              statut: 'active',
              dateDebut: '2025-09-01',
              dateFin: '2026-07-31',
              verrouillee: false,
              periodes: [],
            },
          ],
        }),
      ),
      updateMonEcole: jest.fn(),
      updateAnneesScolaires: jest.fn(),
      uploadMonEcoleLogo: jest.fn(),
      uploadMonEcoleLoginVisual: jest.fn(),
    };
    confirmService = {
      confirm: jest.fn().mockResolvedValue(true),
    };
    toastService = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [ParametresEcoleComponent],
      providers: [
        {
          provide: SchoolsApiService,
          useValue: schoolsApi,
        },
        {
          provide: AuthService,
          useValue: {
            currentUser: jest.fn().mockReturnValue({
              email: 'direction@test.ci',
              ecoleSlug: 'ecole-test',
            }),
          },
        },
        {
          provide: ConfirmService,
          useValue: confirmService,
        },
        {
          provide: ToastService,
          useValue: toastService,
        },
        {
          provide: TranslationService,
          useValue: translationStub(),
        },
      ],
    }).compileComponents();

    pwaBranding = TestBed.inject(PwaBrandingService);
    pwaBranding.currentBranding.set(null);
    fixture = TestBed.createComponent(ParametresEcoleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('affiche et sélectionne le style privé uniquement dans les choix autorisés', () => {
    expect(component.themeChoices().some((choice) => choice.id === 'clair-de-lune')).toBe(false);
    component.ecole.update((school) => ({
      ...school!,
      allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
    }));
    fixture.detectChanges();
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('.theme-preset'),
    ) as HTMLButtonElement[];
    const choice = buttons.find((button) => button.textContent?.includes('Clair de lune'))!;
    expect(choice).toBeDefined();
    choice.click();
    fixture.detectChanges();
    expect(choice.getAttribute('aria-pressed')).toBe('true');
    expect(component.form().theme).toEqual({ preset: 'clair-de-lune' });
    component.ecole.update((school) => ({ ...school!, allowedThemePresets: ['standard-doniso'] }));
    fixture.detectChanges();
    component.choisirThemePreset('standard-doniso');
    component.choisirThemePreset('clair-de-lune');
    expect(component.form().theme).toEqual({ preset: 'standard-doniso' });
    expect(fixture.nativeElement.querySelector('.theme-preset__exclusive')).toBeNull();
  });

  it('pré-remplit le formulaire avec typeEtablissement et typeGestion', () => {
    expect(component.form().typeEtablissement).toBe('college');
    expect(component.form().typeGestion).toBe('public');
    expect(component.complianceStatus()).toBe('Non conforme');
    expect(component.missingMenaFields()).toContain('Code IEPP');
    expect(component.status()).toBe('Valeurs enregistrées chargées depuis la fiche établissement.');
    expect(component.anneeScolaireActive()).toBe('2025-2026');
  });

  it('affiche DONISO par défaut puis le logo enregistré par l’école', () => {
    const school = component.ecole()!;
    expect(component.logoDisplayUrl({ ...school, logoUrl: null })).toBe(
      'assets/icons/doniso-logo.jpg',
    );
    expect(component.logoDisplayUrl({ ...school, logoUrl: 'https://cdn.test/ecole.webp' })).toBe(
      'https://cdn.test/ecole.webp',
    );
  });

  it('le téléversement remplace immédiatement le logo par défaut et mémorise le logo de l’école', () => {
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn().mockReturnValue('blob:logo-preview');
    URL.revokeObjectURL = jest.fn();
    try {
      const school = { ...component.ecole()!, logoUrl: 'https://cdn.test/ecole.webp' };
      schoolsApi.uploadMonEcoleLogo.mockReturnValue(of({ school, url: school.logoUrl }));
      const file = new File(['image'], 'logo.png', { type: 'image/png' });
      component.uploadLogo({ target: { files: [file], value: 'logo.png' } } as unknown as Event);
      expect(schoolsApi.uploadMonEcoleLogo).toHaveBeenCalledWith(file);
      expect(pwaBranding.schoolLogoUrl()).toBe(school.logoUrl);
      expect(pwaBranding.getCachedLoginBranding(school._id)?.logoUrl).toBe(school.logoUrl);
      component.logoPreviewUrl.set(null);
      expect(component.logoDisplayUrl(component.ecole()!)).toBe(school.logoUrl);
    } finally {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    }
  });

  it('normalise les valeurs enregistrées du régime et de la zone pour synchroniser les selects', async () => {
    schoolsApi.getMonEcole.mockReturnValue(
      of({
        ...component.ecole(),
        regime: 'Demi-pension',
        zoneImplantation: 'Péri-urbaine',
      }),
    );

    component.charger();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.form().regime).toBe('demi_pension');
    expect(component.form().zoneImplantation).toBe('periurbaine');
    expect(component.menaRequirementValid('regime')).toBe(true);
    expect(component.menaRequirementValid('zoneImplantation')).toBe(true);
    const regimeSelect: HTMLSelectElement =
      fixture.nativeElement.querySelector('select[name="regime"]');
    const zoneSelect: HTMLSelectElement = fixture.nativeElement.querySelector(
      'select[name="zoneImplantation"]',
    );
    expect(regimeSelect.value).toBe('demi_pension');
    expect(zoneSelect.value).toBe('periurbaine');
  });

  it("calcule la conformité MENA sur les champs obligatoires et exige l'agrément pour le privé", () => {
    component.form.set({
      nom: 'École privée conforme',
      ville: 'Abidjan',
      typeEtablissement: 'primaire',
      typeGestion: 'prive_laic',
      codeEtablissementMinisteriel: 'ETAB-CI-001',
      regionDrena: 'Abidjan 1',
      codeIepp: 'IEPP-ABJ-01',
      commune: 'Cocody',
      zoneImplantation: 'urbaine',
      regime: 'externat',
      dateOuverture: '2020-09-01',
      latitude: 5.34,
      longitude: -4.02,
      telephone: '+225 27 20 00 00 00',
      directeurNom: 'Awa Coulibaly',
      directeurTelephone: '+225 07 00 00 00 00',
    });

    expect(component.completion()).toBeLessThan(100);
    expect(component.missingMenaFields()).toContain("Numéro d'agrément pour établissement privé");

    component.setField('numeroAgrement', 'AG-2020-001');

    expect(component.completion()).toBe(100);
    expect(component.complianceStatus()).toBe('Conforme MENA');
    expect(component.missingMenaFields()).toEqual([]);
  });

  it('signale les badges MENA comme valides dès que les données obligatoires sont saisies', () => {
    component.form.update((form) => ({
      ...form,
      typeGestion: 'prive_laic',
      telephone: '',
      emailEtablissement: '',
      latitude: 5.34,
      longitude: undefined,
      commune: '',
      sousPrefecture: 'Cocody',
      numeroAgrement: '',
    }));

    expect(component.menaRequirementValid('officialContact')).toBe(false);
    expect(component.menaRequirementValid('gps')).toBe(false);
    expect(component.menaRequirementValid('territory')).toBe(true);
    expect(component.menaRequirementValid('numeroAgrement')).toBe(false);
    expect(component.numeroAgrementBadgeLabel()).toBe('Obligatoire si privé');

    component.form.update((form) => ({
      ...form,
      emailEtablissement: 'contact@ecole.ci',
      longitude: -4.02,
      numeroAgrement: 'AG-2020-001',
    }));

    expect(component.menaRequirementValid('officialContact')).toBe(true);
    expect(component.menaRequirementValid('gps')).toBe(true);
    expect(component.menaRequirementValid('numeroAgrement')).toBe(true);
    expect(component.numeroAgrementBadgeLabel()).toBe('Obligatoire MENA');
  });

  it("considère l'agrément comme non requis pour un établissement public", () => {
    component.form.update((form) => ({
      ...form,
      typeGestion: 'public',
      numeroAgrement: '',
    }));

    expect(component.menaRequirementValid('numeroAgrement')).toBe(true);
    expect(component.numeroAgrementBadgeLabel()).toBe('Non requis public');
  });

  it('privilégie le pays configuré même si la marque change', () => {
    const phoneInputs = () =>
      fixture.nativeElement.querySelectorAll('input[type="tel"]') as NodeListOf<HTMLInputElement>;
    const officialEmailInput = () =>
      fixture.nativeElement.querySelector('input[type="email"]') as HTMLInputElement;

    expect(phoneInputs()[0].placeholder).toBe('+225 XX XX XX XX XX');
    expect(phoneInputs()[1].placeholder).toBe('+225 XX XX XX XX XX');
    expect(officialEmailInput().placeholder).toBe('contact@ecole.ci');

    pwaBranding.currentBranding.set({
      _id: 'school-ladoniso',
      slug: 'ladoniso',
      nom: 'Ladoniso',
      ville: 'Bamako',
      typeEtablissement: 'mixte',
      logoUrl: null,
      loginMarketingUrl: null,
    });
    fixture.detectChanges();

    expect(phoneInputs()[0].placeholder).toBe('+225 XX XX XX XX XX');
    expect(phoneInputs()[1].placeholder).toBe('+225 XX XX XX XX XX');
    expect(officialEmailInput().placeholder).toBe('contact@ecole.ci');
    component.ecole.update(school => ({ ...school!, pays: 'ML' }));
    fixture.detectChanges();
    expect(officialEmailInput().placeholder).toBe('contact@ecole.ml');
  });

  it('ne transmet que le module modifié et recharge les options réellement enregistrées', async () => {
    const saved = { ...component.ecole()!, pays: 'ML', planningActif: false, pointageActif: false };
    schoolsApi.updateMonEcole.mockReturnValue(of(saved));
    schoolsApi.getMonEcole.mockReturnValue(of(saved));
    fixture.nativeElement.querySelector('input[aria-describedby="planningActif"]').click();
    await component.sauvegarder();
    const payload = schoolsApi.updateMonEcole.mock.calls[0][0];
    expect(payload.planningActif).toBe(false);
    expect(payload).not.toHaveProperty('pointageActif');
    expect(component.form()).toMatchObject({ planningActif: false, pointageActif: false });
  });

  it('enregistre les champs ministère et la géolocalisation après confirmation', async () => {
    schoolsApi.updateMonEcole.mockReturnValue(
      of({
        ...component.ecole(),
        nom: 'École Test',
        ville: 'Abidjan',
        latitude: 5.348404,
        longitude: -4.017107,
        statutGeolocalisation: 'a_valider',
        sourceGeolocalisation: 'saisie_ecole',
      }),
    );
    schoolsApi.getMonEcole.mockReturnValue(
      of({
        ...component.ecole(),
        nom: 'École Test',
        ville: 'Abidjan',
        pays: 'CI',
        typeEtablissement: 'college',
        adminEmail: 'admin@test.ci',
        statut: 'active',
        devise: 'XOF',
        typeGestion: 'prive_catholique',
        regime: null,
        codeEtablissementMinisteriel: 'ETAB-CI-0001-SAVED',
        commune: 'Cocody sauvegardé',
        zoneImplantation: 'rurale',
        latitude: 5.348404,
        longitude: -4.017107,
        statutGeolocalisation: 'a_valider',
        sourceGeolocalisation: 'saisie_ecole',
      }),
    );

    component.form.update((form) => ({
      ...form,
      codeEtablissementMinisteriel: ' ETAB-CI-0001 ',
      codeStatmen: 'STATMEN-0001',
      numeroAgrement: '',
      regionDrena: 'Abidjan 1',
      codeIepp: 'IEPP-ABJ-01',
      commune: 'Cocody',
      typeGestion: 'public',
      regime: 'internat',
      zoneImplantation: 'urbaine',
      directeurNom: 'Awa Coulibaly',
      directeurEmail: 'direction@ecole.ci',
      latitude: 5.348404,
      longitude: -4.017107,
    }));

    await component.sauvegarder();

    expect(confirmService.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Enregistrer les paramètres',
        confirmLabel: 'Enregistrer',
        type: 'primary',
      }),
    );
    expect(schoolsApi.updateMonEcole).toHaveBeenCalledWith(
      expect.objectContaining({
        codeEtablissementMinisteriel: 'ETAB-CI-0001',
        codeStatmen: 'STATMEN-0001',
        regionDrena: 'Abidjan 1',
        codeIepp: 'IEPP-ABJ-01',
        commune: 'Cocody',
        typeGestion: 'public',
        regime: 'internat',
        zoneImplantation: 'urbaine',
        directeurNom: 'Awa Coulibaly',
        directeurEmail: 'direction@ecole.ci',
        latitude: 5.348404,
        longitude: -4.017107,
      }),
    );
    expect(schoolsApi.updateMonEcole.mock.calls[0][0]).not.toHaveProperty('planningActif');
    expect(schoolsApi.updateMonEcole.mock.calls[0][0]).not.toHaveProperty('pointageActif');
    expect(schoolsApi.updateMonEcole.mock.calls[0][0]).not.toHaveProperty('numeroAgrement');
    expect(schoolsApi.getMonEcole).toHaveBeenCalledTimes(2);
    expect(component.form().codeEtablissementMinisteriel).toBe('ETAB-CI-0001-SAVED');
    expect(component.form().commune).toBe('Cocody sauvegardé');
    expect(component.form().typeGestion).toBe('prive_catholique');
    expect(component.form().regime).toBeNull();
    expect(component.form().zoneImplantation).toBe('rurale');
    expect(component.status()).toBe('Paramètres enregistrés et valeurs relues depuis la base.');
    expect(toastService.info).toHaveBeenCalledWith('Enregistrement des paramètres en cours...');
    expect(toastService.success).toHaveBeenCalledWith('Paramètres établissement enregistrés.');
  });

  it("n'appelle pas l'API si l'utilisateur annule la confirmation", async () => {
    confirmService.confirm.mockResolvedValue(false);

    await component.sauvegarder();

    expect(schoolsApi.updateMonEcole).not.toHaveBeenCalled();
    expect(component.status()).toBe('Enregistrement annulé.');
    expect(toastService.info).toHaveBeenCalledWith('Enregistrement annulé.');
  });

  it("prépare et enregistre l'année scolaire suivante", () => {
    schoolsApi.updateAnneesScolaires.mockReturnValue(
      of({
        anneeScolaireActive: '2026-2027',
        anneesScolaires: [
          {
            code: '2026-2027',
            statut: 'active',
            dateDebut: '2026-09-01',
            dateFin: '2027-07-31',
            verrouillee: false,
            periodes: [],
          },
        ],
      }),
    );

    component.newSchoolYear.set('2026-2027');
    component.addSchoolYear();
    component.setActiveSchoolYear('2026-2027');
    expect(component.activationEnAttente()).toBe(true);
    expect(component.canCloseActiveSchoolYear()).toBe(false);
    component.saveSchoolYears();
    expect(component.activationEnAttente()).toBe(false);

    expect(schoolsApi.updateAnneesScolaires).toHaveBeenCalledWith(
      expect.objectContaining({
        anneeScolaireActive: '2026-2027',
      }),
    );
    expect(component.anneeScolaireActive()).toBe('2026-2027');
    expect(toastService.success).toHaveBeenCalledWith(
      'Configuration des années scolaires enregistrée.',
    );
  });
});
