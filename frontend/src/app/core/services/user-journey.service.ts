import { Injectable } from '@angular/core';
import type { Role } from '../auth/auth.models';

export type JourneyBadgeKind = 'messages' | 'agenda' | 'notifications';

export interface JourneyNavLink {
  route: string;
  icon: string;
  labelKey?: string;
  label?: string;
  badge?: JourneyBadgeKind;
}

export interface JourneyNavGroup {
  id: string;
  label: string;
  icon: string;
  links: JourneyNavLink[];
}

export interface JourneyMenuOptions {
  parentSecondaryOnly?: boolean;
}

const DIRECTION_CENTRALE_ROLES: Role[] = [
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
];

const MINISTRY_ROLES: Role[] = ['SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI', 'DESPS'];
const TERRITORY_ROLES: Role[] = ['DREN', 'SUPERVISEUR_DRENA', 'SUPERVISEUR_IEPP'];
const INSTITUTION_ROLES: Role[] = [
  'SUPER_ADMIN',
  'SUPERVISEUR_MENA',
  'MINISTRE',
  'DGPE',
  'DPS',
  'DISI',
  'DREN',
  'SUPERVISEUR_DRENA',
  'SUPERVISEUR_IEPP',
  ...DIRECTION_CENTRALE_ROLES,
];

@Injectable({ providedIn: 'root' })
export class UserJourneyService {
  homeRouteFor(roles: readonly Role[]): string {
    if (this.has(roles, 'SUPER_ADMIN')) return '/supervision';
    if (this.hasAny(roles, MINISTRY_ROLES)) return '/pilotage-national';
    if (this.hasAny(roles, TERRITORY_ROLES)) return '/pilotage-territorial';
    if (this.hasAny(roles, DIRECTION_CENTRALE_ROLES)) return '/institutionnel';
    if (this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) return '/dashboard';
    if (this.hasAny(roles, ['ENSEIGNANT', 'ATSEM'])) return '/tableau-de-bord-enseignant';
    if (this.has(roles, 'PARENT')) return '/parent/dashboard';
    return '/login';
  }

  soloLinksFor(roles: readonly Role[]): JourneyNavLink[] {
    if (this.has(roles, 'SUPER_ADMIN')) {
      return [
        { route: '/supervision', icon: '🛰️', label: 'Supervision' },
        { route: '/nouvelle-ecole', icon: '➕', label: 'Nouvelle école' },
        { route: '/utilisateurs', icon: '👥', label: 'Utilisateurs' },
        { route: '/alertes', icon: '🚨', label: 'Alertes' },
        { route: '/referentiel-territorial', icon: '🗂️', label: 'Référentiel territorial' },
      ];
    }

    if (this.hasAny(roles, INSTITUTION_ROLES)) {
      return this.institutionLinksFor(roles);
    }

    if (this.has(roles, 'PARENT')) {
      return [{ route: '/parent/dashboard', icon: '🏡', label: 'Accueil' }];
    }

    if (this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) {
      return [{ route: '/dashboard', icon: '📊', label: 'Tableau de bord' }];
    }

    if (this.hasAny(roles, ['ENSEIGNANT', 'ATSEM'])) {
      return [{ route: '/tableau-de-bord-enseignant', icon: '📊', label: 'Accueil' }];
    }

    return [];
  }

  menuGroupsFor(roles: readonly Role[], options: JourneyMenuOptions = {}): JourneyNavGroup[] {
    if (this.hasAny(roles, INSTITUTION_ROLES)) return [];
    if (this.has(roles, 'PARENT')) return this.parentGroups(options);
    if (
      this.hasAny(roles, ['ENSEIGNANT', 'ATSEM']) &&
      !this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])
    ) {
      return this.teacherGroups();
    }
    return this.schoolAdminGroups();
  }

  private institutionLinksFor(roles: readonly Role[]): JourneyNavLink[] {
    const links: JourneyNavLink[] = [];
    if (this.hasAny(roles, MINISTRY_ROLES)) {
      links.push({ route: '/pilotage-national', icon: '🇨🇮', label: 'Pilotage national' });
    }
    if (this.hasAny(roles, TERRITORY_ROLES)) {
      links.push({ route: '/pilotage-territorial', icon: '🗺️', label: 'Pilotage territorial' });
    }
    if (this.hasAny(roles, DIRECTION_CENTRALE_ROLES) || this.has(roles, 'DREN')) {
      links.push({ route: '/institutionnel', icon: '🏛️', label: 'Portail institutionnel' });
    }
    if (
      this.hasAny(roles, [
        'SUPERVISEUR_MENA',
        'MINISTRE',
        'DGPE',
        'DPS',
        'DISI',
        'DREN',
        ...DIRECTION_CENTRALE_ROLES,
      ])
    ) {
      links.push({ route: '/alertes', icon: '🚨', label: 'Alertes' });
    }
    if (this.hasAny(roles, ['SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI', 'DTSI'])) {
      links.push({ route: '/connecteur-sige', icon: '🔄', label: 'Connecteur SIGE' });
    }
    return links;
  }

  private parentGroups(options: JourneyMenuOptions): JourneyNavGroup[] {
    const bulletinLink: JourneyNavLink = options.parentSecondaryOnly
      ? { route: '/bulletin-trimestre', icon: '📄', label: 'Bulletin trimestriel' }
      : { route: '/bulletins', icon: '🗂️', label: 'Bulletins' };

    return [
      {
        id: 'parent-vie-scolaire',
        label: 'Vie scolaire',
        icon: '🎓',
        links: [
          { route: '/journal-de-vie', icon: '📖', label: 'Journal de vie' },
          bulletinLink,
          { route: '/agenda', icon: '📅', label: 'Agenda', badge: 'agenda' },
          { route: '/parent/aide-maison', icon: '🏠', label: 'Aide maison' },
        ],
      },
      {
        id: 'parent-communication',
        label: 'Communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', label: 'Messages', badge: 'messages' },
          { route: '/notifications', icon: '🔔', label: 'Notifications', badge: 'notifications' },
        ],
      },
      {
        id: 'parent-compte',
        label: 'Paiements & droits',
        icon: '🛡️',
        links: [
          { route: '/mes-paiements', icon: '💳', label: 'Paiements' },
          { route: '/mes-droits', icon: '🛡️', label: 'Mes droits' },
        ],
      },
    ];
  }

  private teacherGroups(): JourneyNavGroup[] {
    return [
      {
        id: 'classe-quotidien',
        label: 'Classe',
        icon: '🎓',
        links: [
          { route: '/presences', icon: '✅', label: 'Présences' },
          { route: '/pointage', icon: '🕐', label: 'Pointage' },
          { route: '/gestion-sorties', icon: '🚸', label: 'Sorties' },
          { route: '/suivi-journalier', icon: '📸', label: 'Suivi journalier' },
          { route: '/acquis', icon: '🎯', label: 'Acquis' },
          { route: '/galerie', icon: '🖼️', label: 'Galerie' },
          { route: '/sante-classe', icon: '🏥', label: 'Santé classe' },
        ],
      },
      {
        id: 'classe-communication',
        label: 'Communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', label: 'Messages', badge: 'messages' },
          { route: '/agenda', icon: '📅', label: 'Agenda' },
          { route: '/notifications', icon: '🔔', label: 'Notifications', badge: 'notifications' },
        ],
      },
    ];
  }

  private schoolAdminGroups(): JourneyNavGroup[] {
    return [
      {
        id: 'direction-base-ecole',
        label: 'École',
        icon: '🏫',
        links: [
          { route: '/eleves', icon: '👧', label: 'Élèves' },
          { route: '/sections', icon: '🏛️', label: 'Classes' },
          { route: '/utilisateurs', icon: '👥', label: 'Enseignants & parents' },
          { route: '/import-eleves', icon: '⬆️', label: 'Import élèves' },
          { route: '/import-enseignants', icon: '⬆️', label: 'Import enseignants' },
          { route: '/parametres-ecole', icon: '🏫', label: 'Paramètres école' },
        ],
      },
      {
        id: 'direction-vie-scolaire',
        label: 'Vie scolaire',
        icon: '🗓️',
        links: [
          { route: '/presences', icon: '✅', label: 'Présences' },
          { route: '/pointage', icon: '🕐', label: 'Pointage' },
          { route: '/gestion-sorties', icon: '🚸', label: 'Sorties' },
          { route: '/suivi-journalier', icon: '📸', label: 'Suivi journalier' },
          { route: '/agenda', icon: '📅', label: 'Agenda' },
          { route: '/sante', icon: '🏥', label: 'Santé' },
          { route: '/cantine', icon: '🍽️', label: 'Cantine' },
        ],
      },
      {
        id: 'direction-pedagogie',
        label: 'Pédagogie',
        icon: '🎯',
        links: [
          { route: '/acquis', icon: '🎯', label: 'Acquis' },
          { route: '/aide-maison', icon: '🏠', label: 'Aide maison' },
          { route: '/evaluations', icon: '📝', label: 'Évaluations' },
          { route: '/bulletin-trimestre', icon: '📄', label: 'Bulletins' },
          { route: '/referentiel', icon: '📚', label: 'Référentiel' },
        ],
      },
      {
        id: 'direction-communication',
        label: 'Communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', label: 'Messages', badge: 'messages' },
          { route: '/notifications', icon: '🔔', label: 'Notifications', badge: 'notifications' },
          { route: '/annuaire', icon: '📒', label: 'Annuaire' },
          { route: '/galerie', icon: '🖼️', label: 'Galerie' },
          { route: '/sms-settings', icon: '💬', label: 'Notifications SMS' },
        ],
      },
      {
        id: 'direction-pilotage',
        label: 'Pilotage & analyses',
        icon: '📊',
        links: [
          { route: '/pilotage', icon: '🏫', label: 'Pilotage & STATMEN' },
          { route: '/alerte-decrochage', icon: '🛟', label: 'Alerte décrochage' },
          { route: '/registre-ia', icon: '🤖', label: 'Registre IA' },
        ],
      },
      {
        id: 'direction-finances',
        label: 'Finances',
        icon: '💰',
        links: [
          { route: '/frais', icon: '💰', label: 'Frais scolaires' },
          { route: '/abonnement', icon: '📦', label: 'Abonnement' },
        ],
      },
      {
        id: 'direction-conformite',
        label: 'Données & conformité',
        icon: '🔐',
        links: [
          { route: '/residence-donnees', icon: '🌍', label: 'Résidence des données' },
          { route: '/file-dsar', icon: '📨', label: 'Demandes RGPD' },
          { route: '/journal', icon: '📋', label: "Journal d'audit" },
        ],
      },
    ];
  }

  private has(roles: readonly Role[], role: Role): boolean {
    return roles.includes(role);
  }

  private hasAny(roles: readonly Role[], candidates: readonly Role[]): boolean {
    return candidates.some((role) => roles.includes(role));
  }
}
