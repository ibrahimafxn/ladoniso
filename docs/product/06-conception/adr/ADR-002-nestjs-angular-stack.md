---
id: ADR-002
titre: Stack NestJS (backend) + Angular (frontend) plutôt que Next.js fullstack
date: 2026-04-05
statut: Accepted
décideurs: [Ibrahima Coulibaly (CdP), Lead Dev]
consultés: [Lead Front, RSSI]
informés: [Équipe]
---

# ADR-002 — Stack NestJS + Angular

## Contexte

Donisô doit servir un public hétérogène (parents mobile-first 3G, enseignants, direction, ministère) avec :
- Une API publique structurée (interopérabilité SIGE imposée par DPS — OpenAPI 3.0 obligatoire).
- Une application multi-plateforme (web responsive + PWA + futur wrapper natif).
- Des contraintes fortes de modularité (RBAC 11 rôles, multi-tenant strict).
- Une équipe back fortement TypeScript / Node.js.

Trois options ont été évaluées.

## Options envisagées

### Option 1 : NestJS (back) + Angular (front) — séparés
- ✅ Séparation API ↔ UI claire (API réutilisable pour mobile natif, SIGE, partenaires).
- ✅ NestJS : architecture modulaire, decorators, DI, parfait pour RBAC + TenantGuard transverse.
- ✅ Angular : framework structuré, mature, DI, RxJS — adapté à équipe TS expérimentée.
- ✅ Tooling enterprise (CLI, schematics, tests intégrés).
- ❌ Deux codebases à maintenir.
- ❌ Pas de SSR natif (à ajouter via Angular Universal pour SEO).

### Option 2 : Next.js fullstack (App Router + Server Actions)
- ✅ Codebase unique TypeScript.
- ✅ SSR / RSC natif → SEO + perf.
- ✅ Écosystème Vercel mature.
- ❌ API publique SIGE plus délicate à exposer (route handlers vs vraies routes REST structurées).
- ❌ Pas de pattern Guard transverse aussi propre que NestJS pour RBAC + TenantGuard sur 100% routes.
- ❌ Couplage UI/API freine futur wrapper mobile natif et clients tiers SIGE.
- ❌ Équipe Angular existante à reformer React.

### Option 3 : Spring Boot (back) + React (front)
- ✅ Très répandu en grandes administrations.
- ❌ Stack JVM coûteuse en RAM (limitation hébergement souverain CI).
- ❌ Équipe TypeScript, pas Java.
- ❌ Vélocité initiale moindre vs Node.js.

## Décision

> **Option 1 retenue** : NestJS (backend) + Angular (frontend), deux codebases distinctes, API REST/OpenAPI partagée.

## Justification

- L'**API SIGE** doit être un produit en soi (versionnée, documentée OpenAPI 3.0 — cf. ADR-008). NestJS est le bon outil pour exposer ce contrat.
- Le pattern Guard NestJS (TenantGuard, RbacGuard) est central à la sécurité multi-tenant (cf. [ADR-001](ADR-001-mongodb-multitenant.md)).
- Angular reste le meilleur choix pour une équipe expérimentée TS qui doit livrer une UI riche et accessible (WCAG AA, cf. [ACCESSIBILITE_WCAG](../../07-design-ux/ACCESSIBILITE_WCAG.md)).
- La **séparation** facilite l'évolution vers un wrapper mobile natif (Capacitor — cf. ADR-005) et l'ouverture à des intégrateurs tiers (SIGE, ministère).
- SSR Angular Universal sera ajouté pour les pages publiques (vitrine, portail data) — pas critique pour l'app authentifiée.

## Conséquences

### Positives
- API consommable par n'importe quel client (Angular, Capacitor, SIGE, partenaires tiers).
- Sécurité transverse propre (Guards NestJS).
- Vélocité équipe maximisée (compétences existantes).
- Pas de framework lock-in (REST = standard).

### Négatives / Trade-offs acceptés
- Deux codebases à versionner et déployer (CI/CD plus complexe — accepté).
- SSR à ajouter explicitement pour SEO (Angular Universal).
- Pas de "RSC magique" — gestion explicite des appels API.

## Plan de mitigation

- Monorepo (Nx ou Turborepo — à arbitrer) pour mutualiser tooling et types partagés.
- Types DTO partagés via package `@doniso/contracts` (génération OpenAPI ↔ TS).
- Pipeline CI unique avec jobs parallèles back / front.
- Documentation OpenAPI versionnée comme contrat froid entre back et front.

## Métriques de succès

- Vélocité équipe maintenue (vs baseline pré-décision).
- Couverture tests back ≥ 80%, front ≥ 70%.
- Temps build CI complet < 30 min.
- 0 endpoint API sans Guard appliqué (audit annuel).

## Liens

- [ADR-001 — MongoDB multi-tenant](ADR-001-mongodb-multitenant.md)
- [ADR-008 — Versionning API SIGE](ADR-008-versionning-api-sige.md)
- [ARCHITECTURE](../ARCHITECTURE.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-04-05 | Création + Accepted | CdP + Lead Dev |
