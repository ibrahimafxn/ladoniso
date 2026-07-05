import { Injectable, computed, effect, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import type { Role } from '../auth/auth.models';

export type UiAudience =
  | 'guest'
  | 'parent'
  | 'teacher'
  | 'student'
  | 'school-admin'
  | 'territory'
  | 'ministry'
  | 'platform';

export interface RoleUiProfile {
  audience: UiAudience;
  accent: 'family' | 'teacher' | 'student' | 'school' | 'territory' | 'ministere' | 'platform';
  label: string;
  shellClass: string;
  navClass: string;
  density: 'simple' | 'balanced' | 'dense';
  primaryIntent: string;
}

const ROLE_PRIORITY: Array<{ roles: Role[]; profile: RoleUiProfile }> = [
  {
    roles: ['SUPER_ADMIN'],
    profile: {
      audience: 'platform',
      accent: 'platform',
      label: 'Administration plateforme',
      shellClass: 'app-shell--platform',
      navClass: 'nav--platform',
      density: 'dense',
      primaryIntent: 'Superviser la plateforme',
    },
  },
  {
    roles: [
      'MINISTRE',
      'DGPE',
      'DPS',
      'DISI',
      'DRH',
      'DAFP',
      'DESPS',
      'DPFC',
      'DECO',
      'DELC',
      'DOB',
      'DMOSS',
      'DVS',
      'DTSI',
      'SUPERVISEUR_MENA',
    ],
    profile: {
      audience: 'ministry',
      accent: 'ministere',
      label: 'Pilotage ministère',
      shellClass: 'app-shell--ministry',
      navClass: 'nav--ministry',
      density: 'dense',
      primaryIntent: 'Décider à partir des indicateurs nationaux',
    },
  },
  {
    roles: ['DREN', 'SUPERVISEUR_DRENA', 'SUPERVISEUR_IEPP'],
    profile: {
      audience: 'territory',
      accent: 'territory',
      label: 'Supervision territoriale',
      shellClass: 'app-shell--territory',
      navClass: 'nav--territory',
      density: 'dense',
      primaryIntent: 'Suivre les écoles du territoire',
    },
  },
  {
    roles: ['DIRECTEUR', 'ADMIN'],
    profile: {
      audience: 'school-admin',
      accent: 'school',
      label: 'Direction école',
      shellClass: 'app-shell--school',
      navClass: 'nav--school',
      density: 'balanced',
      primaryIntent: "Piloter l'établissement",
    },
  },
  {
    roles: ['ENSEIGNANT', 'ATSEM'],
    profile: {
      audience: 'teacher',
      accent: 'teacher',
      label: 'Mode terrain',
      shellClass: 'app-shell--teacher',
      navClass: 'nav--teacher',
      density: 'simple',
      primaryIntent: 'Agir vite en classe',
    },
  },
  {
    roles: ['PARENT'],
    profile: {
      audience: 'parent',
      accent: 'family',
      label: 'Espace famille',
      shellClass: 'app-shell--parent',
      navClass: 'nav--parent',
      density: 'simple',
      primaryIntent: "Suivre l'enfant",
    },
  },
];

const GUEST_PROFILE: RoleUiProfile = {
  audience: 'guest',
  accent: 'school',
  label: 'Doniso',
  shellClass: 'app-shell--guest',
  navClass: 'nav--guest',
  density: 'balanced',
  primaryIntent: 'Se connecter',
};

@Injectable({ providedIn: 'root' })
export class RoleUiService {
  private auth = inject(AuthService);

  readonly profile = computed<RoleUiProfile>(() => {
    const roles = this.auth.currentUser()?.roles ?? [];
    return (
      ROLE_PRIORITY.find(({ roles: candidateRoles }) =>
        candidateRoles.some((role) => roles.includes(role)),
      )?.profile ?? GUEST_PROFILE
    );
  });

  readonly audience = computed(() => this.profile().audience);
  readonly isParent = computed(() => this.audience() === 'parent');
  readonly isTeacher = computed(() => this.audience() === 'teacher');
  readonly isSchoolAdmin = computed(() => this.audience() === 'school-admin');
  readonly isTerritory = computed(() => this.audience() === 'territory');
  readonly isMinistry = computed(() => this.audience() === 'ministry');
  readonly isPlatform = computed(() => this.audience() === 'platform');
  readonly isInstitution = computed(() =>
    ['territory', 'ministry', 'platform'].includes(this.audience()),
  );

  private applyProfileToDocument(profile: RoleUiProfile): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset['roleUi'] = profile.audience;
    root.dataset['roleTheme'] = profile.accent;
    // US-UX-03 — Plus de repaint par rôle : la couleur ne dépend plus de l'accent.
    // `profile.accent` reste une métadonnée de profil, non appliquée au DOM.
    root.dataset['roleDensity'] = profile.density;
  }

  constructor() {
    this.applyProfileToDocument(this.profile());
    effect(() => {
      this.applyProfileToDocument(this.profile());
    });
  }
}
