---
id: ADR-001
titre: MongoDB comme base de données principale avec isolation multi-tenant par ecoleId
date: 2026-03-21
statut: Accepted
décideurs: [Ibrahima Coulibaly (CdP), Lead Dev]
consultés: [RSSI]
informés: [Équipe]
---

# ADR-001 — MongoDB + multi-tenant par `ecoleId`

## Contexte

Doniso doit servir des dizaines de milliers d'écoles (16 000+ à terme) avec une isolation stricte des données entre établissements (R-007 cross-tenant). Trois options ont été évaluées pour le stockage et le modèle multi-tenant.

## Options envisagées

### Option 1 : PostgreSQL + schéma par tenant
- ✅ Isolation forte au niveau schéma.
- ✅ ACID natif, contraintes relationnelles.
- ❌ Gestion lourde : 16 000 schémas → migrations complexes, perf catalog dégradée.
- ❌ Backup/restore par tenant complexe.

### Option 2 : PostgreSQL + colonne tenant_id (shared schema)
- ✅ Simple, performant.
- ❌ Risque cross-tenant si oubli de filtre WHERE.
- ❌ Modèle évolutif (champs école par école) compliqué.

### Option 3 : MongoDB + champ `ecoleId` (shared collection)
- ✅ Schéma flexible (adaptations par école).
- ✅ Scalabilité horizontale native (sharding par `ecoleId`).
- ✅ Bon écosystème NestJS + Mongoose.
- ✅ Indexation efficace `{ecoleId: 1, ...}`.
- ❌ Pas de transactions cross-document avant MongoDB 4.0 (résolu).
- ❌ Risque cross-tenant à mitiger via TenantGuard systématique.

## Décision

> **Option 3 retenue** : MongoDB avec champ `ecoleId` (ObjectId, indexé) sur toutes les collections multi-tenant + `TenantGuard` NestJS appliqué systématiquement aux routes.

## Justification

- Schéma flexible aligné avec la diversité des écoles CI (préscolaire / primaire / secondaire / mixte).
- Écosystème NestJS + Mongoose mature.
- Sharding futur possible par `ecoleId` pour passer à l'échelle nationale.
- Le risque cross-tenant est mitigé par :
  - `TenantGuard` (req.user.ecoleId vs paramètres / body / params)
  - Matrice de tests E2E cross-tenant (SEC-07)
  - Revue de code obligatoire sur toute nouvelle route

## Conséquences

### Positives
- Itération rapide sur le schéma.
- Performance MongoDB sur les requêtes par `ecoleId`.
- Backup par `ecoleId` facile (mongodump --query).

### Négatives / Trade-offs acceptés
- Pas de contraintes relationnelles natives → discipline applicative requise.
- Risque cross-tenant intrinsèque → tests + guards obligatoires.
- Migrations data plus délicates (pas de DDL).

### Plan de mitigation
- `TenantGuard` sur 100% des routes touchant des données school-scope (objectif validé par SEC-07).
- Matrice E2E cross-tenant exécutée à chaque PR sur main.
- Revue annuelle de toutes les routes.

## Métriques de succès

- 0 incident cross-tenant en production.
- Matrice cross-tenant : 100% pass.
- Performance requêtes par `ecoleId` : p95 < 100ms.

## Liens

- Sprint Sécurité SEC-01 à SEC-07 (livré 2026-05-16/17).
- Test E2E : `backend/test/cross-tenant-matrix.e2e-spec.ts`
