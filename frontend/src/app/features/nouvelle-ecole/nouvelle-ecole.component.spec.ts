import { ConfirmService } from '../../core/services/confirm.service';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { NouvelleEcoleComponent } from './nouvelle-ecole.component';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { AdminApiService } from '../../core/services/admin-api.service';
import { ReferentielTerritorialApiService } from '../../core/services/referentiel-territorial-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('Assistant de création SaaS', () => {
  let component: NouvelleEcoleComponent;
  const api = { createSchool: jest.fn() };
  const router = {
    navigate: jest.fn(),
    events: of(),
    createUrlTree: () => ({}),
    serializeUrl: () => '/',
  };
  const schoolApi = { getSchool: jest.fn(), updateSchool: jest.fn() };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const existing = {
    _id: 'school-1',
    nom: 'Clair de Lune',
    ville: 'Abidjan',
    pays: 'CI',
    typeEtablissement: 'maternelle_primaire',
    adminEmail: 'direction@cdl.ci',
    adminCompteActif: true,
    anneeScolaireActive: '2026-2027',
    cycles: ['maternelle', 'primaire'],
    drenaId: 'drena-1',
    ieppId: 'iepp-1',
    theme: { preset: 'standard-doniso', primary: '#123456' },
    allowedThemePresets: ['standard-doniso'],
    adresse: 'Ancienne adresse',
  };
  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({}));
    schoolApi.getSchool.mockReset().mockReturnValue(of(existing));
    schoolApi.updateSchool.mockReset().mockReturnValue(of(existing));
    api.createSchool.mockReset().mockReturnValue(of({ _id: 'school-1', nom: 'École test' }));
    router.navigate.mockReset();
    if (!crypto.randomUUID)
      Object.defineProperty(crypto, 'randomUUID', {
        configurable: true,
        value: () => '377860a8-ec6b-4b79-a3a1-c78bd30753b0',
      });
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: SchoolsApiService, useValue: schoolApi },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: AdminApiService, useValue: api },
        { provide: Router, useValue: router },
        { provide: ReferentielTerritorialApiService, useValue: { getArborescence: () => of([]) } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });
    component = TestBed.runInInjectionContext(() => new NouvelleEcoleComponent());
  });
  it('crée le pilote COSSEF uniquement après confirmation et ouvre sa fiche', async () => {
    const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm');
    const pilot = component.pilots.find(p => p.label === 'COSSEF')!;
    confirm.mockResolvedValueOnce(false);
    await component.creerPilote(pilot);
    expect(api.createSchool).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    await component.creerPilote(pilot);
    expect(api.createSchool).toHaveBeenCalledWith(expect.objectContaining({
      pays: 'ML', logoCatalogue: 'cossef', reporterInvitation: true, isDemo: true,
      theme: { preset: 'cossef' }, cycles: ['prescolaire', 'fondamental_1', 'fondamental_2'],
    }));
    expect(router.navigate).toHaveBeenCalledWith(['/supervision/ecoles', 'school-1']);
  });

  it('affiche le niveau et la série dès le premier rendu des classes générées', () => {
    const fixture = TestBed.createComponent(NouvelleEcoleComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.form.controls.typeEtablissement.setValue('lycee');
    page.onTypeChange();
    page.step.set(2);
    page.completeLevels();
    page.updateClass(2, 'serie', 'PRO_COMMERCE');
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('.class-row');
    expect(rows[0].querySelectorAll('select')).toHaveLength(1);
    const selects = rows[2].querySelectorAll('select');
    expect(selects[0].value).toBe('Tle');
    expect(selects[1].value).toBe('PRO_COMMERCE');
  });

  it('conserve les classes compatibles et transmet la série uniquement aux niveaux concernés', () => {
    valid();
    component.addClass('CE1');
    component.form.controls.typeEtablissement.setValue('mixte');
    component.onTypeChange();
    component.addClass('Tle');
    component.updateClass(1, 'serie', 'PRO_COMMERCE');
    component.updateClass(1, 'niveau', '2nde');
    expect(component.classes()[1].serie).toBeUndefined();
    component.updateClass(1, 'niveau', '1ere');
    component.updateClass(1, 'serie', 'D');
    component.submit();
    expect(api.createSchool.mock.calls[0][0].initialClasses).toMatchObject([
      { niveau: 'CE1' },
      { niveau: '1ere', serie: 'D' },
    ]);
  });

  it('prépare le cursus CP1 et CP2 choisi par le super-admin', () => {
    valid();
    component.form.controls.cpEnDeuxAns.setValue(true);
    component.completeLevels();
    expect(component.classes().map((c) => c.niveau)).toEqual([
      'CP1',
      'CP2',
      'CE1',
      'CE2',
      'CM1',
      'CM2',
    ]);
    component.submit();
    expect(api.createSchool.mock.calls[0][0].cpEnDeuxAns).toBe(true);
  });

  it('complète les niveaux une seule fois sans écraser les classes saisies', () => {
    valid();
    component.addClass();
    component.updateClass(0, 'nom', 'Groupe A');
    component.completeLevels();
    component.completeLevels();
    expect(component.classes().map((c) => c.niveau)).toEqual(component.levels());
    expect(component.classes()[0].nom).toBe('Groupe A');
    component.updateClass(1, 'nom', ' groupe a ');
    component.submit();
    expect(component.step()).toBe(2);
    expect(api.createSchool).not.toHaveBeenCalled();
  });
  it('charge les cycles et niveaux Mali indépendamment des niveaux ivoiriens', () => {
    valid();
    component.form.patchValue({
      pays: 'ML',
      ville: 'Bamako',
      typeEtablissement: 'fondamental',
      whatsappNumero: '78 04 50 50',
    });
    component.onPaysChange();
    expect(component.form.controls.cycles.value).toEqual(['fondamental_1', 'fondamental_2']);
    component.completeLevels();
    expect(component.classes().map((classe) => classe.niveau)).toEqual([
      '1re année',
      '2e année',
      '3e année',
      '4e année',
      '5e année',
      '6e année',
      '7e année',
      '8e année',
      '9e année',
    ]);
  });

  function valid() {
    component.form.patchValue({
      nom: 'École test',
      ville: 'Abidjan',
      adminEmail: 'direction@example.invalid',
      typeEtablissement: 'primaire',
      adminPassword: 'a-valid-temporary-password',
    });
    component.onTypeChange();
    component.step.set(4);
  }
  it('propose le profil CI et la création du compte admin par défaut', () => {
    expect(component.form.controls.pays.value).toBe('CI');
    expect(component.creerCompteAdmin()).toBe(true);
    expect(component.form.controls.adminPassword.hasError('required')).toBe(true);
    valid();
    component.submit();
    const payload = api.createSchool.mock.calls[0][0];
    expect(payload.cycles).toEqual(['primaire']);
    expect(payload.adminPassword).toBe('a-valid-temporary-password');
    expect(payload.creationKey).toBeTruthy();
    expect(router.navigate).toHaveBeenCalledWith(['/supervision/ecoles', 'school-1']);
  });
  it('ne quitte pas une étape contenant des champs obligatoires vides', () => {
    component.nextStep();
    expect(component.step()).toBe(0);
    expect(api.createSchool).not.toHaveBeenCalled();
  });
  it('adapte les paramètres à un changement de pays avant validation', () => {
    valid();
    component.drenaSelectionnee.set('ancienne-drena');
    component.form.patchValue({
      planningActif: false,
      pointageActif: true,
      pays: 'ML',
      whatsappNumero: '78 04 50 50',
      ieppId: 'ancienne-iepp',
      codeStatmen: 'ancien-code',
      codeEtablissementMinisteriel: 'ML-12',
    });

    expect(component.exempleTelephone).toContain('+223');
    component.submit();
    const payload = api.createSchool.mock.calls[0][0];
    expect(payload).toMatchObject({
      planningActif: false,
      pointageActif: true,
    });
    for (const key of [
      'ieppId',
      'drenaId',
      'codeStatmen',
      'codeEtablissementMinisteriel',
      'numeroAgrement',
    ])
      expect(payload).not.toHaveProperty(key);
  });

  it('masque les champs pays-spécifiques et les retire du payload hors CI et Mali', () => {
    valid();
    component.form.patchValue({
      pays: 'GH',
      typeEtablissement: 'primaire',
      whatsappNumero: '12345678',
      codeEtablissementMinisteriel: 'GH-1',
      codeStatmen: 'STATMEN-GH-1',
      numeroAgrement: 'AG-GH-1',
    });
    component.onPaysChange();

    expect(component.profilAvecWhatsApp).toBe(false);
    expect(component.typeEtablissementOptions).not.toContain('fondamental');
    expect(component.form.controls.whatsappNumero.value).toBe('');
    expect(Object.values(component.cycleLevels).every((levels) => levels.length === 0)).toBe(true);

    component.submit();
    const payload = api.createSchool.mock.calls[0][0];
    for (const key of [
      'whatsappNumero',
      'codeEtablissementMinisteriel',
      'codeStatmen',
      'numeroAgrement',
    ])
      expect(payload).not.toHaveProperty(key);
  });

  it('exige un WhatsApp malien à huit chiffres et transmet le numéro à la création', () => {
    valid();
    component.form.patchValue({ pays: 'ML' });
    component.onPaysChange();
    component.step.set(4);
    component.submit();
    expect(api.createSchool).not.toHaveBeenCalled();
    component.form.controls.whatsappNumero.setValue('78 04 50 50');
    component.step.set(4);
    component.submit();
    expect(api.createSchool.mock.calls[0][0].whatsappNumero).toBe('78 04 50 50');
  });

  it('réutilise la même clé après une erreur réseau', () => {
    valid();
    api.createSchool.mockReturnValue(throwError(() => new Error('network')));
    component.submit();
    component.submit();
    expect(api.createSchool.mock.calls[0][0].creationKey).toBe(
      api.createSchool.mock.calls[1][0].creationKey,
    );
  });
  it('retire les classes incompatibles quand les cycles changent', () => {
    valid();
    component.addClass();
    expect(component.classes()).toHaveLength(1);
    component.toggleCycle('primaire', false);
    expect(component.classes()).toHaveLength(0);
  });
  it('permet de choisir explicitement une invitation sans compte immédiat', () => {
    valid();
    component.toggleCompteAdmin();
    component.submit();
    expect(api.createSchool.mock.calls[0][0].adminPassword).toBeUndefined();
  });
  it('préremplit le même formulaire en modification sans recréer de compte ou rejouer le provisioning', () => {
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    expect(component.editing()).toBe(true);
    expect(component.form.controls.nom.value).toBe('Clair de Lune');
    expect(component.drenaSelectionnee()).toBe('drena-1');
    expect(component.form.controls.ieppId.value).toBe('iepp-1');
    expect(component.creerCompteAdmin()).toBe(false);
    component.form.patchValue({ nom: 'Clair de Lune modifié', adresse: '' });
    component.step.set(4);
    component.submit();
    expect(api.createSchool).not.toHaveBeenCalled();
    const [id, payload] = schoolApi.updateSchool.mock.calls[0];
    expect(id).toBe('school-1');
    expect(payload.adresse).toBe('');
    expect(payload.theme.primary).toBe('#123456');
    for (const key of ['latitude', 'longitude', 'ieppId', 'drenaId'])
      expect(payload[key]).toBeUndefined();
    for (const key of [
      'pays',
      'trialDays',
      'anneeScolaire',
      'initialClasses',
      'creationKey',
      'adminPassword',
    ])
      expect(payload[key]).toBeUndefined();
    expect(router.navigate).toHaveBeenCalledWith(['/supervision/ecoles', 'school-1']);
  });
  it('charge le profil malien dans le formulaire de modification et transmet les cycles Mali valides', () => {
    schoolApi.getSchool.mockReturnValue(
      of({
        ...existing,
        pays: 'ML',
        typeEtablissement: 'fondamental',
        cycles: ['fondamental_1', 'fondamental_2'],
        whatsappNumero: '+22378045050',
        numeroAgrement: 'ne-doit-pas-apparaitre',
      }),
    );
    params.next(convertToParamMap({ id: 'school-ml' }));
    component.ngOnInit();

    expect(component.cycleLevels['fondamental_1']).toContain('1re année');
    expect(component.typeEtablissementOptions).toContain('fondamental');
    expect(component.form.controls.whatsappNumero.value).toBe('78045050');

    component.step.set(4);
    component.submit();
    const payload = schoolApi.updateSchool.mock.calls[0][1];
    expect(payload.cycles).toEqual(['fondamental_1', 'fondamental_2']);
    expect(payload.whatsappNumero).toBe('78045050');
    expect(payload).not.toHaveProperty('numeroAgrement');
    expect(payload).not.toHaveProperty('codeEtablissementMinisteriel');
    expect(payload).not.toHaveProperty('codeStatmen');
  });
  it('permet de créer le compte manquant après un échec d’invitation', () => {
    schoolApi.getSchool.mockReturnValue(
      of({ ...existing, adminCompteActif: false, invitationStatus: 'failed' }),
    );
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    expect(component.creerCompteAdmin()).toBe(false);
    component.toggleCompteAdmin();
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).not.toHaveBeenCalled();
    component.form.controls.adminPassword.setValue('new-valid-admin-password');
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool.mock.calls[0][1].adminPassword).toBe('new-valid-admin-password');
    expect(api.createSchool).not.toHaveBeenCalled();
  });
  it('ne transmet jamais de mot de passe pour un compte déjà actif', () => {
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.toggleCompteAdmin();
    expect(component.creerCompteAdmin()).toBe(false);
    component.form.controls.adminPassword.setValue('do-not-send-this-password');
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool.mock.calls[0][1].adminPassword).toBeUndefined();
  });
  it('un échec de chargement ne permet aucune modification à vide', () => {
    schoolApi.getSchool.mockReturnValue(throwError(() => new Error('network')));
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    valid();
    component.submit();
    expect(schoolApi.updateSchool).not.toHaveBeenCalled();
    expect(api.createSchool).not.toHaveBeenCalled();
  });
  it('reste sur le formulaire et affiche le conflit renvoyé par le serveur', () => {
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    schoolApi.updateSchool.mockReturnValue(
      throwError(() => ({ error: { message: 'Email déjà utilisé' } })),
    );
    component.step.set(4);
    component.submit();
    expect(component.error()).toBe('Email déjà utilisé');
    expect(router.navigate).not.toHaveBeenCalled();
  });
  it('active automatiquement le nouveau style choisi sans envoyer de métadonnée Mongo', () => {
    schoolApi.getSchool.mockReturnValue(
      of({
        ...existing,
        theme: { preset: 'premium-noir-or', _id: 'mongo-id' },
        allowedThemePresets: ['premium-noir-or'],
      }),
    );
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.chooseThemePreset('standard-doniso');
    component.step.set(4);
    component.submit();
    const payload = schoolApi.updateSchool.mock.calls[0][1];
    expect(payload.allowedThemePresets).toContain('standard-doniso');
    expect(payload.theme).toEqual({ preset: 'standard-doniso' });
  });
  it('garde toujours un style par défaut disponible lorsqu’un style est désactivé', () => {
    component.chooseThemePreset('premium-noir-or');
    component.toggleAllowedTheme('premium-noir-or', false);
    expect(component.form.controls.themePreset.value).toBe('standard-doniso');
    component.toggleAllowedTheme('standard-doniso', false);
    expect(component.form.controls.allowStandardTheme.value).toBe(true);
  });
  it('laisse modifier le style sans imposer la création d’un compte direction manquant', () => {
    schoolApi.getSchool.mockReturnValue(of({ ...existing, adminCompteActif: false }));
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).toHaveBeenCalled();
    expect(schoolApi.updateSchool.mock.calls[0][1].adminPassword).toBeUndefined();
  });
  it('affiche la DRENA préremplie même si ses options arrivent après l’école', async () => {
    const territories = new Subject<unknown[]>();
    TestBed.inject(ReferentielTerritorialApiService).getArborescence = jest
      .fn()
      .mockReturnValue(territories);
    params.next(convertToParamMap({ id: 'school-1' }));
    const fixture = TestBed.createComponent(NouvelleEcoleComponent);
    fixture.detectChanges();
    territories.next([
      {
        _id: 'drena-1',
        nom: 'Abidjan 1',
        code: 'DRENA-ABJ-1',
        actif: true,
        iepps: [{ _id: 'iepp-1', nom: 'Cocody Akouédo', code: 'IEPP-AKOUEDO' }],
      },
    ]);
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('select[aria-busy]') as HTMLSelectElement;
    expect(select.value).toBe('drena-1');
    expect(select.selectedOptions[0].textContent).toContain('Abidjan 1');
    const iepp = fixture.nativeElement.querySelector(
      'select[formcontrolname=ieppId]',
    ) as HTMLSelectElement;
    expect(iepp.value).toBe('iepp-1');
    fixture.destroy();
  });
  it('choisit le style autorisé si une ancienne école ne possède pas encore de preset', () => {
    schoolApi.getSchool.mockReturnValue(
      of({ ...existing, theme: null, allowedThemePresets: ['premium-noir-or'] }),
    );
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    expect(component.form.controls.themePreset.value).toBe('premium-noir-or');
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).toHaveBeenCalled();
  });
  it('ne perd pas une image prévisualisée lors de l’enregistrement du formulaire', () => {
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.brandingPending.set(true);
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).not.toHaveBeenCalled();
    expect(component.error()).toContain('image sélectionnée');
  });
  it('conserve le slug au changement de nom et permet sa modification explicite', () => {
    schoolApi.getSchool.mockReturnValue(
      of({ ...existing, slug: 'ancien-portail', mfaRequiredRoles: ['ADMIN'] }),
    );
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.form.controls.nom.setValue('Nouveau nom');
    expect(component.form.controls.slug.value).toBe('ancien-portail');
    component.form.controls.slug.setValue('clair-de-lune');
    component.toggleMfaRole('DIRECTEUR', true);
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).toHaveBeenCalledWith(
      'school-1',
      expect.objectContaining({
        nom: 'Nouveau nom',
        slug: 'clair-de-lune',
        mfaRequiredRoles: ['ADMIN', 'DIRECTEUR'],
      }),
    );
    expect(component.portalLink()).toContain('/login/clair-de-lune');
  });
  it('empêche l’envoi d’un lien mal formé', () => {
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    component.form.controls.slug.setValue('Mon École');
    component.step.set(4);
    component.submit();
    expect(schoolApi.updateSchool).not.toHaveBeenCalled();
  });
});
