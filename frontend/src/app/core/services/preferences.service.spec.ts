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
