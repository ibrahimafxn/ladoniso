import { Injectable } from '@angular/core';
import type { Role } from '../auth/auth.models';

export type JourneyBadgeKind = 'messages' | 'agenda' | 'notifications';

export interface JourneyNavLink {
  route: string;
  queryParams?: Record<string, string>;
  icon: string;
  labelKey?: string;
  label?: string;
  badge?: JourneyBadgeKind;
  disabled?: boolean;
}

export interface JourneyNavGroup {
  id: string;
  labelKey?: string;
  label?: string;
  icon: string;
  links: JourneyNavLink[];
}

export interface JourneyMenuOptions {
  /**
   * École purement préscolaire (crèche/maternelle, ex. Ladonisô) : le menu
   * pédagogie oriente vers le bulletin de compétences (bulletins-section)
   * plutôt que le bulletin trimestriel à notes /20, sans objet à cet âge.
   */
  preschoolOnly?: boolean;
}

export const DIRECTION_CENTRALE_ROLES: Role[] = [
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

export const MINISTRY_ROLES: Role[] = [
  'SUPERVISEUR_MENA',
  'MINISTRE',
  'DGPE',
  'DPS',
  'DISI',
  'DESPS',
];
export const TERRITORY_ROLES: Role[] = ['DREN', 'SUPERVISEUR_DRENA', 'SUPERVISEUR_IEPP'];
/**
 * Union de tous les rôles autorisés sur le portail ministère
 * (`ladoniso.ci/ministere/**`) — inclut SUPER_ADMIN (accès démo/support).
 */
export const INSTITUTION_ROLES: Role[] = [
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

/** Contexte minimal nécessaire pour situer un utilisateur dans un espace. */
export interface JourneyUser {
  roles: readonly Role[];
  ecoleSlug?: string | null;
}

/**
 * Préfixe canonique de l'espace d'un utilisateur :
 *   SUPER_ADMIN            → /supervision
 *   Comptes ministère/DREN → /ministere
 *   Comptes école          → /{slug}/logiciel
 *
 * Défini ici (et non dans le garde de redirection) pour rester la source
 * unique consommée à la fois par les gardes, le login et la page 404.
 */
export function canonicalPrefixFor(user: JourneyUser): string | null {
  if (user.roles.includes('SUPER_ADMIN')) return '/supervision';
  if (INSTITUTION_ROLES.some((role) => user.roles.includes(role))) return '/ministere';
  if (user.ecoleSlug) return `/${user.ecoleSlug}/logiciel`;
  return null;
}

@Injectable({ providedIn: 'root' })
export class UserJourneyService {
  homeRouteFor(roles: readonly Role[]): string {
    if (this.has(roles, 'SUPER_ADMIN')) return '/supervision';
    if (this.hasAny(roles, MINISTRY_ROLES)) return '/pilotage-national';
    if (this.hasAny(roles, TERRITORY_ROLES)) return '/pilotage-territorial';
    if (this.hasAny(roles, DIRECTION_CENTRALE_ROLES)) return '/institutionnel';
    if (this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) return '/dashboard';
    if (this.has(roles, 'SURVEILLANT')) return '/surveillance';
    if (this.has(roles, 'GESTIONNAIRE_CANTINE')) return '/cantine-repas';
    if (this.has(roles, 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE')) return '/mon-activite';
    if (this.hasAny(roles, ['ENSEIGNANT', 'ATSEM'])) return '/tableau-de-bord-enseignant';
    if (this.has(roles, 'PARENT')) return '/parent/dashboard';
    return '/login';
  }

  /**
   * Atterrissage canonique — DIRECTEMENT préfixé.
   *
   * `homeRouteFor` renvoie une route à plat (`/dashboard`). Naviguer dessus
   * après connexion faisait passer CHAQUE utilisateur par le filet `**`, qui
   * la réécrivait en `/{slug}/logiciel/dashboard` : le « filet de
   * compatibilité legacy » était en réalité le chemin nominal de toute
   * navigation post-login, avec un aller-retour de routage à chaque fois.
   * On vise désormais l'URL finale du premier coup.
   */
  canonicalHomeRouteFor(user: JourneyUser): string {
    const home = this.homeRouteFor(user.roles);
    if (home === '/login') return '/login';

    const prefix = canonicalPrefixFor(user);
    if (!prefix) return home;

    // Le SUPER_ADMIN atterrit sur `/supervision`, qui EST déjà son préfixe.
    if (home === prefix || home.startsWith(`${prefix}/`)) return home;

    return `${prefix}${home}`;
  }

  soloLinksFor(roles: readonly Role[]): JourneyNavLink[] {
    if (this.has(roles, 'SUPER_ADMIN')) {
      return [
        { route: '/supervision', icon: '🛰️', label: 'Supervision' },
        { route: '/nouvelle-ecole', icon: '➕', label: 'Nouvelle école' },
        { route: '/supervision/utilisateurs', icon: '👥', label: 'Utilisateurs' },
        { route: '/supervision/alertes', icon: '🚨', label: 'Alertes' },
        { route: '/referentiel-territorial', icon: '🗂️', label: 'Référentiel territorial' },
      ];
    }

    if (this.hasAny(roles, INSTITUTION_ROLES)) {
      return this.institutionLinksFor(roles);
    }

    if (this.has(roles, 'PARENT')) {
      return [{ route: '/parent/dashboard', icon: '🏠', labelKey: 'menu.accueil' }];
    }

    if (this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) {
      return [{ route: '/dashboard', icon: '📊', labelKey: 'nav.dashboard' }];
    }

    if (this.has(roles, 'SURVEILLANT')) {
      return [{ route: '/surveillance', icon: '🚪', label: 'Accueil surveillance' }];
    }

    if (this.has(roles, 'GESTIONNAIRE_CANTINE')) {
      return [{ route: '/cantine-repas', icon: '🍽️', labelKey: 'menu.cantineRepas' }];
    }

    if (this.has(roles, 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE')) {
      return [{ route: '/mon-activite', icon: '🏅', label: 'Mon activité' }];
    }

    if (this.hasAny(roles, ['ENSEIGNANT', 'ATSEM'])) {
      return [{ route: '/tableau-de-bord-enseignant', icon: '📊', labelKey: 'menu.accueil' }];
    }

    return [];
  }

  menuGroupsFor(roles: readonly Role[], options: JourneyMenuOptions = {}): JourneyNavGroup[] {
    if (this.hasAny(roles, INSTITUTION_ROLES)) return [];
    if (this.has(roles, 'PARENT')) return this.parentGroups();
    if (this.has(roles, 'SURVEILLANT') && !this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) {
      return this.gateAgentGroups();
    }
    if (
      this.hasAny(roles, ['ENSEIGNANT', 'ATSEM']) &&
      !this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])
    ) {
      return this.teacherGroups(this.has(roles, 'ENSEIGNANT'), options);
    }
    if (this.has(roles, 'GESTIONNAIRE_CANTINE') && !this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])) {
      return this.cantineGroups();
    }
    if (
      this.has(roles, 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE') &&
      !this.hasAny(roles, ['DIRECTEUR', 'ADMIN'])
    ) {
      // Pas de groupe : le lien solo `/mon-activite` (soloLinksFor) est déjà
      // l'unique écran de ce rôle — un groupe ne ferait que le dupliquer
      // (même route, même libellé), comme pour DIRECTEUR/SURVEILLANT/
      // ENSEIGNANT dont le lien solo n'a pas non plus de groupe associé.
      return [];
    }
    return this.schoolAdminGroups(options);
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

  private parentGroups(): JourneyNavGroup[] {
    return [
      {
        id: 'parent-vie-scolaire',
        labelKey: 'menu.vieScolaire',
        icon: '🎓',
        links: [
          { route: '/emploi-du-temps', icon: '🗓️', label: 'Emploi du temps' },
          { route: '/cahier', icon: '📚', label: 'Cours et devoirs' },
          { route: '/journal-de-vie', icon: '📖', labelKey: 'nav.journalDeVie' },
          { route: '/mon-dossier', icon: '📄', label: 'Dossier d’inscription' },
          { route: '/bulletins', icon: '🗂️', labelKey: 'menu.bulletins' },
          { route: '/parent/carnet', icon: '📘', labelKey: 'parentDashboard.carnet' },
          { route: '/parent/cantine', icon: '🍽️', labelKey: 'aurore.serviceCantine' },
          { route: '/agenda', icon: '📅', labelKey: 'nav.agenda', badge: 'agenda' },
          { route: '/parent/aide-maison', icon: '🏠', labelKey: 'menu.aideMaison' },
          { route: '/parent/extra-scolaire', icon: '🏅', labelKey: 'menu.extraScolaire' },
          { route: '/parent/sante', icon: '🏥', labelKey: 'nav.sante' },
        ],
      },
      {
        id: 'parent-communication',
        labelKey: 'menu.communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', labelKey: 'nav.messages', badge: 'messages' },
          {
            route: '/notifications',
            icon: '🔔',
            labelKey: 'nav.notifications',
            badge: 'notifications',
          },
        ],
      },
      {
        id: 'parent-compte',
        labelKey: 'menu.paiementsDroits',
        icon: '🛡️',
        links: [
          { route: '/mes-paiements', icon: '💳', labelKey: 'menu.paiements' },
          { route: '/mes-droits', icon: '🛡️', labelKey: 'menu.mesDroits' },
        ],
      },
    ];
  }

  private teacherGroups(enseignant: boolean, options: JourneyMenuOptions): JourneyNavGroup[] {
    const pedagogie: JourneyNavGroup = {
      id: 'classe-pedagogie',
      label: 'Pédagogie',
      icon: '📘',
      links: [
        { route: '/emploi-du-temps', icon: '🗓️', label: 'Emploi du temps' },
        { route: '/cahier', icon: '📚', label: 'Cours et devoirs' },
        ...(!options.preschoolOnly
          ? [{ route: '/evaluations', icon: '📝', label: 'Évaluations' }]
          : []),
        {
          route: options.preschoolOnly ? '/bulletins-section' : '/bulletin-trimestre',
          icon: '📄',
          label: 'Bulletins',
        },
        { route: '/aide-maison', icon: '🏠', label: 'Aide à la maison' },
      ],
    };
    return [
      ...(enseignant ? [pedagogie] : []),
      {
        id: 'classe-quotidien',
        labelKey: 'menu.classe',
        icon: '🎓',
        links: [
          { route: '/presences', icon: '✅', labelKey: 'nav.presences' },
          { route: '/pointage', icon: '🕐', labelKey: 'menu.pointage' },
          { route: '/gestion-sorties', icon: '🚸', labelKey: 'menu.sorties' },
          { route: '/suivi-journalier', icon: '📸', labelKey: 'menu.suiviJournalier' },
          { route: '/acquis', icon: '🎯', labelKey: 'nav.acquis' },
          { route: '/galerie', icon: '🖼️', labelKey: 'nav.galerie' },
          { route: '/sante-classe', icon: '🏥', labelKey: 'menu.santeClasse' },
        ],
      },
      {
        id: 'classe-communication',
        labelKey: 'menu.communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', labelKey: 'nav.messages', badge: 'messages' },
          { route: '/agenda', icon: '📅', labelKey: 'nav.agenda' },
          {
            route: '/notifications',
            icon: '🔔',
            labelKey: 'nav.notifications',
            badge: 'notifications',
          },
        ],
      },
    ];
  }

  private gateAgentGroups(): JourneyNavGroup[] {
    return [
      {
        id: 'surveillance-entree',
        labelKey: 'menu.vieScolaire',
        icon: '🚪',
        links: [
          { route: '/pointage', icon: '🕐', labelKey: 'menu.pointage' },
          { route: '/eleves', icon: '👧', labelKey: 'nav.eleves' },
          { route: '/notifications', icon: '🚨', label: 'Alertes', badge: 'notifications' },
          { route: '/messages', icon: '✉️', labelKey: 'nav.messages' },
        ],
      },
    ];
  }

  private cantineGroups(): JourneyNavGroup[] {
    return [
      {
        id: 'cantine-gestion',
        labelKey: 'menu.cantine',
        icon: '🍽️',
        // `/cantine-repas` est déjà le lien solo (soloLinksFor) : l'y
        // remettre ici ne faisait que le dupliquer dans le menu.
        links: [{ route: '/cantine', icon: '📋', labelKey: 'menu.cantineMenus' }],
      },
      {
        id: 'cantine-communication',
        labelKey: 'menu.communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', labelKey: 'nav.messages', badge: 'messages' },
          {
            route: '/notifications',
            icon: '🔔',
            labelKey: 'nav.notifications',
            badge: 'notifications',
          },
        ],
      },
    ];
  }

  private schoolAdminGroups(options: JourneyMenuOptions = {}): JourneyNavGroup[] {
    // Préscolaire : évaluation par compétences/acquis, pas de notes /20.
    const bulletinLink: JourneyNavLink = options.preschoolOnly
      ? { route: '/bulletins-section', icon: '📄', labelKey: 'menu.bulletinsCompetences' }
      : { route: '/bulletin-trimestre', icon: '📄', labelKey: 'menu.bulletins' };
    return [
      {
        id: 'direction-base-ecole',
        labelKey: 'menu.ecole',
        icon: '🏫',
        links: [
          { route: '/eleves', icon: '👧', labelKey: 'nav.eleves' },
          { route: '/sections', icon: '🏛️', labelKey: 'nav.sections' },
          { route: '/inscriptions', icon: '✍️', labelKey: 'nav.inscriptions' },
          { route: '/utilisateurs', icon: '👥', labelKey: 'menu.enseignantsParents' },
          { route: '/import-eleves', icon: '⬆️', labelKey: 'menu.importEleves' },
          { route: '/import-enseignants', icon: '⬆️', labelKey: 'menu.importEnseignants' },
          { route: '/parametres-ecole', icon: '🏫', labelKey: 'menu.parametresEcole' },
        ],
      },
      {
        id: 'direction-vie-scolaire',
        labelKey: 'menu.vieScolaire',
        icon: '🗓️',
        links: [
          { route: '/presences', icon: '✅', labelKey: 'nav.presences' },
          { route: '/pointage', icon: '🕐', labelKey: 'menu.pointage' },
          { route: '/gestion-sorties', icon: '🚸', labelKey: 'menu.sorties' },
          { route: '/suivi-journalier', icon: '📸', labelKey: 'menu.suiviJournalier' },
          { route: '/agenda', icon: '📅', labelKey: 'nav.agenda' },
          { route: '/sante', icon: '🏥', labelKey: 'nav.sante' },
          { route: '/cantine', icon: '🍽️', labelKey: 'menu.cantineMenus' },
          { route: '/cantine-repas', icon: '🍽️', labelKey: 'menu.cantineRepas' },
          { route: '/extra-scolaire', icon: '🏅', label: 'Extra-scolaire' },
        ],
      },
      {
        id: 'direction-pedagogie',
        labelKey: 'menu.pedagogie',
        icon: '🎯',
        links: [
          { route: '/acquis', icon: '🎯', labelKey: 'nav.acquis' },
          { route: '/aide-maison', icon: '🏠', labelKey: 'menu.aideMaison' },
          { route: '/evaluations', icon: '📝', labelKey: 'menu.evaluations' },
          bulletinLink,
          { route: '/emploi-du-temps', icon: '🗓️', label: 'Emploi du temps' },
          { route: '/cahier', icon: '📚', label: 'Cours et devoirs' },
          { route: '/referentiel', icon: '📚', labelKey: 'nav.referentiel' },
        ],
      },
      {
        id: 'direction-communication',
        labelKey: 'menu.communication',
        icon: '✉️',
        links: [
          { route: '/messages', icon: '✉️', labelKey: 'nav.messages', badge: 'messages' },
          {
            route: '/notifications',
            icon: '🔔',
            labelKey: 'nav.notifications',
            badge: 'notifications',
          },
          { route: '/annuaire', icon: '📒', labelKey: 'nav.annuaire' },
          { route: '/galerie', icon: '🖼️', labelKey: 'nav.galerie' },
          { route: '/sms-settings', icon: '💬', labelKey: 'menu.notificationsSms' },
          { route: '/whatsapp', icon: '📱', labelKey: 'menu.whatsapp' },
        ],
      },
      {
        id: 'direction-pilotage',
        labelKey: 'menu.pilotageAnalyses',
        icon: '📊',
        links: [
          { route: '/pilotage', icon: '🏫', labelKey: 'menu.pilotageStatmen' },
          { route: '/alerte-decrochage', icon: '🛟', labelKey: 'menu.alerteDecrochage' },
          { route: '/registre-ia', icon: '🤖', labelKey: 'menu.registreIa' },
        ],
      },
      {
        id: 'direction-finances',
        labelKey: 'menu.finances',
        icon: '💰',
        links: [
          { route: '/frais', icon: '💰', labelKey: 'menu.fraisScolaires' },
          { route: '/grilles-tarifaires', icon: '🧾', labelKey: 'menu.grillesTarifaires' },
          {
            route: '/paiement-mobile-settings',
            icon: '🧡',
            labelKey: 'menu.paiementMobile',
          },
          { route: '/abonnement', icon: '📦', labelKey: 'menu.abonnement', disabled: true },
        ],
      },
      {
        id: 'direction-conformite',
        labelKey: 'menu.donneesConformite',
        icon: '🔐',
        links: [
          { route: '/residence-donnees', icon: '🌍', labelKey: 'menu.residenceDonnees' },
          { route: '/file-dsar', icon: '📨', labelKey: 'menu.demandesRgpd' },
          { route: '/journal', icon: '📋', labelKey: 'nav.journal' },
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
