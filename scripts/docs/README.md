# scripts/docs — Automatisation documentaire Donisô

> 3 scripts qui rendent **dynamique** la documentation produit dans `docs/product/`.
> Conçus pour tourner localement (avant commit) et en CI ([.github/workflows/docs-check.yml](../../.github/workflows/docs-check.yml)).

## Pourquoi ?

La documentation produit est en Markdown statique. Sans automatisation, elle dérive vite. Ces scripts ferment 3 boucles de drift :

| Drift | Script | Cible |
|-------|--------|-------|
| Backlog désynchronisé entre fichiers et INDEX | `sync-backlog.ts` | `04-backlog/INDEX.generated.md` |
| Endpoints API non documentés dans INTEGRATIONS | `openapi-to-md.ts` | `06-conception/INTEGRATIONS.md` (annexe) |
| Liens cassés, ADRs fantômes, drift modèle données | `check-docs-coherence.ts` | CI bloquante |

## Prérequis

- **Node.js ≥ 22** (utilise `--experimental-strip-types` pour exécuter du TypeScript sans build).
- Aucune dépendance externe.

## Usage local

Depuis la racine du repo :

```bash
# 1. Régénérer l'index du backlog depuis les frontmatters
node --experimental-strip-types scripts/docs/sync-backlog.ts

# 2. Régénérer l'annexe endpoints (depuis le code NestJS)
node --experimental-strip-types scripts/docs/openapi-to-md.ts

# Variante : depuis un swagger live
# node --experimental-strip-types scripts/docs/openapi-to-md.ts \
#   --from-swagger=http://localhost:3000/api/docs-json

# 3. Vérifier la cohérence (liens, ADRs, frontmatter)
node --experimental-strip-types scripts/docs/check-docs-coherence.ts

# Mode CI strict (échec si fichiers non régénérés)
node --experimental-strip-types scripts/docs/sync-backlog.ts --check
node --experimental-strip-types scripts/docs/openapi-to-md.ts --check
node --experimental-strip-types scripts/docs/check-docs-coherence.ts

# Drift modèle de données (compare avec une révision git)
node --experimental-strip-types scripts/docs/check-docs-coherence.ts --since=HEAD~1
```

## Hook pre-commit (recommandé)

Ajouter dans `.git/hooks/pre-commit` (ou via `husky` si installé) :

```bash
#!/usr/bin/env bash
set -e

# Si des fichiers du backlog ont changé, régénérer l'INDEX et l'ajouter au commit
if git diff --cached --name-only | grep -q "^docs/product/04-backlog/"; then
  node --experimental-strip-types scripts/docs/sync-backlog.ts
  git add docs/product/04-backlog/INDEX.generated.md
fi

# Si des controllers ont changé, régénérer la section endpoints
if git diff --cached --name-only | grep -q "backend/src/.*\.controller\.ts$"; then
  node --experimental-strip-types scripts/docs/openapi-to-md.ts
  git add docs/product/06-conception/INTEGRATIONS.md
fi

# Vérifier la cohérence (bloque le commit si erreur)
node --experimental-strip-types scripts/docs/check-docs-coherence.ts
```

## CI GitHub Actions

Voir [.github/workflows/docs-check.yml](../../.github/workflows/docs-check.yml). Le workflow se déclenche sur tout push/PR touchant `docs/product/`, les controllers backend, ou les scripts eux-mêmes.

Jobs :
1. **check-coherence** — liens markdown internes + ADRs cohérents + frontmatter valide + drift modèle (PR uniquement)
2. **check-backlog-index** — `INDEX.generated.md` à jour
3. **check-endpoints-annex** — section endpoints d'`INTEGRATIONS.md` à jour
4. **audit-stats** — résumé compté (MD / ADR / Stories / Personas / UJ) dans le job summary GitHub

## Détails par script

### `sync-backlog.ts`
- **Source** : frontmatters YAML de `04-backlog/epics/EPIC-*.md` et `04-backlog/user-stories/US-*.md`
- **Cible** : `04-backlog/INDEX.generated.md` (régénéré à chaque run)
- **Vérifications** :
  - Toute story doit référencer un épic existant
  - `stories_count` et `points_total` déclarés vs réels
  - Stories > 13 points (warning INVEST violation)
- **Exit codes** : 0 OK, 1 si erreurs (mode `--check`)

### `openapi-to-md.ts`
- **Source** :
  - Statique : scan `backend/src/**/*.controller.ts` (décorateurs `@Controller`, `@Get/Post/...`, `@Roles`, `@UseGuards`, `@ApiOperation`)
  - Dynamique (option) : `--from-swagger=URL` fetch d'un swagger JSON
- **Cible** : section entre `<!-- BEGIN: AUTO-GENERATED-ENDPOINTS -->` et `<!-- END: ... -->` dans `06-conception/INTEGRATIONS.md`
- **Si marqueurs absents** : ajoute une annexe en fin de fichier
- **Exit codes** : 0 OK, 1 si désynchro (mode `--check`)

### `check-docs-coherence.ts`
- 4 vérifications :
  1. Liens markdown internes (`[text](path.md)`) → fichier doit exister
  2. Références `ADR-NNN` → fichier `adr/ADR-NNN-*.md` doit exister (sections "ADRs à rédiger/futurs" ignorées)
  3. Frontmatter YAML obligatoire dans `04-backlog/`, `06-conception/adr/`, `03-personas-parcours/personas/` (champ `id` requis)
  4. Drift modèle données : si `*.schema.ts` ou `*.entity.ts` modifié et `MODELE_DONNEES.md` non touché (mode `--since=REF` uniquement)
- **Exit codes** :
  - `0` : tout OK
  - `1` : erreurs bloquantes (liens cassés, ADR fantôme, frontmatter cassé)
  - `2` : warnings seulement (drift modèle données — non bloquant en CI)

## Conventions à respecter dans les docs

Pour que les scripts trouvent leurs marques :

### Frontmatter user story
```yaml
---
id: US-PR-01
titre: Appel via QR code
epic: EPIC-PR
priorité: Haute       # Critique | Haute | Moyenne | Basse
points: 8
statut: En cours      # Fait | En cours | À faire | À démarrer | À découper | Bloqué
persona: PERSONA-02   # optionnel
---
```

### Frontmatter épic
```yaml
---
id: EPIC-PR
titre: Présences numériques
priorité: Critique
statut: En cours
points_total: 26      # somme attendue (warning si décale)
stories_count: 3      # nombre attendu (warning si décale)
owner: PO Doniso      # optionnel
date_cible: 2026-12-31  # optionnel
---
```

### Frontmatter ADR
```yaml
---
id: ADR-001
titre: ...
date: YYYY-MM-DD
statut: Accepted | Proposed | Deprecated | Superseded by ADR-NNN
décideurs: [...]
---
```

## Évolutions possibles (Vague 5 hypothétique)

- Sync inverse Jira ↔ markdown (si Jira utilisé un jour)
- Génération mermaid class diagram depuis schémas Mongoose
- Génération automatique du dashboard KPI depuis Grafana JSON exports
- Validation links externes (HTTP HEAD) — optionnel, lent en CI
- Génération automatique du sitemap docs/product

## Liens

- [Documentation produit](../../docs/product/README.md)
- [FICHIERS_MANQUANTS](../../docs/product/FICHIERS_MANQUANTS.md)
- [Workflow CI](../../.github/workflows/docs-check.yml)
