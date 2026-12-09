import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NouvelleEcoleComponent } from './nouvelle-ecole.component';
import { AdminApiService } from '../../core/services/admin-api.service';
import { ReferentielTerritorialApiService } from '../../core/services/referentiel-territorial-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

describe('Assistant de création SaaS', () => {
  let component: NouvelleEcoleComponent;
  const api = { createSchool: jest.fn() };
  const router = { navigate: jest.fn() };
  beforeEach(() => {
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
    });
    component.onTypeChange();
    component.step.set(4);
  }
  it('propose le profil CI et une invitation sans mot de passe transmis', () => {
    expect(component.form.controls.pays.value).toBe('CI');
    expect(component.creerCompteAdmin()).toBe(false);
    valid();
    component.submit();
    const payload = api.createSchool.mock.calls[0][0];
    expect(payload.cycles).toEqual(['primaire']);
    expect(payload.adminPassword).toBeUndefined();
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
});
