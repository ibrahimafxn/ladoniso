---
id: ADR-INDEX
titre: Index des Architecture Decision Records
version: 1.0
date: 2026-05-27
---

# 🧠 Architecture Decision Records (ADR)

> Trace de toute décision d'architecture structurante. Format inspiré de Michael Nygard.

## Liste

| ID | Titre | Date | Statut |
|----|-------|------|--------|
| [ADR-001](ADR-001-mongodb-multitenant.md) | MongoDB + isolation multi-tenant par `ecoleId` | 2026-03-21 | ✅ Accepted |
| [ADR-002](ADR-002-nestjs-angular-stack.md) | Stack NestJS + Angular plutôt que Next.js fullstack | 2026-04-05 | ✅ Accepted |
| [ADR-003](ADR-003-auth-jwt-native.md) | Authentification JWT native plutôt que Keycloak | 2026-04-12 | ✅ Accepted |
| [ADR-004](ADR-004-stockage-minio-r2.md) | Stockage objet MinIO souverain CI | 2026-04-19 | ✅ Accepted |
| [ADR-005](ADR-005-mobile-wrapper-capacitor.md) | Mobile wrapper Capacitor (R1.5+) | 2026-04-26 | ✅ Accepted |
| [ADR-006](ADR-006-strategie-offline-first.md) | Offline-first via IndexedDB + Service Worker custom | 2026-05-03 | ✅ Accepted |
| [ADR-007](ADR-007-service-ml-separe.md) | Service ML séparé (Python/FastAPI) | 2026-05-10 | ✅ Accepted |
| [ADR-008](ADR-008-versionning-api-sige.md) | Versionning API SIGE par URL path | 2026-05-17 | ✅ Accepted |
| [ADR-009](ADR-009-vault-kms.md) | HashiCorp Vault self-hosted CI (secrets) | 2026-05-29 | ✅ Accepted |
| [ADR-010](ADR-010-monorepo-nx.md) | Monorepo Nx (back + front + libs partagées) | 2026-05-29 | ✅ Accepted |
| [ADR-011](ADR-011-i18n.md) | i18n ngx-translate + audio langues vernaculaires CI | 2026-05-29 | ✅ Accepted |
| [ADR-012](ADR-012-observabilite-grafana-stack.md) | Observabilité Grafana stack self-hosted CI | 2026-05-29 | ✅ Accepted |
| [ADR-013](ADR-013-calendrier-scolaire-conges.md) | Calendrier scolaire (congés/vacances) — collection dédiée projetée vers l'agenda | 2026-07-26 | ✅ Accepted |
| [ADR-018](ADR-018-dossier-scolarite.md) | Dossier de scolarité — acte administratif séparé des fiches vivantes, chiffrement au champ, échéancier stocké | 2026-08-15 | ✅ Accepted |
| [ADR-019](ADR-019-acces-famille-suivi-dossier.md) | Accès de la famille au suivi — pas de compte au dépôt, compte à l'admission | 2026-08-17 | ✅ Accepted |
| [ADR-020](ADR-020-cross-platform-tenant-theme.md) | Rendu cross-platform et thème cloisonné par tenant | 2026-08-21 | ✅ Accepted |
| [ADR-021](ADR-021-periodes-acquis-et-file-hors-ligne.md) | Périodes des acquis sans collision et intégrité des saisies hors ligne | 2026-12-04 | ✅ Accepted |
| [ADR-022](ADR-022-concurrence-et-rejeu-hors-ligne.md) | Concurrence des transferts et reçus de synchronisation | 2026-12-04 | ✅ Accepted |
| [ADR-023](ADR-023-preparation-vercel-render.md) | Préparation Vercel/Render et dépendances critiques | 2026-12-04 | ✅ Accepted |
| [ADR-024](ADR-024-frontieres-session-et-fichiers-tenant.md) | Frontières de session, fichiers et cache par établissement | 2026-12-09 | ✅ Accepted |

## ADRs futurs (à instruire au fil)

- [ ] ADR-014 — Stratégie de cache (Redis vs CDN local)
- [ ] ADR-015 — Choix prestataire SMS (volumes industriels R2.0+)
- [ ] ADR-016 — Politique sauvegarde long-terme (archivage 10 ans bulletins)
- [ ] ADR-017 — Politique chiffrement homomorphe (R3.0+, statistiques préservant la vie privée)

## Convention

- Format : `ADR-NNN-titre-court-kebab.md`
- Numérotation incrémentale.
- Template : [_TEMPLATE.md](_TEMPLATE.md).
- Une ADR n'est jamais supprimée, seulement **superseded**.

- [ADR-025 — Supervision SaaS](ADR-025-supervision-saas.md) — Accepted
- [ADR-026 — Connexion supervision configurable](ADR-026-connexion-supervision-configurable.md) — Accepted
- [ADR-027 — Modification des écoles en supervision](ADR-027-modification-ecoles-supervision.md) — Accepted
- [ADR-028 — Fichier secret Render et configuration locale](ADR-028-fichier-secret-render-et-local.md) — Superseded

- [ADR-029 — Source unique des secrets](ADR-029-source-unique-env.md) — Accepted

- [ADR-030 — MFA personnelle et politique par école](ADR-030-mfa-personnelle-et-politique-ecole.md) — Accepted
- [ADR-031 — Modification explicite du lien école](ADR-031-modification-explicite-slug-ecole.md) — Accepted

- [ADR-032 — Campagnes ciblées et réinscription famille](ADR-032-campagnes-et-reinscription-famille.md) — Accepted
- [ADR-033 — Disponibilité indépendante du SMTP](ADR-033-disponibilite-smtp-independante.md) — Accepted

- [ADR-034 — Comptes par école et plateforme](ADR-034-comptes-par-ecole.md) — Accepted

- [ADR-035 — Styles privés attribués aux établissements](ADR-035-styles-prives-etablissements.md) — Accepted

- [ADR-036 — Démarrage avec identité restaurée et chargements indépendants](ADR-036-demarrage-theme-et-chargement-progressif.md) — Accepted
