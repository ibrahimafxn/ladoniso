---
id: US-SIGE-08
titre: Score de qualité de la donnée remontée au SIGE
epic: EPIC-SIGE
priorité: Critique
points: 8
statut: En recette
sprint: Sx
persona: PERSONA-08
created: 2026-06-25
updated: 2026-06-25
---

# [US-SIGE-08] Score de qualité de la donnée remontée au SIGE

## 📝 Story

**En tant que** DISI / pilote national (PERSONA-08, PERSONA-07)
**Je veux** un indice de qualité de la donnée (complétude, fraîcheur, cohérence) calculé sur chaque flux Doniso → SIGE
**Afin de** garantir que la donnée alimentant le SIGE est fiable et exploitable, et identifier les établissements à relancer.

## 🎯 Contexte & valeur

> La faiblesse n°1 du SIGE (cf. [NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI](../../01-vision-strategie/NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI.md)) est la **qualité/fraîcheur de la donnée source**, héritée d'enquêtes administratives lentes et erronées. L'avantage différenciant de Doniso est que la donnée naît dans le geste métier quotidien : on peut donc **prouver et scorer** sa qualité, là où une enquête papier ne le peut pas. Ce score est l'argument commercial central du lot « connecteur SIGE » : Doniso ne livre pas seulement de la donnée, il livre de la donnée **mesurée et certifiée**.

Le score se décompose en trois dimensions normalisées (0–100) :
- **Complétude** : part des champs obligatoires SIGE renseignés (effectifs par sexe/cycle, enseignants, infrastructures).
- **Fraîcheur** : ancienneté de la dernière mise à jour vs cadence attendue (mensuelle).
- **Cohérence** : règles de validation croisée (ex. somme garçons + filles = total ; ratio élèves/maître plausible ; pas d'effectif négatif).

## ✅ Critères d'acceptation

### Scénario 1 : Calcul et affichage du score par établissement
```gherkin
Given un établissement ayant remonté ses données du mois
When le DISI ouvre la vue qualité de donnée du connecteur SIGE
Then un score global /100 et les 3 sous-scores (complétude, fraîcheur, cohérence) sont affichés
And la liste des champs manquants ou incohérents est détaillée et exportable
```

### Scénario 2 : Blocage d'un export sous le seuil minimal
```gherkin
Given un flux dont le score de cohérence est inférieur au seuil bloquant (configurable, défaut 70)
When la synchronisation SIGE est déclenchée
Then l'export est marqué "à corriger" et n'est pas transmis au SIGE
And une alerte actionnable est générée vers l'établissement avec le motif précis
```

### Scénario 3 : Consolidation nationale / DRENA
```gherkin
Given l'ensemble des établissements d'une DRENA
When le pilote national filtre par région
Then le score qualité moyen de la DRENA et le classement des établissements à relancer sont affichés
```

## 🔗 Dépendances

- [ ] US-SIGE-01 (export normalisé) et US-SIGE-03 (synchronisation écoles) — fournissent le payload scoré.
- [ ] Spécifications DISI des champs obligatoires SIGE (à obtenir).

## 🛠️ Notes techniques

- Backend : service `data-quality.service.ts` calculant les 3 dimensions avant l'appel d'export SIGE ; persistance d'un historique de scores (tendance).
- Endpoints : `GET /api/sige/qualite?anneeScol=&region=`, `GET /api/sige/qualite/:ecoleId`.
- Frontend : section "Qualité de la donnée" dans `connecteur-sige` + tuile dans `pilotage-national`.
- Réutiliser les alertes existantes de `pilotage-national` (mécanique `AlerteCarte`).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Calcul score national < 3 s (agrégat pré-calculé) |
| Sécurité | Lecture réservée DISI/MENA (RBAC), pas de donnée nominative dans le score |
| Accessibilité | WCAG 2.2 AA |
| Mobile | Responsive ≥ 360px (consultation directeur) |

## 🧪 Plan de tests

- [ ] Unitaires : règles de cohérence (somme sexes, ratio, valeurs négatives) ; calcul des 3 sous-scores ; seuil bloquant.
- [ ] Intégration : un flux sous-seuil n'est pas transmis au SIGE.
- [ ] E2E : parcours DISI → identification d'un établissement à relancer.

## 📌 Notes

Argument de vente clé MENA : Doniso = robinet de **donnée mesurée**. À mettre en avant en démo ARTCI/MENA.

### Implémentation (2026-06-25)
- Backend : `ConnecteurSigeService.scoreEtablissement()` (logique pure testable) + `getQualiteDonnee()` (agrégation nationale/DRENA, classement à relancer) ; endpoint `GET /api/v{1,2}/connecteur-sige/qualite?anneeScol=&region=`.
- Tests : `connecteur-sige.qualite.spec.ts` (5 cas, verts).
- Frontend : `ConnecteurSigeApiService.getQualite()` + section « Qualité de la donnée » dans la page Connecteur SIGE (scores, tableau DRENA, établissements à relancer).
- **Reste à faire (scénario 2)** : le flag `bloquant` est exposé et affiché, mais le **blocage effectif de la transmission** suppose un canal de remontée SIGE réel (dépend des specs DISI). À câbler quand le push SIGE existera.
