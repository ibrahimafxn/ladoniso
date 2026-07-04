---
id: ADR-010
titre: Monorepo Nx pour back / front / mobile / contrats partagés
date: 2026-05-29
statut: Accepted
décideurs: [Lead Dev, Lead Front]
consultés: [OPS Lead]
informés: [Équipe]
---

# ADR-010 — Monorepo Nx

## Contexte

Donisô comporte plusieurs codebases TypeScript fortement liés :
- Backend NestJS (`apps/api`)
- Frontend Angular (`apps/web`)
- Mobile Capacitor (`apps/mobile`)
- Service ML Python (`apps/ml-service`, mais pas TS)
- Bibliothèques partagées :
  - DTOs / contrats API (Angular ↔ NestJS)
  - Design System composants
  - Validation rules (`@doniso/validation`)
  - Utilitaires communs
  - Types métier partagés

Sans gestion explicite, on aurait soit :
- Duplication de code (3 fois les mêmes DTOs)
- Couplage via npm publish (lent + complexe pour usage interne)

## Options envisagées

### Option 1 : Monorepo Nx
- ✅ Outil mature spécialisé monorepos TS
- ✅ Caching incrémental (rebuild seulement ce qui change)
- ✅ Graph de dépendances visualisable (`nx graph`)
- ✅ Génération de scaffolds (NestJS, Angular)
- ✅ Excellent support TypeScript
- ✅ Affected commands (`nx affected:test`)
- ❌ Courbe d'apprentissage
- ❌ Conventions Nx à suivre

### Option 2 : Monorepo Turborepo
- ✅ Plus léger que Nx
- ✅ Caching (local et remote)
- ❌ Moins de générateurs spécifiques NestJS/Angular
- ❌ Moins mature pour notre cas

### Option 3 : Multi-repo (1 repo par service)
- ✅ Simple
- ❌ Duplication DTOs/contrats
- ❌ Coordination releases compliquée
- ❌ npm publish private packages (overhead)

### Option 4 : Workspaces npm/yarn vanilla
- ✅ Standard
- ❌ Pas de caching incrémental
- ❌ Pas d'affected commands
- ❌ Pas de graph

## Décision

> **Option 1 retenue** : **Nx Workspace** pour le monorepo TypeScript (backend NestJS + frontend Angular + mobile Capacitor + libs partagées).

> Le **service ML Python** reste dans un repository séparé (Nx est TS-centric) — communication par contrat OpenAPI.

## Justification

- Nx est l'outil le **plus mature** pour combiner NestJS + Angular dans un même workspace.
- Le **caching incrémental** est critique pour CI rapide (gain estimé 30-50% sur les CI complets).
- Les **affected commands** permettent de ne tester que ce qui change — clé pour la vélocité équipe.
- Le **graph** aide à raisonner sur les dépendances internes et à détecter les couplages indésirables.
- Les **generators** (Nx CLI) accélèrent la création de modules NestJS et composants Angular.

## Structure cible

```
doniso/
├── apps/
│   ├── api/                  # NestJS backend
│   ├── api-sige/             # NestJS module SIGE (optionnel séparé)
│   ├── web/                  # Angular SSR + PWA
│   ├── mobile/               # Capacitor wrapper (R1.5+)
│   └── workers/              # Jobs Bull NestJS
├── libs/
│   ├── contracts/            # DTOs partagés (OpenAPI types)
│   ├── domain/               # Types métier (Eleve, Classe, ...)
│   ├── ui/                   # Composants Angular DS (boutons, cards…)
│   ├── design-tokens/        # Tokens CSS variables
│   ├── validation/           # Règles de validation partagées
│   ├── utils/                # Utils communs (dates, formatting)
│   ├── auth-types/           # Types Role, Permission, JWT payload
│   └── testing/              # Helpers tests (factories, fixtures)
├── tools/
│   ├── generators/           # Custom Nx generators
│   └── scripts/              # Build scripts
├── nx.json
├── package.json
├── tsconfig.base.json
└── pnpm-workspace.yaml
```

## Conventions

### 5.1 Imports
```typescript
// ✅ Importer depuis libs partagées
import { Eleve } from '@doniso/domain';
import { CreatePresenceDto } from '@doniso/contracts';
import { Button } from '@doniso/ui';

// ❌ Pas de path relatif entre apps
```

### 5.2 Boundaries
- `apps/api` peut dépendre de : `libs/contracts`, `libs/domain`, `libs/validation`, `libs/utils`, `libs/auth-types`
- `apps/web` peut dépendre de : `libs/contracts`, `libs/domain`, `libs/ui`, `libs/design-tokens`, `libs/validation`, `libs/utils`
- `libs/contracts` ne dépend de rien (feuilles du graph)
- ESLint `@nx/enforce-module-boundaries` applique ces règles

### 5.3 Versionning
- Le monorepo est versionné **comme un tout** (semver global)
- Les apps peuvent être déployées indépendamment mais à partir d'un même tag
- Changelog tenu au niveau racine + par lib si breaking

## Conséquences

### Positives
- Partage de types et contrats sans duplication
- CI plus rapide (caching incrémental + affected)
- Refactoring transversal facile
- Visualisation du graph de dépendances
- Onboarding développeur plus simple (1 repo)

### Négatives / Trade-offs acceptés
- Repo plus volumineux (git clone plus long)
- Discipline boundaries à maintenir
- Tooling Nx à apprendre
- Lockfile unique (pnpm) — toutes les apps partagent les versions

## Plan de migration

### Phase 1 — Avant R0.9 (2026-Q2)
- Création workspace Nx initial
- Migration de l'API NestJS dans `apps/api`
- Migration du front Angular dans `apps/web`
- Extraction des DTOs partagés dans `libs/contracts`

### Phase 2 — R1.5 (Q1 2027)
- Ajout `apps/mobile` (Capacitor)
- Ajout `libs/ui` (Design System extrait du web)
- Ajout `libs/design-tokens`

### Phase 3 — R2.0+ (Q3 2027)
- Optimisation du Nx cache (cache distant à évaluer)
- Tooling génération CLI custom

## Plan de mitigation

- **Documentation** : README dans chaque app/lib avec usage
- **Formation** : 1 session Nx à l'équipe (½ journée)
- **CI** : `nx affected` au lieu de `nx run-many` pour rapidité
- **Boundaries** : `@nx/enforce-module-boundaries` lint en CI
- **Caching** : activer Nx local cache, évaluer Nx Cloud (cf. cache distant)

## Métriques de succès

- Temps CI < 30 min (cible : 50% gain vs sans cache)
- 0 duplication majeure entre apps (audit semestriel)
- Refactoring transversal en < 1 sprint pour breaking changes
- Onboarding développeur < 1 jour pour comprendre la structure

## Liens

- [ADR-002 Stack NestJS + Angular](ADR-002-nestjs-angular-stack.md)
- [ARCHITECTURE](../ARCHITECTURE.md)
- [TEST_AUTOMATION](../../08-qualite-tests/TEST_AUTOMATION.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-29 | Création + Accepted | Lead Dev + Lead Front |
