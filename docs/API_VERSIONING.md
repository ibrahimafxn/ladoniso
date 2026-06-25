# Politique de versioning API Donisô

Date de référence : 2026-05-31.
Sprint : V2-S1 (V2-S1-03).
Source de vérité : `backend/src/access-rules/v1-sentinel.spec.ts` (figée par jest).

## Principe général

L'API Donisô expose deux versions parallèles :

- **`api/v1/*`** : version historique, support garanti tant que cette politique le prévoit.
- **`api/v2/*`** : version active, où sont livrées les nouvelles fonctionnalités (V2-11 à V2-85).

Les deux versions cohabitent. Aucune route v1 ne disparaît silencieusement : toute suppression doit être planifiée, documentée et tracée par le test sentinelle.

## Règle de double exposition

Tant qu'un contrôleur expose un endpoint à valeur métier dans `api/v1/*`, il doit également exposer un alias dans `api/v2/*`. Concrètement, le décorateur Nest doit lister les deux paths :

```ts
@Controller(['api/v1/<ressource>', 'api/v2/<ressource>'])
```

Cette règle est testée automatiquement par `v1-sentinel.spec.ts` pour les 20 contrôleurs legacy connus. Toute disparition d'un path v1 fait échouer la build.

## Routes V2-only autorisées

Certaines fonctionnalités sont livrées exclusivement en v2 et **n'ont pas** d'équivalent v1 :

| Route v2-only | Origine | Justification |
|---------------|---------|---------------|
| `api/v2/carnet-numerique` | alias `EvaluationsController` (V2-22) | Nouveau parcours métier non rétro-porté |
| `api/v2/classes` | alias `SectionsController` (V2-22 préparé) | Vocabulaire MENET-FP V2 |
| `api/v2/etablissements` | alias `SchoolsController` (V2-22 préparé) | Vocabulaire MENET-FP V2 |
| `api/v2/journal-vie` | alias `PortfolioController` (V2-21) | Renommage métier ciblé |
| `api/v2/rapports` | alias `StatmenController` (V2-33) | Vocabulaire MENET-FP V2 |
| `api/v2/infrastructures` | alias `FacilityController` (V2-32) | Vocabulaire MENET-FP V2 |
| `GET /api/v2/logs/verify-chain` | endpoint dans `LogsController` (V2-S1-01) | Endpoint nouveau, sécurité audit DISI |

Une route v2-only n'est ajoutée que si :

1. Elle est un alias d'un contrôleur déjà aligné (vocabulaire métier),
2. ou un endpoint entièrement nouveau introduit par V2 (sans équivalent v1 fonctionnel).

## Cycle de dépréciation d'un endpoint v1

Lorsqu'un endpoint v1 doit être déprécié au profit de sa version v2 (signature divergente, breaking change), la procédure est :

| Étape | Durée | Action |
|-------|-------|--------|
| 1. Annonce | ≥ 2 sprints | Ajouter en-tête HTTP `Deprecation: <date-sunset>` et `Link: <api/v2/...>; rel="successor-version"` sur la route v1. Documenter dans le CHANGELOG. |
| 2. Cohabitation | ≥ 2 sprints | Les deux endpoints (v1 + v2) répondent simultanément. La sentinelle protège toujours le path v1. |
| 3. Sunset | 1 sprint | La route v1 retourne `410 Gone` avec un body explicite pointant vers v2. Le test sentinelle est mis à jour pour autoriser explicitement cette transition. |
| 4. Suppression | — | Le path v1 est retiré du contrôleur. Le test sentinelle est mis à jour. La route v2 reste seule. |

Cette procédure est **obligatoire** : aucune route ne peut sauter une étape ni écourter la fenêtre de cohabitation.

## Cas particuliers actuels

Au 2026-05-31, aucun endpoint v1 n'est en cours de dépréciation. La cohabitation est totale.

## Ajout d'un nouveau contrôleur

Quand un nouveau contrôleur est créé :

- **Fonctionnalité métier nouvelle (V2+)** : exposer uniquement `api/v2/*`. Ajouter à la liste des "routes V2-only autorisées" ci-dessus.
- **Refactor / découpe d'un contrôleur existant** : conserver le double alias `api/v1/* + api/v2/*` et l'ajouter à `V1_LEGACY_CONTROLLERS` dans `v1-sentinel.spec.ts`.

## Indicateurs

- 0 disparition silencieuse d'une route v1 (vérifié à chaque PR par `v1-sentinel.spec.ts`).
- 0 endpoint v1 sans alias v2 équivalent (vérifié par la garde de double exposition).
- 100 % des dépréciations passent par un en-tête HTTP `Deprecation` puis un `410 Gone` avant suppression.

## Liens

- Spec sentinelle : `backend/src/access-rules/v1-sentinel.spec.ts`
- Matrice RBAC V2 : `docs/RBAC_V2_MATRICE.md`
- ADR cohabitation rôles État : `docs/adr/0002-rbac-roles-etat.md`
- Plan d'exécution V2-S1 : `docs/PLAN_EXECUTION_V2_S1.md`
