import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { RoleUiService } from './role-ui.service';
import type { User } from '../auth/auth.models';

describe('RoleUiService', () => {
  const currentUser = signal<User | null>(null);

  beforeEach(() => {
    currentUser.set(null);
    TestBed.configureTestingModule({
      providers: [
        RoleUiService,
        {
          provide: AuthService,
          useValue: {
            currentUser: currentUser.asReadonly(),
          },
        },
      ],
    });
  });

  it('applique le profil famille pour un parent', () => {
    currentUser.set(userWithRoles(['PARENT']));
    const service = TestBed.inject(RoleUiService);

    expect(service.profile()).toEqual(
      expect.objectContaining({
        audience: 'parent',
        accent: 'family',
        density: 'simple',
      }),
    );
    expect(service.isParent()).toBe(true);
  });

  it('donne la priorité au profil ministère sur les profils école', () => {
    currentUser.set(userWithRoles(['PARENT', 'MINISTRE']));
    const service = TestBed.inject(RoleUiService);

    expect(service.profile()).toEqual(
      expect.objectContaining({
        audience: 'ministry',
        accent: 'ministere',
        density: 'dense',
      }),
    );
    expect(service.isInstitution()).toBe(true);
  });

  it('applique le profil terrain pour enseignant et ATSEM', () => {
    currentUser.set(userWithRoles(['ATSEM']));
    const service = TestBed.inject(RoleUiService);

    expect(service.profile()).toEqual(
      expect.objectContaining({
        audience: 'teacher',
        accent: 'teacher',
        primaryIntent: 'Agir vite en classe',
      }),
    );
    expect(service.isTeacher()).toBe(true);
  });

  it('applique le thème centralisé sur l’élément racine pour un profil parent', () => {
    currentUser.set(userWithRoles(['PARENT']));
    TestBed.inject(RoleUiService);

    expect(document.documentElement.dataset['roleTheme']).toBe('family');
    expect(document.documentElement.dataset['roleUi']).toBe('parent');
  });

  function userWithRoles(roles: User['roles']): User {
    return {
      userId: 'user-1',
      email: 'user@test.ci',
      prenom: null,
      nom: null,
      roles,
      mfaVerified: true,
      ecoleId: 'school-1',
    };
  }
});
