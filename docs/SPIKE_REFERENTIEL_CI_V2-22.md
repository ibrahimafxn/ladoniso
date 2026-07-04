# Spike — Référentiel CI TPS→Tle pour V2-22 (Carnet numérique)

Date : 2026-05-31.
Objet : déterminer si V2-22 est bloqué par un référentiel de compétences officiel externe (MENET-FP).
Conclusion : **NON bloquant**. Les briques existent déjà dans le code. Détail ci-dessous.

## Ce qui existe déjà dans le code

| Brique | Fichier | Couverture | Nature |
|--------|---------|-----------|--------|
| **Catalogue programmes officiels** | `referentiel-ci/programmes-ci.const.ts` (`CATALOGUE_PROGRAMMES_CI`) | **TPS → Tle complet** (préscolaire par domaines APC, primaire CP1-CM2, collège 6e-3e, lycée 2nde + 1ère/Tle par série A1/A2/C/D/E/TI/TG/Pro) | Matières + coefficients alignés DPFC / BAC-DECO. Source : MENA-CI. Customisable par école (`EcoleProgramme`). |
| **Référentiel de compétences** | `referentiel/competence-ref.schema.ts` (`CompetenceRef`) | **Préscolaire uniquement** (TPS/PS/MS/GS) | Par école, domaine + libellé + photos. Personnalisable. |
| **Suivi des acquis élève** | `acquis/acquis.schema.ts` (`Acquis`, enum `NiveauMaitrise`) | Préscolaire | Maîtrise d'une compétence par période (acquis/en cours/à renforcer). Unique (eleveId, competence, periode). |
| **Évaluations / notes** | `evaluations/` (`Evaluation`, bulletins PDF) | **Primaire → Tle** | Notes chiffrées par matière, moyennes, classement, bulletin trimestriel PDF officiel (style DECO). Alias `api/v2/carnet-numerique` déjà posé. |

## Analyse de l'écart

Le système éducatif CI fonctionne **différemment selon le cycle** :

- **Préscolaire** : approche par compétences (APC), pas de notes. → couvert par `CompetenceRef` + `Acquis`.
- **Primaire → Lycée** : système **noté** (moyennes, rang, examens CEPE/BEPC/BAC). → couvert par `Evaluation` + bulletins.

Il n'existe **pas** de référentiel national de compétences granulaire par matière pour le primaire/secondaire au sens d'un standard par-skill : à ces niveaux, l'évaluation officielle est chiffrée. Donc attendre un « référentiel de compétences MENET-FP TPS→Tle » unique serait une **fausse dépendance** — ce référentiel unifié n'existe pas car le modèle pédagogique change de nature entre cycles.

## Conséquence pour V2-22

Le **carnet numérique unifié** se construit sur les briques existantes, sans dépendance externe bloquante :

1. **Préscolaire** : compétences (`CompetenceRef`) + niveau de maîtrise (`Acquis`).
2. **Primaire → Tle** : bulletins notés (`Evaluation`) + moyennes + rang.
3. **Transverse (à créer en V2-22)** :
   - Modèle **observations enseignant** (qualitatif, par période/cycle).
   - **Vue longitudinale** agrégée TPS→Tle (continuité inter-cycles du dossier élève).
   - **Export PDF officiel** unifié (réutilise le générateur bulletin DECO existant).

## Décision

- **V2-22 n'est PAS bloqué.** On peut cadrer et démarrer immédiatement.
- Pas besoin d'attendre un livrable externe MENET-FP : le catalogue programmes est déjà en-code et sourcé MENA-CI/DPFC ; le préscolaire a son référentiel de compétences ; le primaire/secondaire a son système noté.
- Le seul arbitrage produit à trancher au cadrage : **comment représenter la « continuité compétences » entre un cycle par-compétences (préscolaire) et un cycle noté (primaire+)** dans une vue carnet unique. Réponse pressentie : carnet à 2 registres (compétences pour préscolaire, notes/moyennes pour primaire+), reliés par l'historique longitudinal de l'élève.

## Prochaine étape

Lever le blocage dans la stratégie V2 (la dépendance « référentiel CI externe » est résolue) et passer au **cadrage V2-22** (`PLAN_EXECUTION_V2-22.md`) : US, modèle observations, vue longitudinale, contrat API, format PDF, vue parent mobile-first.

## Liens

- `backend/src/referentiel-ci/programmes-ci.const.ts` — catalogue TPS→Tle
- `backend/src/referentiel/competence-ref.schema.ts` — compétences préscolaire
- `backend/src/acquis/acquis.schema.ts` — suivi acquis
- `backend/src/evaluations/` — notes + bulletins (alias `api/v2/carnet-numerique`)
