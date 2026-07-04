---
id: EPIC-TB
titre: Tableau de bord national (Ministère)
priorité: Haute
statut: En cours
owner: PO Doniso
date_creation: 2026-05-27
date_cible: 2027-03-31
stories_count: 3
points_total: 26
---

# 🟦 [EPIC-TB] Tableau de bord national (Ministère)

## Description

Pilotage centralisé du système éducatif ivoirien depuis une vue consolidée multi-niveau (Ministère / DREN / École). L'épic livre les écrans agrégés permettant de piloter la digitalisation, identifier les établissements en difficulté et orienter les décisions stratégiques du MENET-FP.

## Personas impactés

- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)

## Objectifs métier

- Réduire le délai d'accès à l'information stratégique (passer de ~30 j à temps réel).
- Identifier les écoles en difficulté avant la fin du trimestre (alertes automatiques).
- Outiller la décision MENET avec des indicateurs vérifiables.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Latence rafraîchissement dashboard ministre | < 5 s | Métriques temps réel |
| % DREN consultant le dashboard ≥ 1×/sem | ≥ 80% | Logs analytics |
| Nombre d'alertes actionnées | ≥ 70% en J+7 | Suivi actions DREN |
| Couverture des indicateurs MENET-FP | 100% | Référentiel SIGE |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-TB-01](../user-stories/US-TB-01-tableau-bord-national.md) | Tableau de bord national | 🔴 Haute | 13 | En cours |
| [US-TB-02](../user-stories/US-TB-02-vue-dren.md) | Vue DREN | 🔴 Haute | 8 | En cours |
| [US-TB-03](../user-stories/US-TB-03-vue-ecole.md) | Vue École | 🟠 Moyenne | 5 | En cours |

## Dépendances

- **Épics** : EPIC-SIGE (données consolidées), EPIC-PR (présences source).
- **Externes** : référentiel SIGE/DISI, validation indicateurs MENET-FP.

## Risques

- R-001 (ARTCI) si données nominatives ; R-004 (specs SIGE).

## Notes

Aligné sur le ticket V2-11 du backlog stratégique V2.

Réconciliation 2026-06-25 : modules `pilotage-national`, `pilotage-territorial` et vues associées présents. L'épic reste en cours tant que les indicateurs MENET-FP officiels, le temps réel et la recette institutionnelle ne sont pas finalisés.
