# Matrice RBAC V2 — Donisô

Date de référence : 2026-05-31.
Sprint : V2-S1 (V2-S1-02).
Source de vérité : `backend/src/access-rules/v2-routes-access.spec.ts` (figée par la suite jest).

Cette matrice liste, pour chaque contrôleur exposant des routes `api/v2/*`, l'attribution des rôles à chaque endpoint. Toute évolution doit passer par une mise à jour du spec puis de ce document.

## Légende des rôles

### Rôles école (multi-tenant)

| Code | Description |
|------|-------------|
| `PARENT` | Parent d'élève — accès strictement limité à ses enfants. |
| `ENSEIGNANT` | Enseignant — accès aux élèves de ses sections. |
| `ATSEM` | Agent territorial spécialisé écoles maternelles. |
| `DIRECTEUR` | Directeur d'établissement. |
| `ADMIN` | Administrateur d'une école (= compte établissement). |

### Rôles plateforme

| Code | Description |
|------|-------------|
| `SUPER_ADMIN` | Concepteur SaaS Donisô — accès console multi-écoles, gestion abonnements. |

### Rôles État — autorités de tutelle (lecture seule)

| Code | Description |
|------|-------------|
| `SUPERVISEUR_IEPP` | Inspecteur de l'Enseignement Préscolaire et Primaire (local). |
| `SUPERVISEUR_DRENA` | Direction Régionale de l'Éducation Nationale et de l'Alphabétisation. |
| `SUPERVISEUR_MENA` | Cabinet Ministériel / Cellule de Pilotage National (national). |

### Rôles État — vocabulaire MENET-FP V2 (ajoutés en PR #23)

| Code | Description |
|------|-------------|
| `MINISTRE` | Cabinet du Ministre. Vue nationale consolidée. |
| `DGPE` | Direction Générale de la Planification et des Études. |
| `DPS` | Direction des Politiques Sectorielles. |
| `DISI` | Direction de l'Informatique et des Systèmes d'Information — audit, sécurité. |
| `DREN` | Direction Régionale de l'Éducation Nationale — vue régionale. |

La décision de cohabitation `SUPERVISEUR_*` ↔ rôles V2 est documentée dans [`adr/0002-rbac-roles-etat.md`](adr/0002-rbac-roles-etat.md).

## Matrice par contrôleur

Lecture : ✅ rôle autorisé, ❌ rôle explicitement refusé (testé), — non concerné.

### V2 — Pilotage national & cartographie (V2-11 / V2-13)

#### `PilotageNationalController` — `api/v2/pilotage-national`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | DREN | DIRECTEUR | ADMIN | ENSEIGNANT | PARENT |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| (toutes les routes — `@Roles` au niveau classe) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

#### `PilotageTerritorialController` — `api/v2/pilotage-territorial`

| Endpoint | SUPER_ADMIN | SUP. DRENA | DREN | SUP. IEPP | Autres |
|----------|:-:|:-:|:-:|:-:|:-:|
| `getByDrena` | ✅ | ✅ | ✅ | ❌ | ❌ |
| `getByIepp` | ✅ | ❌ | ❌ | ✅ | ❌ |

#### `ReferentielTerritorialController` — `api/v2/referentiel-territorial`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | DREN | Autres |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `getArborescence` (lecture) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| `createDrena`, `updateDrena`, `deleteDrena`, `createIepp`, `updateIepp`, `deleteIepp` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

### V2 — Interopérabilité SIGE (V2-12)

#### `ConnecteurSigeController` — `api/v2/connecteur-sige`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | DREN | Autres |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| (toutes les routes — `@Roles` au niveau classe) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |

### V2 — Audit DISI (V2-15) + Logs école

#### `LogsController` — `api/v1/logs` + `api/v2/logs`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | DIRECTEUR | ADMIN | Autres |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `exportDisi` (`GET /export/disi`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `verifyChain` (`GET /verify-chain`, V2-S1-01) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `findAll` (`GET /:ecoleId`) | ✅ | — | — | — | — | — | ✅ | ✅ | ❌ |
| `findByUser` (`GET /:ecoleId/user/:userId`) | ✅ | — | — | — | — | — | ✅ | ✅ | ❌ |

### V2 — Présences (V2-31)

#### `PresencesController` — `api/v2/presences`

| Endpoint | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN | PARENT | Rôles État |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|
| `generateQr` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| `scanQr` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |

Guard supplémentaire : `TenantGuard` (cloisonnement école).

### V2 — Infrastructures (V2-32)

#### `FacilityController` — `api/v2/infrastructures` + `api/v2/facilities`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | SUP. DRENA | DREN | DIRECTEUR | ADMIN | Autres |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `getNationalSummary` (synthèse tutelle) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `getDrenSummary` (synthèse DREN) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `create`, `update`, `remove` (mutations école) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |

### V2 — Centre de veille (V2-11 / V2-43)

#### `AlertingController` — `api/v2/alerting`

| Endpoint | SUPER_ADMIN | SUP. MENA | MINISTRE | DGPE | DPS | DISI | Autres école |
|----------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| (toutes les routes — `@Roles` au niveau classe) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |

### V2 — Métier école

#### `AcquisController` — `api/v2/acquis`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `getSyntheseSection` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `findByEleve` (par enfant) | ✅ | ✅ | — | ✅ | ✅ |

#### `ElevesController` — `api/v2/eleves`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| Lecture (`findAll`, `findOne`, listes personnes autorisées) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `update`, `updateCantine`, `uploadPhoto`, `updateVulnerabilite` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `create`, `delete` | ❌ | ❌ | ❌ | ✅ | ✅ |
| `import/template`, `import/excel` | ❌ | ❌ | ❌ | ✅ | ✅ |

#### `EvaluationsController` — `api/v2/evaluations` + `api/v2/carnet-numerique`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `create`, `update` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `remove` | ❌ | ❌ | ❌ | ✅ | ✅ |
| `findByEleve`, `getBulletin`, `getBulletinPdf` | ✅ | ✅ | — | ✅ | ✅ |
| `classement` | ❌ | ✅ | ❌ | ✅ | ✅ |

Aliases V2 figés : la même classe sert `api/v2/evaluations` et `api/v2/carnet-numerique` (V2-22 préparé).

#### `PortfolioController` — `api/v2/portfolio` + `api/v2/journal-vie`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `findByEleve` | ✅ | ✅ | — | ✅ | ✅ |
| `addItem` (post) | ❌ | ✅ | — | ✅ | ✅ |
| `validateItem` (validation direction) | ❌ | ❌ | ❌ | ✅ | ✅ |
| `deleteItem` | ❌ | ✅ | — | ✅ | ✅ |

Aliases V2 : `api/v2/journal-vie` (V2-21).

#### `ConsentsController` — `api/v2/consentements`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `getConsentement` | ✅ | ✅ | — | ✅ | ✅ |
| `createConsentement` | ❌ | ✅ | ❌ | ✅ | ✅ |
| `revoquerConsentement` (retrait immédiat) | ❌ | ❌ | ❌ | ✅ | ✅ |

#### `RgpdController` — `api/v2/rgpd`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `exportPortabilite`, `exportPortabilitePdf` (Art. 20) | ✅ | ❌ | ❌ | ✅ | ✅ |
| `effacer` (Art. 17) | ❌ | ❌ | ❌ | ✅ | ✅ |
| `opposition` (Art. 21) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `getRegistre` (Art. 30) | ❌ | ❌ | ❌ | ❌ | ✅ |

#### `SchoolsController` — `api/v2/schools`

| Endpoint | DIRECTEUR | ADMIN | SUPER_ADMIN | Autres |
|----------|:-:|:-:|:-:|:-:|
| `getMonEcole`, `updateMonEcole`, `uploadMonEcoleLogo`, `uploadMonEcoleLoginVisual` | ✅ | ✅ | — | ❌ |

#### `SectionsController` — `api/v2/sections` + `api/v2/classes`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `findAll` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `findOne`, `getEleves` | ❌ | ✅ | ✅ | ✅ | ✅ |
| `create`, `update` | ❌ | ❌ | ❌ | ✅ | ✅ |
| `remove` | ❌ | ❌ | ❌ | ❌ | ✅ |

#### `DashboardController` — `api/v2/dashboard`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| `getCompteurs`, `getSyntheseAcquis`, `getVueEnsemble` | ❌ | ❌ | ❌ | ✅ | ✅ |
| `getPresencesJour` | ❌ | ✅ | ✅ | ✅ | ✅ |

#### `MessagesController` — `api/v2/messages`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| Toutes les routes (inbox, send, mark-read, etc.) | ✅ | ✅ | ✅ | ✅ | ✅ |

#### `NotificationsController` — `api/v2/notifications`

| Endpoint | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------|:-:|:-:|:-:|:-:|:-:|
| Toutes les routes (liste, settings, marquage) | ✅ | ✅ | ✅ | ✅ | ✅ |

#### `StatmenController` — `api/v2/statmen` + `api/v2/rapports`

| Endpoint | DIRECTEUR | ADMIN | Autres |
|----------|:-:|:-:|:-:|
| Toutes les routes — `@Roles(DIRECTEUR, ADMIN)` au niveau classe | ✅ | ✅ | ❌ |

Aliases V2 : `api/v2/rapports` (V2-33 préparé).

## Garde générique de couverture

La suite `access-rules/v2-routes-access.spec.ts` génère automatiquement, pour chaque contrôleur de la liste `V2_CONTROLLERS`, un test par endpoint qui exige la présence d'une annotation `@Roles` (méthode ou classe) **et** des guards `JwtAuthGuard` + `RolesGuard`. Toute nouvelle route v2 sans RBAC fait échouer la build.

Au 2026-05-31 : 183 tests passants couvrent les 20 contrôleurs `api/v2/*`.

## Évolutions à venir

- **V2-S1-03** : politique de versioning API v2 + sentinelles v1, garantissant que la matrice ci-dessus reste cohérente entre versions.
- **V2-S1-04** : audit hashing mot de passe (croisé avec RBAC pour validation périodique des comptes).
- Migration progressive des utilisateurs `SUPERVISEUR_*` vers les rôles V2 (calendrier dans l'ADR 0002).
