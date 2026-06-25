---
id: EPIC-SIGE
titre: Interopérabilité SIGE
priorité: Critique
statut: En cours
owner: PO Doniso + Lead Dev
date_creation: 2026-05-27
date_cible: 2027-03-31
stories_count: 8
points_total: 50
---

# 🟩 [EPIC-SIGE] Interopérabilité SIGE

## Description

Mise en interopérabilité de Doniso avec le SIGE (Système d'Information de Gestion de l'Éducation) du MENET-FP. Permet la remontée automatisée des données établissement/classe/élève vers le ministère, l'élimination des doubles saisies et la conformité aux standards d'échange institutionnels.

## Personas impactés

- [PERSONA-07 Ministère (DPS, DGPE)](../../03-personas-parcours/personas/PERSONA-07-ministere.md)
- [PERSONA-08 DISI](../../03-personas-parcours/personas/PERSONA-08-disi.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)

## Objectifs métier

- Supprimer 100% des saisies redondantes établissement → SIGE.
- Industrialiser la remontée mensuelle des effectifs.
- Conformer Doniso au protocole d'échange DISI.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Taux de réussite des exports SIGE | ≥ 99% | Logs synchronisation |
| Délai moyen de remontée mensuelle | < 24h | Audit DISI |
| Conformité schéma JSON SIGE | 100% | Tests validation |
| Établissements doublons détectés | 0 | Rapport synchronisation |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-SIGE-01](../user-stories/US-SIGE-01-export-normalise.md) | Export normalisé | 🔴 Critique | 13 | En recette |
| [US-SIGE-02](../user-stories/US-SIGE-02-api-sige.md) | Authentification API SIGE | 🔴 Critique | 5 | À démarrer |
| [US-SIGE-03](../user-stories/US-SIGE-03-synchronisation-ecoles.md) | Synchronisation écoles | 🔴 Haute | 8 | En cours |
| [US-SIGE-04](../user-stories/US-SIGE-04-endpoints-lecture.md) | Endpoints lecture SIGE | 🔴 Critique | 5 | En recette |
| [US-SIGE-05](../user-stories/US-SIGE-05-commandes-sync-etablissements.md) | Commandes SIGE établissements | 🔴 Critique | 5 | En cours |
| [US-SIGE-06](../user-stories/US-SIGE-06-webhooks-evenements.md) | Webhooks événements SIGE | 🔴 Haute | 3 | À démarrer |
| [US-SIGE-07](../user-stories/US-SIGE-07-documentation-openapi.md) | Documentation OpenAPI SIGE | 🔴 Haute | 3 | En recette |
| [US-SIGE-08](../user-stories/US-SIGE-08-score-qualite-donnee.md) | Score de qualité de la donnée | 🔴 Critique | 8 | En recette |

## Dépendances

- **Externes** : spécifications DISI (à obtenir), environnement de test SIGE, gateway MENET.
- **Internes** : module Établissements stable, ID national établissement.

## Risques

- R-004 (specs SIGE incomplètes) — élevé.
- R-012 (volumétrie supérieure attendue).

## Notes

L'ancienne story monolithique API SIGE a été découpée en US-SIGE-02 à US-SIGE-07 pour respecter INVEST. Aligné sur V2-12 du backlog stratégique V2.

Réconciliation 2026-06-25 : module `connecteur-sige` présent avec exports, schéma, validation, delta et score qualité. L'épic reste en cours car l'authentification machine-to-machine, les webhooks et le contrat DISI officiel restent à finaliser avant production nationale.
