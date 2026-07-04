# Plan de remédiation CI — Doniso (tâche #11)

> Établi le 2026-06-02 après assessment terrain (lint + couverture + lecture `ci.yml`).
> Objectif : restaurer des gates CI **réels et bloquants** sans casser la CI du PO.

## 1. État des lieux (mesuré, pas estimé)

### Lint
- **4462 problèmes** (`4449 errors`, 13 warnings) sur `backend/src/**/*.ts`.
- **4237 auto-fixables** (`--fix`) — quasi exclusivement `prettier/prettier` (formatage).
- Reste **~212 erreurs non auto-fixables** = vraies règles (typed-linting, `no-unused`, etc.).
- Le repo **n'est pas prettier-clean** : un `--fix` reformate des **centaines de fichiers**.

### Couverture (unit, hors e2e — `npm run test:cov`)
| Métrique   | Réel    | Seuil Jest actuel | Cible long terme |
|------------|---------|-------------------|------------------|
| Statements | 44,2 %  | 40                | 85               |
| Branches   | 35,9 %  | 30                | 85               |
| Functions  | 37,7 %  | 30                | 85               |
| Lines      | 45,1 %  | 40                | 85               |

595/595 tests unit verts · 50 suites.

### CI (`.github/workflows/ci.yml`)
- `Lint` : `continue-on-error: true` (non bloquant).
- `E2E` : `continue-on-error: true` — `app.e2e-spec` exige MinIO + Vault non provisionnés.
- **`coverage-gate` est un leurre** : il `echo` « ≥85% » mais **n'impose rien**. Le seul
  gate réel = `coverageThreshold` Jest (40/30) qui fait échouer le job `backend`/`frontend`.
- Gates réels effectifs aujourd'hui : `tsc --noEmit` + `test:cov` (seuils 40/30) ×2.

## 2. Dépendance de séquencement BLOQUANTE

Le working tree du PO contient **5 fichiers non commités non testés** (`backfill-school-*.ts`,
`browser-geolocation.ts`, `carte-scolaire.component.spec.ts`) + ~30 fichiers modifiés.

- **Ratcheter le seuil de couverture maintenant = piège** : dès que le PO commite ses
  scripts non testés, le dénominateur grossit, la couverture **baisse**, et un seuil
  relevé ferait **virer la CI au rouge sur son prochain push**.
- **`prettier --fix` maintenant = collision frontale** avec ses 30+ fichiers modifiés.

➡️ **Toute action gate doit attendre que le working tree du PO soit commité/propre.**

## 3. Plan séquencé (après commit du WIP PO)

### Étape A — Format-the-world (PR dédiée, 0 logique)
1. `working tree propre` (PO a commité).
2. `cd backend && npm run lint` (a déjà `--fix`) → commit « chore(lint): prettier format-the-world ».
3. Idem frontend.
4. Corriger à la main les ~212 erreurs résiduelles (typed-linting).
5. Retirer `continue-on-error` du step Lint dans `ci.yml`.

### Étape B — Couverture : ratchet réaliste (PR dédiée)
1. Re-mesurer la couverture **sur l'arbre alors courant** (PO commité).
2. Relever `coverageThreshold` au **niveau réel arrondi vers le bas** (ex. 44/35/37/45),
   pas 85 d'un coup. Ratchet = on verrouille l'acquis, on ne régresse plus.
3. Documenter la trajectoire 45→85 incrémentale (chaque PR métier ajoute ses tests).
4. Remplacer l'`echo` mensonger du job `coverage-gate` par une vraie vérification (ou le
   supprimer, le gate étant porté par Jest).

### Étape C — E2E réel en CI (PR dédiée)
1. Ajouter au job `backend` des `services:` GitHub Actions : `minio/minio` + `hashicorp/vault`.
2. Healthchecks + wait-for-ready avant `test:e2e`.
3. Vérifier `app.e2e-spec` vert, **puis** retirer `continue-on-error` du step E2E.
4. ⚠️ Non vérifiable en local — itérer sur une branche jetable pour ne pas spammer le PO
   de notifications d'échec (cf. sensibilité exprimée).

## 4. Ce qui est DÉJÀ sain (ne pas toucher)
- `tsc --noEmit` bloquant.
- `cross-tenant-matrix.e2e-spec` : 19/19, autonome (mongodb-memory-server), **ne dépend pas**
  de MinIO/Vault — c'est l'oracle de non-régression sécurité, déjà en CI via `test:e2e:cov`.
- Suites unit : 595/595.
