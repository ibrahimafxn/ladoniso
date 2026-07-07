# Conception — Console d'administration plateforme (super-admin)

> **Épic backlog** : [`EPIC-ADM`](../04-backlog/epics/EPIC-ADM-console-administration-plateforme.md) · **Statut** : En cours · **Cible** : 2026-10-31
> Ce document est la **conception** (architecture + roadmap) de la console super-admin. Le suivi d'avancement fait foi dans le [backlog dynamique](../04-backlog/INDEX.generated.md).

## 1. Intention

Donner au **concepteur / super-admin Doniso** un cockpit unique pour **piloter toute la plateforme** : écoles, utilisateurs, activité, support — avec une interface **premium** et une traçabilité complète, sans recours aux scripts ni à la base.

Le super-admin est l'échelon **éditeur** (non rattaché à une école), distinct des rôles institutionnels (MENA/DRENA/IEPP) et des rôles école (direction, enseignant, parent).

## 2. Existant (à capitaliser, pas à refaire)

### Backend — module `admin` (`api/v1/admin`)
| Endpoint | Fonction |
|----------|----------|
| `GET /admin/dashboard` | Compteurs plateforme (écoles par statut, users, élèves, écoles récentes, trials expirants) |
| `GET /admin/ecoles?statut=` | Liste des écoles enrichie (nbÉlèves, nbUtilisateurs) |
| `GET /admin/ecoles/:id/kpis` | KPI d'une école (effectifs, performance, solvabilité) |
| `GET /admin/audit` | Journal d'audit (`AdminAuditService` + schéma dédié) |

- Création/activation/suspension d'école : `SchoolsService` (`POST /schools`, `PATCH /schools/:id/activer|suspendre`).
- `AdminAuditService` + `admin-audit.schema` : socle de journalisation déjà présent.

### Frontend — console `/supervision`
- Routes `SUPER_ADMIN` : `/super-admin/login` → `/supervision`, `/supervision/ecoles/:id`, `/nouvelle-ecole`, `/referentiel-territorial`.
- `SupervisionComponent` (onglets multi-écoles / inspection / DRENA), `SchoolDetailComponent`, `NouvelleEcoleComponent`.
- `AdminApiService` : `getDashboard`, `getEcoles`, `getSchoolKpis`, `activateSchool`, `suspendSchool`, `createSchool`.
- `RoleUiService` : audience `platform` (libellé « Administration plateforme Doniso »).

### Ce qui manque (périmètre EPIC-ADM)
1. **Gestion globale des utilisateurs** : lister/rechercher/créer/administrer les comptes cross-tenant (aujourd'hui : comptage seul).
2. **Dashboard premium & actionnable** : tendances, alertes, santé consolidée (aujourd'hui : compteurs bruts).
3. **Analytique multi-écoles** : comparateur, classements, export.
4. **Support** : journal filtrable + impersonation encadrée.
5. **Sécurité renforcée** : MFA obligatoire, garde-fous d'invariants, RBAC route par route.
6. **Design system console** : layout premium dédié, tokens, responsive.

## 3. Architecture cible

### 3.1 Backend
- Étendre le module `admin` (ne pas créer de silo) :
  - `admin/users` : `GET /admin/utilisateurs` (recherche/pagination), `POST`, `PATCH /:id`, `POST /:id/reset-mdp`, `POST /:id/renvoyer-activation`.
  - `admin/analytique` : agrégation multi-écoles + export.
  - `admin/impersonation` : jeton court, scope réduit, révocable.
  - Enrichir `getDashboard` (tendances + alertes).
- **Réutiliser** le provisioning utilisateur existant (`AuthService`) et la politique MDP (`SECURITE_HASHING_MDP.md`).
- **Journalisation** : toute mutation passe par `AdminAuditService` (auteur = super-admin, cible, école, action, résultat).

### 3.2 Frontend
- `SupervisionLayoutComponent` : rail de navigation + en-tête plateforme, enveloppant les pages console.
- Pages : `Supervision` (dashboard), `UsersAdmin` (`/supervision/utilisateurs`), `Analytique` (`/supervision/analytique`), `Audit` (`/supervision/audit`), `SchoolDetail`, `NouvelleEcole`.
- Réutiliser tokens + primitives `shared/ui` ; audience `platform` du `RoleUiService`.

### 3.3 Données (pas de nouveau modèle lourd)
- `schools`, `users`, `eleves`, `evaluations`, `frais` : lecture agrégée.
- `admin-audit` : écriture systématique des actions.
- Projections **sans secrets** (jamais de hash MDP / tokens en réponse).

## 4. Sécurité & conformité (transverse)

- **RBAC** : `SUPER_ADMIN` sur 100 % des routes `/api/v1/admin/**` et routes console.
- **MFA obligatoire** via le portail dédié `/super-admin/login`.
- **Garde-fous** : pas de suppression/rétrogradation du dernier super-admin ; confirmations fortes ; rate-limiting.
- **Impersonation** : ≤ 15 min, bannière visible, écritures restreintes, début/fin journalisés.
- **ARTCI/RGPD** : traçabilité, souveraineté des données, agrégats non nominatifs (cf. `cartographie-confidentialite-dren`).

## 5. Roadmap d'implémentation (phasée)

| Phase | Contenu | Stories | Increment livrable |
|-------|---------|---------|--------------------|
| **P0 — Fondations** | Layout console premium + dashboard enrichi (alertes/tendances) + MFA/RBAC durcis | US-ADM-08, US-ADM-01, US-ADM-07 | Cockpit premium sécurisé sur données existantes |
| **P1 — Utilisateurs** | Annuaire global + cycle de vie utilisateur cross-tenant | US-ADM-02, US-ADM-03 | « Créer/gérer tout utilisateur » |
| **P2 — Écoles** | Assistant création consolidé + transitions de statut (dont archivage) | US-ADM-04 | Cycle de vie établissement complet |
| **P3 — Analytique & support** | Comparateur multi-écoles + journal filtrable + impersonation | US-ADM-05, US-ADM-06 | Pilotage + support avancés |

**Ordre recommandé** : P0 → P1 → P2 → P3. P0 pose l'ossature premium et la sécurité ; P1 délivre la promesse « super-admin qui peut tout faire » côté comptes ; P2 côté écoles ; P3 l'analytique et le support.

### Definition of Done (par phase)
- Tests unitaires + e2e cross-tenant verts ; `ng build` OK (templates).
- 100 % des mutations journalisées.
- Accès refusé hors `SUPER_ADMIN` (+ MFA) prouvé par test.
- Aucune donnée nominative élève ni secret exposés.

## 6. Références

- Backlog : [`EPIC-ADM`](../04-backlog/epics/EPIC-ADM-console-administration-plateforme.md), stories `US-ADM-01..08`.
- Existant lié : [`US-PAR-02`](../04-backlog/user-stories/US-PAR-02-super-admin-supervision-creation-ecole.md).
- Sécurité : `docs/SECURITE_HASHING_MDP.md`, `docs/RBAC_V2_MATRICE.md`, EPIC-SEC.
- Architecture générale : [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`MODELE_DONNEES.md`](./MODELE_DONNEES.md).
