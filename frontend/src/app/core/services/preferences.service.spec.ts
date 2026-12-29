import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PreferencesService } from './preferences.service';
import { PwaBrandingService } from './pwa-branding.service';
import { AuthService } from '../auth/auth.service';
import type { User } from '../auth/auth.models';

function makeUser(userId: string): User {
  return {
    userId,
    email: `${userId}@doniso.test`,
    prenom: null,
    nom: null,
    roles: ['PARENT'],
    mfaRequired: false,
    mfaVerified: true,
    mfaSetupRequired: false,
    mustChangePassword: false,
    ecoleId: 'ecole-1',
    ecoleSlug: 'ecole-1',
    scopeIepp: null,
    scopeRegion: null,
    institutionalProfileCode: null,
    isDemo: false,
  };
}

function configure(userId: string): PreferencesService {
  const currentUser = signal<User | null>(makeUser(userId));
  TestBed.configureTestingModule({
    providers: [
      PreferencesService,
      {
        provide: PwaBrandingService,
        useValue: {
          currentBranding: signal({
            _id: 'ecole-1',
            nom: 'Clair de lune',
            ville: 'Abidjan',
            allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
          }),
          activeManifestSchoolId: signal('ecole-1').asReadonly(),
          preferredSchoolId: signal<string | null>(null).asReadonly(),
        },
      },
      {
        provide: AuthService,
        useValue: {
          currentUser: currentUser.asReadonly(),
        },
      },
    ],
  });
  return TestBed.inject(PreferencesService);
}

describe('PreferencesService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('propose, applique et mémorise le style privé autorisé dans les préférences', () => {
    const service = configure('user-a');
    expect(service.schoolStyles().map((style) => style.id)).toEqual(['clair-de-lune']);
    service.update('palette', 'clair-de-lune');
    TestBed.tick();
    expect(service.effectivePalette()).toBe('clair-de-lune');
    expect(service.themeBranding()?.theme?.preset).toBe('clair-de-lune');
    TestBed.resetTestingModule();
    const restored = configure('user-a');
    TestBed.tick();
    expect(restored.effectivePalette()).toBe('clair-de-lune');
  });

  it('propose le thème DS Dabo aux utilisateurs autorisés de cette école', () => {
    const service = configure('user-a');
    TestBed.inject(PwaBrandingService).currentBranding.set({
      _id: 'ecole-1',
      nom: 'DS Dabo',
      ville: 'Bamako',
      allowedThemePresets: ['standard-doniso', 'premium-noir-or', 'ds-dabo'],
    });

    expect(service.schoolStyles().map(style => style.id)).toContain('ds-dabo');
    service.update('palette', 'ds-dabo');
    TestBed.tick();
    expect(service.effectivePalette()).toBe('ds-dabo');
    expect(service.themeBranding()?.theme?.preset).toBe('ds-dabo');
  });

  it('retire le style si les droits disparaissent et refuse sa sélection', () => {
    const service = configure('user-a');
    service.update('palette', 'clair-de-lune');
    const branding = TestBed.inject(PwaBrandingService).currentBranding;
    branding.set({
      _id: 'ecole-1',
      nom: 'Autre école',
      ville: 'Abidjan',
      allowedThemePresets: ['standard-doniso'],
    });
    TestBed.tick();
    expect(service.schoolStyles()).toEqual([]);
    expect(service.effectivePalette()).toBe('ivoire');
    expect(service.themeBranding()?.theme?.preset).toBeUndefined();
    service.update('palette', 'aurore');
    service.update('palette', 'clair-de-lune');
    expect(service.effectivePalette()).toBe('aurore');
  });

  it('cloisonne les préférences locales par tenant et utilisateur', () => {
    const userA = configure('user-a');
    userA.update('theme', 'dark');
    userA.update('density', 'compact');
    TestBed.tick();

    TestBed.resetTestingModule();
    const userB = configure('user-b');
    TestBed.tick();
    expect(userB.preferences().theme).toBe('light');
    expect(userB.preferences().density).toBe('standard');

    TestBed.resetTestingModule();
    const userAAgain = configure('user-a');
    TestBed.tick();
    expect(userAAgain.preferences().theme).toBe('dark');
    expect(userAAgain.preferences().density).toBe('compact');
  });
});
