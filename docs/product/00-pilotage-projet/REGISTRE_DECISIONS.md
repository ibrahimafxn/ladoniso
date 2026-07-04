---
id: DEC-001
titre: Registre des décisions projet
version: 1.0
date: 2026-05-27
statut: VIVANT
---

# 🧾 Registre des décisions

> Trace de toute décision structurante (organisation, périmètre, technique, budget, ressources). Mis à jour à chaque décision prise en COPIL ou COPROJ.

## Légende

- **Type** : ORG (organisation) / FCT (fonctionnel) / TEC (technique) / BDG (budget) / RH / LEG (légal/réglementaire)
- **Statut** : Validée / En cours / Reportée / Annulée

## Décisions

| # | Date | Type | Décision | Justification | Décideur | Impact | Statut |
|---|------|------|----------|---------------|----------|--------|--------|
| D-001 | 2026-03-21 | TEC | Choix MongoDB comme base de données principale | Schéma flexible, scalabilité horizontale, écosystème NestJS/Mongoose, multi-tenant via `ecoleId` | CdP + LD | Architecture entière | ✅ Validée |
| D-002 | 2026-03-21 | TEC | NestJS + Angular (vs Next.js full-stack) | Séparation MOA/MOE, équipe spécialisée, RBAC backend robuste, Angular pour le mobile-first PWA | CdP + LD | Architecture entière | ✅ Validée |
| D-003 | 2026-03-21 | TEC | Auth JWT native (vs Keycloak) | Réduction de la complexité d'exploitation, contrôle total sur MFA et rotation, refresh blocklist Redis | LD | Module Auth | ✅ Validée |
| D-004 | 2026-05-16 | TEC | Renommage Bamako → Côte d'Ivoire dans tout le code | Recentrage produit sur la CI, conformité branding MENET-FP | CdP | Documentation + branding | ✅ Validée |
| D-005 | 2026-05-17 | TEC | TenantGuard étendu aux params (`req.params.ecoleId`) | Audit cross-tenant a révélé un risque sur logs.controller | RSSI + LD | Sécurité multi-tenant | ✅ Validée |
| D-006 | 2026-05-20 | FCT | Référentiel pédagogique : niveaux CI complets (TPS→Tle) | Permettre le déploiement sur l'ensemble du cursus (préscolaire à secondaire) | PO | Schéma NiveauSection | ✅ Validée |
| D-007 | 2026-05-20 | FCT | Capacité max d'une classe portée à 80 | Réalité des écoles publiques CI (classes surchargées) | PO | Validation backend | ✅ Validée |
| D-008 | 2026-05-25 | FCT | École pilote = La Coccinelle Montessori (id 6a11f2…) | École privée stable, direction motivée, accès au feedback terrain rapide | CdP | Déploiement pilote | ✅ Validée |
| D-009 | 2026-05-27 | ORG | Adoption d'une structure documentaire PMP/Scrum/cycle en V sous `docs/product/` | Aligner la documentation sur les standards MIAGE et faciliter l'onboarding | CdP | Documentation entière | ✅ Validée |

## Décisions en attente

| # | Date soumission | Sujet | Échéance | Owner |
|---|-----------------|-------|----------|-------|
| _Aucune décision en attente actuellement._ | | | | |
