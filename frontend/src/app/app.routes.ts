import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { rolesGuard } from './core/guards/roles.guard';
import { schoolOnlyGuard } from './core/guards/school-only.guard';
import { schoolContextGuard } from './core/guards/school-context.guard';
import { legacyRedirectGuard } from './core/guards/legacy-redirect.guard';
import { ministereIndexGuard } from './core/guards/ministere-index.guard';
import { redirectIfAuthenticatedGuard } from './core/guards/redirect-if-authenticated.guard';
import { schoolPortalGuard } from './core/guards/school-portal.guard';
import { policiesGuard } from './core/guards/policies.guard';
import { passwordChangeGuard } from './core/guards/password-change.guard';
import { INSTITUTION_ROLES } from './core/services/user-journey.service';

// ── Module de redirection multi-tenant ──────────────────────────────────────
// Trois espaces canoniques, calculés selon le rôle de l'utilisateur :
//   Super-admin → /supervision/**
//   Ministère   → /ministere/**
//   École       → /:schoolSlug/logiciel/**
// Toute ancienne URL à plat (favoris, icônes PWA déjà installées, liens
// internes non modifiés) reste fonctionnelle : le filet `legacyRedirectGuard`
// (dernière route, `**`) la réécrit transparemment vers son équivalent
// canonique. Voir SUPERVISION_ROADMAP.md.

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },

  // ── Authentification (public) ────────────────────────────────────────────
  // redirectIfAuthenticatedGuard sur chaque route : un utilisateur déjà
  // connecté ne doit jamais pouvoir afficher l'écran de connexion d'un
  // AUTRE portail (ex. un DIRECTEUR d'école qui tape /super-admin/login
  // dans la barre d'adresse pendant sa session) — il est immédiatement
  // renvoyé vers son propre atterrissage canonique.
  {
    path: 'login',
    canActivate: [redirectIfAuthenticatedGuard],
    loadComponent: () =>
      import('./features/auth/access-portal/access-portal.component').then(
        (m) => m.AccessPortalComponent,
      ),
  },
  {
    path: 'login/ministere',
    canActivate: [redirectIfAuthenticatedGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'super-admin/login',
    canActivate: [redirectIfAuthenticatedGuard],
    loadComponent: () =>
      import('./features/auth/super-admin-login/super-admin-login.component').then(
        (m) => m.SuperAdminLoginComponent,
      ),
  },
  {
    path: 'login/ecole/:schoolId',
    canActivate: [redirectIfAuthenticatedGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },
  {
    // Portail de connexion dédié par établissement, via slug lisible
    // (ex. /login/epv-les-collinettes). Déclaré après les routes login
    // statiques (ministere) pour ne pas les masquer.
    //
    // `schoolPortalGuard` vérifie que le slug désigne un établissement RÉEL :
    // sans lui, `/login/nimporte-quoi` affichait un « Portail école » complet
    // pour une école inexistante, et la page de connexion servait de fourre-tout
    // à toutes les URL erronées.
    path: 'login/:slug',
    canActivate: [redirectIfAuthenticatedGuard, schoolPortalGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
  },

  // ── Page « introuvable » publique (404) ──────────────────────────────────
  // Atterrissage de toute URL erronée saisie hors session. Doit rester
  // accessible sans authentification.
  {
    path: 'introuvable',
    loadComponent: () =>
      import('./features/introuvable/introuvable.component').then((m) => m.IntrouvableComponent),
  },

  // ── Pages publiques ───────────────────────────────────────────────────────
  {
    path: 'partage-album/:token',
    // Route publique — pas de canActivate
    loadComponent: () =>
      import('./features/galerie-partage/galerie-partage.component').then(
        (m) => m.GaleriePartageComponent,
      ),
  },
  {
    path: 'confidentialite',
    // Route publique — pas de canActivate
    loadComponent: () =>
      import('./features/politique-confidentialite/politique-confidentialite.component').then(
        (m) => m.PolitiqueConfidentialiteComponent,
      ),
  },
  {
    path: 'inscription/:slug',
    // Route publique — dépôt de dossier famille avant connexion.
    // Une seule fiche pour tous les niveaux : le parcours a disparu de l'URL.
    loadComponent: () =>
      import('./features/inscription-ladoniso/inscription-ladoniso.component').then(
        (m) => m.InscriptionLadonisoComponent,
      ),
  },
  {
    // Ancienne URL par parcours, restée dans des liens et des QR codes déjà
    // imprimés : elle mène à la fiche unique plutôt qu'à un 404.
    path: 'reinscription/:slug/:parcours',
    redirectTo: 'inscription/:slug',
  },
  {
    // Route publique — suivi d'un dossier par la famille, sans compte.
    // L'accès exige le couple numéro de dossier + date de naissance.
    path: 'suivi-dossier/:slug',
    loadComponent: () =>
      import('./features/suivi-dossier/suivi-dossier.component').then(
        (m) => m.SuiviDossierComponent,
      ),
  },

  // ── Utilitaires transverses (hors périmètre école/ministère/super-admin) ─
  // Comptes personnels ou pages mélangeant école + super-admin/tutelle :
  // rattacher artificiellement l'une des trois racines n'apporterait rien,
  // elles restent volontairement à plat.
  {
    path: 'paiements/retour',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/paiement-retour/paiement-retour.component').then(
        (m) => m.PaiementRetourComponent,
      ),
  },
  {
    path: 'securite/mfa',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/securite-mfa/securite-mfa.component').then((m) => m.SecuriteMfaComponent),
  },
  {
    path: 'securite/mot-de-passe',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/changement-mot-de-passe/changement-mot-de-passe.component').then(
        (m) => m.ChangementMotDePasseComponent,
      ),
  },
  {
    path: 'profil',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/profil/profil.component').then((m) => m.ProfilComponent),
  },
  {
    path: 'politiques/validation',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/policy-acceptance/policy-acceptance.component').then(
        (m) => m.PolicyAcceptanceComponent,
      ),
  },
  {
    path: 'registre-ia',
    canActivate: [authGuard, rolesGuard, passwordChangeGuard, policiesGuard],
    data: { roles: ['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISEUR_MENA'] },
    loadComponent: () =>
      import('./features/registre-ia/registre-ia.component').then((m) => m.RegistreIaComponent),
  },
  {
    path: 'residence-donnees',
    canActivate: [authGuard, rolesGuard, passwordChangeGuard, policiesGuard],
    data: { roles: ['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN', 'DISI', 'SUPERVISEUR_MENA'] },
    loadComponent: () =>
      import('./features/data-residency/data-residency.component').then(
        (m) => m.DataResidencyComponent,
      ),
  },
  {
    path: 'utilisateurs',
    canActivate: [authGuard, rolesGuard, passwordChangeGuard, policiesGuard],
    data: { roles: ['DIRECTEUR', 'ADMIN', 'SUPER_ADMIN'] },
    loadComponent: () =>
      import('./features/utilisateurs/utilisateurs.component').then((m) => m.UtilisateursComponent),
  },

  // ── Console super-admin — ladoniso.ci/supervision ────────────────────────
  {
    // Console d'administration plateforme (super-admin) — layout premium
    // commun (US-ADM-08). Les gardes portées par le parent s'appliquent à
    // toutes les pages enfants.
    // NB : mfaGuard temporairement désactivé (US-ADM-07) le temps de valider
    // le parcours MFA de bout en bout ; l'accès console est protégé côté
    // layout par un mot de passe démo. Réactiver mfaGuard ensuite.
    path: '',
    canActivate: [authGuard, rolesGuard],
    data: { roles: ['SUPER_ADMIN'] },
    loadComponent: () =>
      import('./features/supervision/supervision-layout.component').then(
        (m) => m.SupervisionLayoutComponent,
      ),
    children: [
      {
        path: 'supervision/alertes',
        loadComponent: () =>
          import('./features/alertes/alertes.component').then((m) => m.AlertesComponent),
      },
      {
        path: 'supervision/utilisateurs',
        loadComponent: () =>
          import('./features/utilisateurs/utilisateurs.component').then(
            (m) => m.UtilisateursComponent,
          ),
      },
      {
        path: 'supervision/ecoles/:id',
        loadComponent: () =>
          import('./features/supervision/school-detail.component').then(
            (m) => m.SchoolDetailComponent,
          ),
      },
      {
        path: 'supervision',
        loadComponent: () =>
          import('./features/supervision/supervision.component').then(
            (m) => m.SupervisionComponent,
          ),
      },
      {
        path: 'nouvelle-ecole',
        loadComponent: () =>
          import('./features/nouvelle-ecole/nouvelle-ecole.component').then(
            (m) => m.NouvelleEcoleComponent,
          ),
      },
      {
        path: 'referentiel-territorial',
        loadComponent: () =>
          import('./features/referentiel-territorial/referentiel-territorial.component').then(
            (m) => m.ReferentielTerritorialComponent,
          ),
      },
      {
        // 404 de l'espace supervision. DOIT exister : le legacyRedirectGuard y
        // envoie les URL déjà canoniques mais non résolues. Sans cette route,
        // elles retomberaient sur `**` et reboucleraient indéfiniment.
        path: 'supervision/introuvable',
        loadComponent: () =>
          import('./features/introuvable/introuvable.component').then(
            (m) => m.IntrouvableComponent,
          ),
      },
    ],
  },

  // ── Portail ministère — ladoniso.ci/ministere/** ─────────────────────────
  {
    path: 'ministere',
    canActivate: [authGuard, rolesGuard],
    data: { roles: INSTITUTION_ROLES },
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [ministereIndexGuard],
        loadComponent: () =>
          import('./shared/global-loading/global-loading.component').then(
            (m) => m.GlobalLoadingComponent,
          ),
      },
      {
        path: 'alertes',
        canActivate: [authGuard, rolesGuard],
        data: {
          roles: [
            'SUPER_ADMIN',
            'SUPERVISEUR_MENA',
            'MINISTRE',
            'DGPE',
            'DPS',
            'DISI',
            'DREN',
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
          ],
        },
        loadComponent: () =>
          import('./features/alertes/alertes.component').then((m) => m.AlertesComponent),
      },
      {
        path: 'institutionnel',
        canActivate: [authGuard, rolesGuard],
        data: {
          roles: [
            'SUPER_ADMIN',
            'SUPERVISEUR_MENA',
            'MINISTRE',
            'DGPE',
            'DPS',
            'DISI',
            'DREN',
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
          ],
        },
        loadComponent: () =>
          import('./features/institutionnel/institutionnel.component').then(
            (m) => m.InstitutionnelComponent,
          ),
      },
      {
        path: 'pilotage-territorial',
        canActivate: [authGuard, rolesGuard],
        data: { roles: ['SUPER_ADMIN', 'SUPERVISEUR_IEPP', 'SUPERVISEUR_DRENA', 'DREN'] },
        loadComponent: () =>
          import('./features/pilotage-territorial/pilotage-territorial.component').then(
            (m) => m.PilotageTerritorialComponent,
          ),
      },
      {
        path: 'pilotage-national',
        canActivate: [authGuard, rolesGuard],
        data: {
          roles: ['SUPER_ADMIN', 'SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI', 'DESPS'],
        },
        loadComponent: () =>
          import('./features/pilotage-national/pilotage-national.component').then(
            (m) => m.PilotageNationalComponent,
          ),
      },
      {
        path: 'connecteur-sige',
        canActivate: [authGuard, rolesGuard],
        data: {
          roles: ['SUPER_ADMIN', 'SUPERVISEUR_MENA', 'MINISTRE', 'DGPE', 'DPS', 'DISI', 'DTSI'],
        },
        loadComponent: () =>
          import('./features/connecteur-sige/connecteur-sige.component').then(
            (m) => m.ConnecteurSigeComponent,
          ),
      },
      {
        // 404 de l'espace ministère (cf. legacyRedirectGuard).
        path: 'introuvable',
        loadComponent: () =>
          import('./features/introuvable/introuvable.component').then(
            (m) => m.IntrouvableComponent,
          ),
      },
    ],
  },

  // ── Espace établissement — ladoniso.ci/:schoolSlug/logiciel/** ──────────
  {
    path: ':schoolSlug/logiciel',
    canActivate: [authGuard, schoolContextGuard, passwordChangeGuard, policiesGuard],
    children: [
      {
        path: 'parent/dashboard',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-dashboard/parent-dashboard.component').then(
            (m) => m.ParentDashboardComponent,
          ),
      },
      {
        path: 'mes-droits',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/mes-droits/mes-droits.component').then((m) => m.MesDroitsComponent),
      },
      {
        path: 'parent-dashboard',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-dashboard/parent-dashboard.component').then(
            (m) => m.ParentDashboardComponent,
          ),
      },
      {
        path: 'parent/cantine',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-cantine-history/parent-cantine-history.component').then(
            (m) => m.ParentCantineHistoryComponent,
          ),
      },
      {
        path: 'parent/aide-maison',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-aide-maison/parent-aide-maison.component').then(
            (m) => m.ParentAideMaisonComponent,
          ),
      },
      {
        path: 'parent/extra-scolaire',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-extra-scolaire/parent-extra-scolaire.component').then(
            (m) => m.ParentExtraScolaireComponent,
          ),
      },
      {
        path: 'parent/sante',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/sante/sante.component').then((m) => m.SanteComponent),
      },
      {
        path: 'parent/carnet',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/carnet-numerique/carnet-numerique.component').then(
            (m) => m.CarnetNumeriqueComponent,
          ),
      },
      {
        path: 'dashboard',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'pilotage',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/pilotage/pilotage.component').then((m) => m.PilotageComponent),
      },
      {
        path: 'locaux-infrastructures',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/locaux-infrastructures/locaux-infrastructures.component').then(
            (m) => m.LocauxInfrastructuresComponent,
          ),
      },
      {
        path: 'alerte-decrochage',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () => import('./features/ews/ews.component').then((m) => m.EwsComponent),
      },
      {
        path: 'file-dsar',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/file-dsar/file-dsar.component').then((m) => m.FileDsarComponent),
      },
      {
        path: 'residence-donnees',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/data-residency/data-residency.component').then(
            (m) => m.DataResidencyComponent,
          ),
      },
      {
        path: 'tableau-de-bord-enseignant',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM'] },
        loadComponent: () =>
          import('./features/tableau-de-bord-enseignant/tableau-de-bord-enseignant.component').then(
            (m) => m.TableauDeBordEnseignantComponent,
          ),
      },
      {
        path: 'notifications/preferences',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/notification-settings/notification-settings.component').then(
            (m) => m.NotificationSettingsComponent,
          ),
      },
      {
        path: 'notifications',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/notifications/notifications.component').then(
            (m) => m.NotificationsComponent,
          ),
      },
      {
        path: 'messages',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/messages/messages.component').then((m) => m.MessagesComponent),
      },
      {
        path: 'presences',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/presences/presences.component').then((m) => m.PresencesComponent),
      },
      {
        path: 'acquis',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/acquis/acquis.component').then((m) => m.AcquisComponent),
      },
      {
        path: 'aide-maison',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/staff-aide-maison/staff-aide-maison.component').then(
            (m) => m.StaffAideMaisonComponent,
          ),
      },
      {
        path: 'evaluations',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/evaluations/evaluations.component').then(
            (m) => m.EvaluationsComponent,
          ),
      },
      {
        path: 'bulletin-trimestre',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/bulletin-trimestre/bulletin-trimestre.component').then(
            (m) => m.BulletinTrimestreComponent,
          ),
      },
      // Portfolio temporairement désactivé (S9-02) — composant conservé pour réactivation
      // { path: 'portfolio', loadComponent: () => import('./features/portfolio/portfolio.component').then((m) => m.PortfolioComponent) },
      {
        path: 'sections',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/sections/sections.component').then((m) => m.SectionsComponent),
      },
      {
        path: 'agenda',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/agenda/agenda.component').then((m) => m.AgendaComponent),
      },
      {
        path: 'calendrier-scolaire',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/calendrier-scolaire/calendrier-scolaire.component').then(
            (m) => m.CalendrierScolaireComponent,
          ),
      },
      {
        // Écran unique d'instruction : liste ou tableau, campagne, pièces et
        // relances au même endroit. C'est la cible du menu (`nav.inscriptions`).
        path: 'inscriptions',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/dossiers/dossiers.component').then((m) => m.DossiersComponent),
      },
      {
        // Instruction d'un dossier : une PAGE, pas une modale. On l'ouvre dans
        // un onglet, on la partage par lien, et un rechargement n'en fait pas
        // perdre le fil.
        path: 'inscriptions/:id',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/dossier-detail/dossier-detail.component').then(
            (m) => m.DossierDetailComponent,
          ),
      },
      {
        // L'ancienne adresse reste vivante : le dashboard y renvoie depuis
        // l'alerte de rentrée, et la direction l'a en favori.
        path: 'dossiers',
        redirectTo: 'inscriptions',
        pathMatch: 'full',
      },
      {
        path: 'sante',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/sante/sante.component').then((m) => m.SanteComponent),
      },
      {
        path: 'import-eleves',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/import-eleves/import-eleves.component').then(
            (m) => m.ImportElevesComponent,
          ),
      },
      {
        path: 'import-enseignants',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/import-enseignants/import-enseignants.component').then(
            (m) => m.ImportEnseignantsComponent,
          ),
      },
      {
        path: 'eleves',
        canActivate: [authGuard, schoolOnlyGuard],
        children: [
          {
            // Annuaire complet des élèves : réservé au personnel (un parent ne
            // doit pas parcourir tous les élèves). La fiche `:id` reste ouverte au
            // parent pour SON enfant — le backend cloisonne l'accès aux données.
            path: '',
            canActivate: [rolesGuard],
            data: { roles: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT'] },
            loadComponent: () =>
              import('./features/eleves/eleves-list/eleves-list.component').then(
                (m) => m.ElevesListComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./features/eleves/eleve-detail/eleve-detail.component').then(
                (m) => m.EleveDetailComponent,
              ),
          },
        ],
      },
      {
        path: 'referentiel',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
        loadComponent: () =>
          import('./features/referentiel/referentiel.component').then(
            (m) => m.ReferentielComponent,
          ),
      },
      {
        path: 'config-ecole',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/config-ecole/config-ecole.component').then(
            (m) => m.ConfigEcoleComponent,
          ),
      },
      {
        path: 'parametres-ecole',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/parametres-ecole/parametres-ecole.component').then(
            (m) => m.ParametresEcoleComponent,
          ),
      },
      {
        path: 'mes-paiements',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/mes-paiements/mes-paiements.component').then(
            (m) => m.MesPaiementsComponent,
          ),
      },
      {
        path: 'paiements/retour',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/paiement-retour/paiement-retour.component').then(
            (m) => m.PaiementRetourComponent,
          ),
      },
      {
        path: 'sms-settings',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/sms-settings/sms-settings.component').then(
            (m) => m.SmsSettingsComponent,
          ),
      },
      {
        path: 'paiement-mobile-settings',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/paiement-mobile-settings/paiement-mobile-settings.component').then(
            (m) => m.PaiementMobileSettingsComponent,
          ),
      },
      {
        path: 'frais',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/frais/frais.component').then((m) => m.FraisComponent),
      },
      {
        path: 'cantine',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN', 'GESTIONNAIRE_CANTINE'] },
        loadComponent: () =>
          import('./features/cantine/cantine.component').then((m) => m.CantineComponent),
      },
      {
        path: 'cantine-repas',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN', 'GESTIONNAIRE_CANTINE'] },
        loadComponent: () =>
          import('./features/cantine-repas/cantine-repas.component').then(
            (m) => m.CantineRepasComponent,
          ),
      },
      {
        path: 'extra-scolaire',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/extra-scolaire/extra-scolaire.component').then(
            (m) => m.ExtraScolaireComponent,
          ),
      },
      {
        path: 'mon-activite',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'] },
        loadComponent: () =>
          import('./features/mon-activite/mon-activite.component').then(
            (m) => m.MonActiviteComponent,
          ),
      },
      {
        path: 'emploi-du-temps',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/emploi-du-temps/emploi-du-temps.component').then(
            (m) => m.EmploiDuTempsComponent,
          ),
      },
      {
        path: 'galerie',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/galerie/galerie.component').then((m) => m.GalerieComponent),
      },
      {
        path: 'bulletins',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/bulletins-parent/bulletins-parent.component').then(
            (m) => m.BulletinsParentComponent,
          ),
      },
      {
        path: 'bulletin/:eleveId',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
        loadComponent: () =>
          import('./features/bulletin/bulletin.component').then((m) => m.BulletinComponent),
      },
      {
        path: 'recherche',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT'] },
        loadComponent: () =>
          import('./features/recherche/recherche.component').then((m) => m.RechercheComponent),
      },
      {
        path: 'annuaire',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT'] },
        loadComponent: () =>
          import('./features/annuaire/annuaire.component').then((m) => m.AnnuaireComponent),
      },
      {
        path: 'journal',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/journal/journal.component').then((m) => m.JournalComponent),
      },
      {
        path: 'journal-de-vie',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/parent-timeline/parent-timeline.component').then(
            (m) => m.ParentTimelineComponent,
          ),
      },
      {
        path: 'consentements',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/consentements/consentements.component').then(
            (m) => m.ConsentsComponent,
          ),
      },
      {
        path: 'vie-quotidienne',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/vie-quotidienne/vie-quotidienne-page.component').then(
            (m) => m.VieQuotidiennePageComponent,
          ),
      },
      {
        path: 'suivi-journalier',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/suivi-journalier/suivi-journalier.component').then(
            (m) => m.SuiviJournalierComponent,
          ),
      },
      {
        path: 'gestion-sorties',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/gestion-sorties/gestion-sorties.component').then(
            (m) => m.GestionSortiesComponent,
          ),
      },
      {
        path: 'surveillance',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['SURVEILLANT'] },
        loadComponent: () =>
          import('./features/surveillance/surveillance-dashboard.component').then(
            (m) => m.SurveillanceDashboardComponent,
          ),
      },
      {
        path: 'pointage',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'SURVEILLANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/pointage/pointage.component').then((m) => m.PointageComponent),
      },
      {
        path: 'sante-classe',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/sante-classe/sante-classe.component').then(
            (m) => m.SanteClasseComponent,
          ),
      },
      {
        path: 'bulletins-section',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/bulletins-section/bulletins-section.component').then(
            (m) => m.BulletinsSectionComponent,
          ),
      },
      {
        path: 'annee-en-chiffres',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT'] },
        loadComponent: () =>
          import('./features/annee-en-chiffres/annee-en-chiffres.component').then(
            (m) => m.AnneeEnChiffresComponent,
          ),
      },
      {
        path: 'animations',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['PARENT', 'ENSEIGNANT', 'ATSEM', 'DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/animations/animations.component').then((m) => m.AnimationsComponent),
      },
      {
        path: 'abonnement',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/abonnement/abonnement.component').then((m) => m.AbonnementComponent),
      },
      {
        path: 'abonnement/confirmation',
        canActivate: [authGuard, schoolOnlyGuard, rolesGuard],
        data: { roles: ['DIRECTEUR', 'ADMIN'] },
        loadComponent: () =>
          import('./features/abonnement-confirmation/abonnement-confirmation.component').then(
            (m) => m.AbonnementConfirmationComponent,
          ),
      },
      {
        // 404 de l'espace établissement (cf. legacyRedirectGuard). Sans cette
        // route, `/{slug}/logiciel/typo` rebouclait à l'infini.
        path: 'introuvable',
        loadComponent: () =>
          import('./features/introuvable/introuvable.component').then(
            (m) => m.IntrouvableComponent,
          ),
      },
    ],
  },

  // ── Filet de compatibilité — anciennes URLs à plat ──────────────────────
  // Réécrit toute URL non résolue par les blocs ci-dessus vers son
  // équivalent canonique préfixé (cf. `legacyRedirectGuard`). Doit rester
  // en tout dernier : Angular résout les routes dans l'ordre déclaré.
  {
    path: '**',
    canActivate: [legacyRedirectGuard],
    loadComponent: () =>
      import('./shared/global-loading/global-loading.component').then(
        (m) => m.GlobalLoadingComponent,
      ),
  },
];
