import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { NouvelleEcoleComponent } from './nouvelle-ecole.component';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { AdminApiService } from '../../core/services/admin-api.service';
import { ReferentielTerritorialApiService } from '../../core/services/referentiel-territorial-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('Assistant de création SaaS', () => {
  let component: NouvelleEcoleComponent;
  const api = { createSchool: jest.fn() };
  const router = { navigate: jest.fn() };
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
  it('permet de créer le compte manquant après un échec d’invitation', () => {
    schoolApi.getSchool.mockReturnValue(
      of({ ...existing, adminCompteActif: false, invitationStatus: 'failed' }),
    );
    params.next(convertToParamMap({ id: 'school-1' }));
    component.ngOnInit();
    expect(component.creerCompteAdmin()).toBe(true);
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
});
