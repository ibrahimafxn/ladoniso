# AGENTS — Projet Doniso

## Objectif
Convertir et maintenir le backlog projet sous une forme exploitable par les agents.

## Consignes produit permanentes
- Toute évolution frontend doit être conçue en mobile first : partir du smartphone, puis adapter tablette et desktop.
- Cette règle est prioritaire pour les comptes parents, enseignants, élèves et étudiants.
- Les écrans de ces espaces doivent privilégier navigation simple, actions accessibles au pouce, sections pliables/dépliables, listes groupées, pagination ou filtres, et formulaires courts.
- Une page ne doit pas être considérée terminée si elle n'a été pensée que pour desktop.

## Documentation produit & automatisation

### Référentiel documentaire (PO/CdP)

Référentiel structuré dans `docs/product/` (14 sections, 160+ fichiers Markdown) — méthodologie **PMP + PRINCE2 + Scrum + cycle en V**. Sommaire : [`docs/product/README.md`](docs/product/README.md). Punch-list à jour : [`docs/product/FICHIERS_MANQUANTS.md`](docs/product/FICHIERS_MANQUANTS.md).

| Besoin | Document de référence |
|--------|----------------------|
| Pourquoi le projet ? | [VISION_PRODUIT](docs/product/01-vision-strategie/VISION_PRODUIT.md), [STRATEGIE_PRODUIT](docs/product/01-vision-strategie/STRATEGIE_PRODUIT.md), [OKR_2026](docs/product/01-vision-strategie/OKR_2026.md) |
| Quoi livrer ? | [Backlog INDEX](docs/product/04-backlog/INDEX.md), [Backlog auto](docs/product/04-backlog/INDEX.generated.md), [ROADMAP_2026](docs/product/05-roadmap/ROADMAP_2026.md) |
| Pour qui ? | [Personas](docs/product/03-personas-parcours/INDEX.md), [User Journeys](docs/product/03-personas-parcours/parcours/), [EMPATHY_MAPS](docs/product/03-personas-parcours/matrices/EMPATHY_MAPS.md) |
| Comment construire ? | [ARCHITECTURE](docs/product/06-conception/ARCHITECTURE.md), [12 ADRs](docs/product/06-conception/adr/INDEX.md), [DESIGN_SYSTEM](docs/product/07-design-ux/DESIGN_SYSTEM.md), [DoR/DoD](docs/product/04-backlog/DOR_DOD.md) |
| Comment tester ? | [STRATEGIE_TESTS](docs/product/08-qualite-tests/STRATEGIE_TESTS.md), [TEST_AUTOMATION](docs/product/08-qualite-tests/TEST_AUTOMATION.md), [BUG_TRIAGE_PROCESS](docs/product/08-qualite-tests/BUG_TRIAGE_PROCESS.md) |
| Comment déployer ? | [PLAN_DEPLOIEMENT](docs/product/11-deploiement-exploitation/PLAN_DEPLOIEMENT.md), [PRA_PCA](docs/product/11-deploiement-exploitation/PRA_PCA.md), [RUNBOOK](docs/product/11-deploiement-exploitation/RUNBOOK.md) |
| Comment se conformer ? | [ARTCI](docs/product/10-conformite/ARTCI.md), [RGPD](docs/product/10-conformite/RGPD.md), [AIPD](docs/product/10-conformite/templates/), [POLITIQUE_SECURITE](docs/product/10-conformite/POLITIQUE_SECURITE.md) |
| Cérémonies Scrum ? | [13-ceremonies-scrum](docs/product/13-ceremonies-scrum/INDEX.md) (Planning, Daily, Refinement, Review, Retro) |

### Scripts d'automatisation documentaire

Trois scripts Node TypeScript (sans dépendances) maintiennent la doc en sync avec le code. Voir [`scripts/docs/README.md`](scripts/docs/README.md) pour le détail.

| Script | Quand le lancer | Effet |
|--------|----------------|-------|
| `scripts/docs/sync-backlog.ts` | Après toute modif de `docs/product/04-backlog/epics/` ou `user-stories/` | Régénère `04-backlog/INDEX.generated.md` + vérifie cohérence epics ↔ stories |
| `scripts/docs/openapi-to-md.ts` | Après toute modif d'un `*.controller.ts` backend | Injecte la liste des endpoints dans `06-conception/INTEGRATIONS.md` (entre marqueurs `<!-- BEGIN/END: AUTO-GENERATED-ENDPOINTS -->`) |
| `scripts/docs/check-docs-coherence.ts` | À chaque PR (auto via CI) ou avant push | Vérifie liens MD internes + références ADR + frontmatter YAML + drift modèle données (`--since=REF`) |

Exécution (Node ≥ 22, TypeScript natif via `--experimental-strip-types`) :

```bash
node --experimental-strip-types scripts/docs/sync-backlog.ts          # régénère
node --experimental-strip-types scripts/docs/sync-backlog.ts --check  # CI mode
node --experimental-strip-types scripts/docs/openapi-to-md.ts
node --experimental-strip-types scripts/docs/check-docs-coherence.ts
```

### Workflow CI

[`.github/workflows/docs-check.yml`](.github/workflows/docs-check.yml) — déclenché sur chaque push/PR vers `main` ou `dev`. Un job `documentation` vérifie la cohérence, l'index généré du backlog et l'annexe des endpoints.

### Repères de code et validations CI

- Backend modulaire NestJS, assemblé dans [`backend/src/app.module.ts`](backend/src/app.module.ts), avec MongoDB/Mongoose. L'authentification JWT native est configurée dans [`backend/src/auth/auth.module.ts`](backend/src/auth/auth.module.ts) ; les files Bull/Redis ne sont activées que si `REDIS_ENABLED` et `SMS_ENABLED` valent tous deux `true`.
- L'isolation d'école a deux contrôles complémentaires : [`frontend/src/app/core/guards/school-context.guard.ts`](frontend/src/app/core/guards/school-context.guard.ts) vérifie le slug de l'URL `/:schoolSlug/logiciel`, et [`backend/src/auth/guards/tenant.guard.ts`](backend/src/auth/guards/tenant.guard.ts) valide les `ecoleId` des paramètres, query et body par rapport au JWT. Conserver les deux ; seul `SUPER_ADMIN` contourne le contrôle backend.
- En mode offline, le service worker Angular ([`frontend/ngsw-config.json`](frontend/ngsw-config.json)) met en cache le shell et les assets ; l'interceptor [`offline.interceptor.ts`](frontend/src/app/core/interceptors/offline.interceptor.ts) limite le cache de lecture aux sections et la mise en file des mutations à présences, pointage, acquis et appréciations. Ne pas supposer que toutes les lectures API ou mutations sont disponibles hors-ligne.
- CI sur Node 22 : [.github/workflows/ci.yml](.github/workflows/ci.yml). Depuis `backend/`, contrôles usuels : `npm run lint`, `npx tsc --noEmit`, `npm run test:cov -- --runInBand`, `npm run test:e2e:isolation` et `npm run test:e2e -- --runInBand`. Attention, le script backend `lint` applique `eslint --fix`.
- Depuis `frontend/`, contrôles usuels : `npm run lint`, `npm run build -- --configuration production` et `npm run test:cov`. Le lint frontend ne couvre que les fichiers explicitement listés dans `frontend/package.json` ; le build de production vérifie aussi les templates Angular.

### Conventions à respecter

**Frontmatter user story** (`04-backlog/user-stories/US-*.md`) :
```yaml
---
id: US-PR-01
titre: Appel via QR code
epic: EPIC-PR
priorité: Haute       # Critique | Haute | Moyenne | Basse
points: 8
statut: En cours      # Fait | En cours | À faire | À démarrer | À découper | Bloqué
persona: PERSONA-02
---
```

**Frontmatter épic** (`04-backlog/epics/EPIC-*.md`) : ajouter `points_total` et `stories_count` (warning si décalage avec stories trouvées).

**Frontmatter ADR** (`06-conception/adr/ADR-*.md`) : `id` obligatoire + `statut: Accepted/Proposed/Deprecated/Superseded`.

**Référence d'ADR dans un autre doc** : la forme `ADR-NNN` est vérifiée → le fichier `adr/ADR-NNN-*.md` doit exister, sauf dans une section H2/H3 nommée "ADRs à rédiger" / "ADRs futurs" / "ADRs à instruire".

**Liens markdown internes** : toujours en chemin relatif depuis le fichier courant. Vérifiés CI bloquant.

### Règle pour les agents

Tout agent (Claude Code, Codex, autre) modifiant le code ou la doc DOIT :
1. **Avant commit** : lancer `node --experimental-strip-types scripts/docs/check-docs-coherence.ts` localement.
2. Si modification de `04-backlog/` : lancer `sync-backlog.ts` et committer `INDEX.generated.md`.
3. Si modification d'un `*.controller.ts` : lancer `openapi-to-md.ts` et committer `INTEGRATIONS.md`.
4. Si ajout d'une décision d'architecture : créer un fichier `ADR-NNN-*.md` + mettre à jour [`adr/INDEX.md`](docs/product/06-conception/adr/INDEX.md).
5. Si suppression d'une story / épic : retirer aussi les références depuis les autres documents (le check liens cassés bloquera la PR sinon).

## Priorités
- 🔴 Haute — Bloquant ou critique
- 🟠 Moyenne — Important, à planifier
- 🟢 Basse — Nice-to-have
- 🟣 Innovation — Différenciant, à cadrer avec sécurité et conformité

## À faire (To Do)

Backlog de référence : `BACKLOG.md`.

### Backlog Donisô — Version 2 (Stratégique & Ministérielle)

Objectif général : faire de Donisô une plateforme nationale alignée avec les priorités du MENET-FP : digitalisation des écoles, suivi pédagogique, lutte contre l'absentéisme, remontée statistique, conformité ARTCI, interopérabilité SIGE.

| ID    | Titre                                  | Priorité | Description |
|-------|----------------------------------------|----------|-------------|
| V2-11 | Tableau de bord national multi-vue     | 🔴 Haute | Vues Ministre / DGPE / DPS / DISI / DREN, statistiques temps réel, alertes absences, incidents, effectifs et infrastructures. |
| V2-12 | Interopérabilité SIGE                  | 🔴 Haute | API compatible, exports JSON/CSV normalisés, synchronisation établissements / classes / élèves, remontée automatique. |
| V2-15 | Journal d'audit exportable DISI        | 🔴 Haute | Connexions, actions sensibles, modifications de données, export structuré pour audit ministériel. |
| V2-22 | Carnet numérique de l'élève            | 🔴 Haute | Compétences par cycle, observations, évaluations, export PDF, continuité du dossier. |
| V2-43 | Mode Ministère                         | 🔴 Haute | Vue consolidée nationale, indicateurs MENET-FP, alertes automatiques, export complet. |
| V2-51 | Conformité ARTCI complète              | 🔴 Haute | Consentement image, politique de confidentialité, gestion des droits, suppression effective. |
| V2-52 | Sécurité renforcée bout-à-bout         | 🔴 Haute | Chiffrement sensible, hash mots de passe, audit logs, hébergement en Côte d'Ivoire. |

### Plan de sprints V2 — 8 semaines

| Sprint | Périmètre | Livrables |
|--------|-----------|-----------|
| V2-S1 | Architecture & Sécurité | API v2, auth sécurisée, journal d'audit, hébergement CI, base SIGE. |
| V2-S2 | Présences numériques | QR code, appel manuel, alertes parents, export statistiques. |
| V2-S3 | Journal de vie enrichi | Photos/vidéos, validation direction, historique, UX enseignant. |
| V2-S4 | Carnet numérique | Compétences, observations, export PDF, vue parent. |
| V2-S5 | Tableau de bord national | Vue école, vue DREN, vue Ministère, indicateurs clés. |
| V2-S6 | Cartographie | Géolocalisation écoles, indicateurs infrastructures, alertes, vue DREN. |
| V2-S7 | IA & Analyses | Absences anormales, analyse prédictive, alertes automatiques. |
| V2-S8 | Documentation & Stabilisation | Documentation API, guides utilisateurs, tests, optimisations. |

## En cours (In Progress)
Aucun sprint V2 actif.

## Terminé (Done)
| ID    | Titre                                                                 | Date       |
|-------|-----------------------------------------------------------------------|------------|
| —     | Création branche dev                                                  | 2026-03-20 |
| —     | Création skills.md et BACKLOG.md                                      | 2026-03-20 |
| S1-01 | Auth JWT/MFA + RBAC (backend)                                         | 2026-03-21 |
| S1-02 | Module élèves CRUD (backend)                                          | 2026-03-21 |
| S1-03 | Upload photos MinIO (backend)                                         | 2026-03-21 |
| S1-04 | Frontend Angular : auth + élèves                                      | 2026-03-21 |
| S1-05 | CI/CD GitHub Actions                                                  | 2026-03-21 |
| S1-06 | Tests unitaires backend ≥ 85%                                         | 2026-03-21 |
| S1-07 | Tests unitaires frontend ≥ 85%                                        | 2026-03-21 |
| S1-08 | Tests E2E backend (37 tests, stmts 98%)                               | 2026-03-21 |
| S2-01 | Module Santé/PAI — chiffrement AES-256                                | 2026-03-21 |
| S2-02 | Module Famille & Responsables légaux                                  | 2026-03-21 |
| S2-03 | CryptoService AES-256-GCM                                             | 2026-03-21 |
| S2-04 | Module Consentements image (retrait immédiat)                         | 2026-03-21 |
| S2-05 | Module Logs d'accès (TTL 12 mois, audit trail)                        | 2026-03-21 |
| S2-06 | Tests unitaires Sprint 2 (102 tests, 99.3% stmts)                     | 2026-03-21 |
| S2-07 | Tests E2E Sprint 2 (73 tests, 97.0% stmts)                            | 2026-03-21 |
| S3-01 | Saisie présences/absences (bulk + stats)                              | 2026-03-21 |
| S3-02 | Gestion cantine (statut CANTINE dans présences)                       | 2026-03-21 |
| S3-03 | Portfolio enfant (upload images/docs, MinIO)                          | 2026-03-21 |
| S3-04 | Suivi des acquis (compétences maternelle, synthèse)                   | 2026-03-21 |
| S3-05 | Export PDF dossier élève (Art.15 RGPD, PDFKit)                        | 2026-03-21 |
| S3-06 | Tests unitaires Sprint 3 (133 tests, 97.98% stmts)                    | 2026-03-21 |
| S3-07 | Tests E2E Sprint 3 (97 tests, 98.41% lines)                           | 2026-03-21 |
| S4-01 | Module Messages (messagerie école-famille, AES-256)                   | 2026-03-21 |
| S4-02 | Module Notifications (in-app, TTL 90j, polling)                       | 2026-03-21 |
| S4-03 | Module RGPD (Art.15/17/20/21/30, anonymisation)                       | 2026-03-21 |
| S4-04 | Purges automatiques (cron @nestjs/schedule)                           | 2026-03-21 |
| S4-05 | Tests unitaires Sprint 4 (168 tests, 97.72% stmts)                    | 2026-03-21 |
| S4-06 | Tests E2E Sprint 4 (117 tests, 285 au total)                          | 2026-03-21 |
| S5-01 | Module Sections PS/MS/GS (CRUD, capacité, année scol)                 | 2026-03-21 |
| S5-02 | Module Agenda (événements école-famille, RBAC créateur)               | 2026-03-21 |
| S5-03 | Module Dashboard (compteurs, présences, acquis, vue d'ensemble)       | 2026-03-21 |
| S5-04 | Module Inscriptions (affectation, transfert, clôture année)           | 2026-03-21 |
| S5-05 | Tests unitaires Sprint 5 (210 tests, 97.2% stmts)                     | 2026-03-21 |
| S5-06 | Tests E2E Sprint 5 (138 tests, 348 au total)                          | 2026-03-21 |
| S6-01 | Helmet (CSP, HSTS, sécurité HTTP headers)                             | 2026-03-21 |
| S6-02 | CORS strict (allowlist ALLOWED_ORIGINS, preflight 24h)                | 2026-03-21 |
| S6-03 | Swagger/OpenAPI (18 tags, non-production uniquement)                  | 2026-03-21 |
| S6-04 | Health checks @nestjs/terminus (MongoDB, disk, RAM)                   | 2026-03-21 |
| S6-05 | Métriques Prometheus (http, auth, RGPD, histogramme)                  | 2026-03-21 |
| S6-06 | Correction erreurs TypeScript (main, messages, rgpd, purge)           | 2026-03-21 |
| S6-07 | docker-compose.prod.yml (Nginx TLS, Vault file, Keycloak+PG)          | 2026-03-21 |
| S6-08 | monitoring/prometheus.prod.yml                                       | 2026-03-21 |
| S6-09 | vault/config/vault.hcl (mode file, non-dev)                           | 2026-03-21 |
| S6-10 | .env.example mis à jour (NODE_ENV, ALLOWED_ORIGINS, Keycloak PG)       | 2026-03-21 |
| S6-11 | Tests E2E Sprint 6 (4 tests health+metrics, 142 total)                | 2026-03-21 |
| S7-01 | Dockerfile multi-stage NestJS (builder + production)                  | 2026-03-21 |
| S7-02 | nginx/nginx.prod.conf (TLS 1.2/1.3, rate-limit, gzip)                  | 2026-03-21 |
| S7-03 | CI/CD GitHub Actions — job build-and-push GHCR (main)                 | 2026-03-21 |
| S7-04 | CI/CD — suppression vars Keycloak, ajout tsc --noEmit                 | 2026-03-21 |
| S8-01 | Remplacement Keycloak par auth JWT native MongoDB+bcrypt              | 2026-03-21 |
| S8-02 | Frontend Angular : 10 modules (Messages, Présences, Acquis, Portfolio, Santé, Sections, Agenda, Dashboard, Inscriptions, Élèves CRUD) | 2026-03-21 |
| S8-03 | Design system global Angular (styles.scss — layout, composants, responsive) | 2026-03-21 |
| S8-04 | Correction RBAC : Role.ADMIN ajouté à tous les @Roles guards backend   | 2026-03-21 |
| S8-05 | Fix messages : extraction items[] de la réponse paginée                | 2026-03-21 |
| S8-06 | Fix sections : omission enseignantId vide (400 Bad Request)           | 2026-03-21 |
| S8-07 | UX : confirmation (confirm()) avant toute mutation (ajout, modification, suppression) | 2026-03-21 |

## Notes
- Backend unitaire Sprint 2 : 99.3% stmts, 86.6% branches, 100% funcs
- Backend E2E Sprint 2 : 97.0% stmts, 80.3% branches, 90.5% funcs
- Backend unitaire Sprint 3 : 97.98% stmts, 85.03% branches, 98.64% funcs
- Backend E2E Sprint 3 : 97 tests (97 passés) — 230 tests au total
- Backend unitaire Sprint 4 : 97.72% stmts, 83.51% branches, 95.19% funcs
- Backend E2E Sprint 4 : 117 tests (117 passés) — 285 tests au total
- Backend unitaire Sprint 5 : 97.2% stmts, 82.68% branches, 96.15% funcs
- Backend E2E Sprint 5 : 138 tests (138 passés) — 348 tests au total
- Backend E2E Sprint 6 : 142 tests (142 passés) — 0 erreur TypeScript prod
- Sprint 8 : MVP fonctionnel — auth native JWT, 10 modules Angular, design system, RBAC corrigé, confirmations UX
