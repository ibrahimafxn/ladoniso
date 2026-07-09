# Roadmap — Module Supervision Super-Admin (console premium)

Contexte : DONISÔ doit permettre au SUPER_ADMIN (concepteur SaaS) de piloter
tous les établissements connectés — abonnement, gestion, support — depuis un
module premium unique, protégé par un mot de passe d'accès, avec accès total
et sans friction aux écoles (pas de nouveau mot de passe à ressaisir pour
agir « en tant qu'admin » d'un établissement).

## État des lieux (avant ce chantier)

Déjà en place (module `supervision` + `admin` backend) :

- `GET /api/v1/admin/dashboard` — vue d'ensemble plateforme (écoles par
  statut, tendance 8 semaines, alertes trial/suspension/admin inactif).
- `GET /api/v1/admin/ecoles` + `GET /api/v1/admin/ecoles/:id/kpis` — liste
  et KPI détaillés (effectifs, pédagogie, recouvrement) par établissement.
- `GET /api/v1/admin/audit` — journal d'audit append-only (hash chaîné).
- Console frontend (`/supervision`) : onglets Multi-écoles / Inspection /
  DRENA, filtres, recherche, agrégation par zone, activation/suspension
  d'école, upload branding (logo, visuel login).
- Fiche établissement (`/supervision/ecoles/:id`) : édition fiche,
  géolocalisation, KPI par année scolaire, journal d'accès paginé.
- Porte d'accès par mot de passe sur `SupervisionLayoutComponent`
  (`sessionStorage`, mot de passe en dur côté client — barrière d'affichage
  uniquement, la vraie sécurité reste JWT + `Role.SUPER_ADMIN`).
- `TenantGuard` : le `SUPER_ADMIN` traverse déjà toutes les écoles
  librement (aucune restriction `ecoleId`).

Lacune identifiée : la plupart des contrôleurs métier (`eleves`,
`presences`, `dashboard`, `messages`, `frais`, `cantine`…) restreignent
`@Roles(...)` à `DIRECTEUR`/`ADMIN` sans `SUPER_ADMIN`. Résultat : même si
le `TenantGuard` laisse passer un `SUPER_ADMIN`, le `RolesGuard` bloque
l'accès aux écrans quotidiens d'une école. Ajouter `SUPER_ADMIN` à ~35
contrôleurs serait invasif et risqué (régression RBAC). On choisit une
approche plus sûre : l'**incarnation** (« se connecter en tant qu'admin »).

## Phase 1 — Accès total sans friction (ce chantier)

1. **Incarnation d'établissement** (`POST /api/v1/auth/impersonate/:ecoleId`,
   `SUPER_ADMIN` uniquement) : émet un token JWT court (2h) scellé sur le
   compte `DIRECTEUR`/`ADMIN` réel de l'école ciblée, marqué
   `impersonated: true`. Aucune ressaisie de mot de passe. Chaque usage est
   journalisé (`SCHOOL.IMPERSONATE`) dans `admin_audit`. Réutilise 100% des
   écrans/API existants (aucune modification des ~35 contrôleurs métier).
   Le frontend bascule la session, affiche une bannière persistante
   « Vous pilotez *<école>* — Revenir à la console » et restaure la session
   super-admin d'origine en un clic.
2. **Mot de passe console vérifié côté serveur**
   (`POST /api/v1/admin/console/verify-password`) : remplace la comparaison
   codée en dur côté client (visible dans le bundle JS) par une vérification
   serveur, throttlée comme `/auth/login`. Le mot de passe reste une
   barrière d'affichage secondaire (la sécurité réelle = JWT +
   `Role.SUPER_ADMIN`), mais n'est plus lisible dans le code source livré au
   navigateur. Configurable via `SUPERVISION_CONSOLE_PASSWORD`.

## Phase 2 — Pilotage abonnements & facturation (ce chantier)

3. **Vue consolidée abonnements** (`GET /api/v1/admin/subscriptions`) :
   statut d'abonnement par école (plan, statut, échéance), MRR estimé,
   répartition standard/premium, écoles sans abonnement, échéances sous 7
   jours.
4. **Octroi manuel** (`POST /api/v1/admin/subscriptions/ecoles/:id/accorder`)
   : active/prolonge un abonnement hors flux CinetPay (partenariats,
   pilotes gratuits, régularisations). Réactive l'école si suspendue.
5. **Annulation manuelle**
   (`POST /api/v1/admin/subscriptions/ecoles/:id/annuler`).
6. Nouvel onglet **Abonnements** dans la console supervision : cartes de
   synthèse + tableau actionnable par école.

Toutes les actions 3-5 sont journalisées (`SUBSCRIPTION.GRANT_MANUAL`,
`SUBSCRIPTION.CANCEL_MANUAL`).

## Phase 3 — Backlog (hors ce chantier)

- Écran dédié de consultation du journal d'audit filtré par action
  `SCHOOL.IMPERSONATE` / `SUBSCRIPTION.*` (actuellement consultable via
  `GET /api/v1/admin/audit?action=...`, pas encore d'UI filtrée dédiée).
- Export CSV/Excel de la vue supervision (écoles, abonnements, KPI).
- Feature flags par plan (fonctionnalités premium visibles/masquées selon
  abonnement école — cantine, IA, etc.).
- Alertes proactives (email/push) sur trial expirant, impayés, incarnation
  hors plage horaire habituelle.
- Contrôle fin des sessions actives / révocation ciblée par école.
- Réactivation de `mfaGuard` sur la console supervision une fois le
  parcours MFA super-admin validé de bout en bout (actuellement désactivé,
  cf. commentaire dans `app.routes.ts`).
- Tableau de bord financier (MRR historique, churn, LTV) au-delà du MRR
  instantané livré en Phase 2.
