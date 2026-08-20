---
id: SNPE-ETAT-ROADMAP
titre: SNPE — État réel et roadmap
version: 1.0
date: 2026-07-11
statut: REVIEW
---

# SNPE — État réel de Donisô face à la vision nationale

> **Objet.** La note conceptuelle ARTCI (doc 07, réf. AM26-00919) décrit une
> évolution en 9 phases vers un **Système National de Pilotage de
> l'Éducation (SNPE)**. Ce document confronte cette vision au code réel du
> dépôt, phase par phase, pour que tout interlocuteur (MENA, ARTCI,
> investisseur) puisse vérifier ce qui est **déjà implémenté**, ce qui est
> **partiel**, et ce qui reste **à construire**. Il est maintenu à jour à
> chaque sprint touchant un module de pilotage (voir
> [ARCHITECTURE](../06-conception/ARCHITECTURE.md)).

---

## 1. Synthèse

| Phase (note conceptuelle §7.1)                        | État            | Modules backend                                                                                                                           |
| ----------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Gouvernance nationale (tableau de bord Ministre)   | ✅ Implémenté   | `pilotage-national` (synthese, couverture, demographie, resultats, financier, carte, cartographie/ecoles, inclusion, bilan + export XLSX) |
| 2. Pilotage des missions (un module par mission)      | 🟡 Partiel      | `sante`, `frais`, `presences`, `facility`, `evaluations` — vues nationales agrégées incomplètes                                           |
| 3. Remontée quotidienne (saisie directeurs)           | ✅ Implémenté   | `presences`, `pointage`, `vie-quotidienne`, `cantine` — agrégés par `pilotage-national` / `pilotage-territorial`                          |
| 4. Intelligence décisionnelle (détection des risques) | 🟡 Partiel      | `ews` (early-warning scorer testé), `alerting` — couverture des critères à étendre (bâtiments, eau/électricité)                           |
| 5. Objectifs ministériels (KPI par direction)         | 🔴 À construire | Rôles `MINISTRE`, `DGPE`, `DPS`, `DISI` existent ; pas encore de module objectifs/échéances                                               |
| 6. Centre de crise                                    | 🔴 À construire | La cartographie (`carte`, `cartographie/ecoles`) en est le socle                                                                          |
| 7. IA — requêtes en langage naturel                   | 🟡 Encadré      | `registre-ia` (registre des traitements IA) posé ; pas de moteur de requête                                                               |
| 8. Indicateurs stratégiques (ratios, couverture)      | ✅ Implémenté   | `pilotage-national` (ratios élèves/enseignant, inclusion, financier)                                                                      |
| 9. Ouverture inter-ministérielle (API sécurisées)     | 🟡 Partiel      | `connecteur-sige` (export, schéma, validation, qualité, delta), `statmen` — autres ministères non couverts                                |

**Lecture honnête : 3 phases livrées, 4 partielles, 2 à construire.**
Le discours au MENA reste celui du README : Donisô ne remplace pas le SIGE,
il **fiabilise la donnée produite dans les établissements** pour alimenter
le pilotage local (IEPP), territorial (DRENA) et national.

---

## 2. Ce qui existe déjà (vérifiable dans le code)

### 2.1 Pilotage national — `backend/src/pilotage-national`

Endpoints (`/api/v1|v2/pilotage-national`, rôles `SUPERVISEUR_MENA`,
`MINISTRE`, `DGPE`, `DPS`, `DISI`, `SUPER_ADMIN`) :
`synthese`, `couverture`, `demographie`, `resultats`, `financier`, `carte`,
`cartographie/ecoles`, `inclusion`, `conformite-artci`, `bilan`,
`bilan.xlsx`.

Point différenciant unique sur le marché : **`GET /conformite-artci`** —
le pilotage national inclut nativement les indicateurs de conformité
(consentements actifs/refusés/retirés, données de santé, MFA des comptes
privilégiés, volume d'audit et d'exports sur 30 jours). Aucun concurrent ne
met la conformité Loi 2013-450 au même niveau que les effectifs ou les
résultats.

### 2.2 Pilotage territorial — `backend/src/pilotage-territorial`

Rapports par IEPP (`iepp/:codeIepp`) et par DRENA (`drena/:region`), avec
exports Excel officiels et référentiels (`referentiel/iepps`,
`referentiel/regions`). C'est la matérialisation des « tableaux de bord
multi-niveaux » du doc 05 §8.

### 2.3 Interopérabilité SIGE / STATMEN — `backend/src/connecteur-sige`, `statmen`

Aperçu, export, **validation de schéma**, **contrôle qualité** et **delta**
avant transmission. Positionnement : la donnée qui remonte au SIGE est
propre à la source.

### 2.4 Détection précoce — `backend/src/ews`, `alerting`

Scorer d'alerte précoce testé (`ews-scorer.spec.ts`) et traitement des
alertes. Socle de la phase 4 (« détection des écoles et régions à
risque »).

### 2.5 Gouvernance des données — transverse

`consentements`, `dsar` (droits des personnes avec file de traitement),
`purge` (purges automatiques présences/élèves archivés/acquis),
`data-residency`, `registre-ia`, `admin_audit` **append-only à hash
chaîné**. C'est l'ossature « conformité native » revendiquée dans la note
conceptuelle §6.

---

## 3. Écarts et feuille de route

Priorisation proposée (impact démo MENA ÷ effort) :

1. **Vue « missions » consolidée (phase 2)** — agréger santé, finances,
   RH-enseignants et infrastructures dans des vues nationales dédiées, en
   réutilisant les agrégations existantes de `pilotage-national`.
   _Effort : moyen. Impact démo : fort._
2. **Étendre l'EWS (phase 4)** — ajouter aux critères du scorer :
   sureffectif (> seuil configurable), absence d'eau/électricité (données
   `facility`), baisse durable de résultats. Chaque nouvelle règle = un cas
   de test dans `ews-scorer.spec.ts`. _Effort : faible. Impact : fort._
3. **Module objectifs ministériels (phase 5)** — KPI par direction
   (DGPE/DPS/DISI), échéance, responsable, taux d'avancement. Nouveau
   module simple (CRUD + agrégation). _Effort : moyen._
4. **Centre de crise (phase 6)** — vue filtrée de la cartographie
   existante (établissements/effectifs impactés par zone) + déclenchement
   d'une « situation » horodatée et auditée. _Effort : moyen._
5. **Requêtes en langage naturel (phase 7)** — à n'ouvrir qu'après accord
   MENA et inscription au `registre-ia` ; la conformité prime sur la
   démonstration technique.

---

## 4. Garde-fous réglementaires (rappel contraignant)

Le périmètre déclaré à l'ARTCI (AM26-00919) couvre **l'ENT
d'établissement**. Le SNPE à l'échelle nationale implique :
un **changement de responsable de traitement (le MENA)**, une **AIPD
dédiée**, et des **autorisations d'interconnexion** distinctes (note
conceptuelle §7.2, doc 05 §8). En conséquence :

- les modules de pilotage national opèrent sur des **agrégats** ; aucune
  donnée nominative d'enfant ne doit apparaître dans une vue nationale ;
- toute interconnexion réelle avec le SIGE/STATMEN en production est
  **bloquée** tant que la convention MENA et les formalités ARTCI
  correspondantes ne sont pas signées ;
- chaque évolution de ce document se reflète dans
  [ARCHITECTURE](../06-conception/ARCHITECTURE.md) et, si un traitement
  change, dans le registre des traitements (doc 02).

---

## 5. Règles de qualité applicables (rappel)

Toute contribution aux modules de pilotage respecte la Definition of Done
du projet : couverture globale ≥ 85 %, tests API ≥ 90 %, respect strict du
`.gitignore` (aucun secret — cf. SEC-FIX 2026-07 : mots de passe de seed et
de console exclusivement via variables d'environnement, fail-closed).

_Dernière mise à jour : 11 juillet 2026 — revue à chaque sprint touchant un
module de pilotage._
