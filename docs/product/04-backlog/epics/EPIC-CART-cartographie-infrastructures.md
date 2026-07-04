---
id: EPIC-CART
titre: Cartographie nationale & infrastructures
priorité: Haute
statut: À démarrer
owner: PO Doniso
date_creation: 2026-05-28
date_cible: 2027-06-30
stories_count: 3
points_total: 29
---

# 🗺️ [EPIC-CART] Cartographie nationale & infrastructures

## Description

L'épic rend visibles les écoles, leurs capacités et leurs besoins d'infrastructures à l'échelle DREN et Ministère. Il complète le tableau de bord national avec une lecture territoriale actionnable : localiser, filtrer, prioriser et justifier les interventions.

## Personas impactés

- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-08 DISI](../../03-personas-parcours/personas/PERSONA-08-disi.md)

## Objectifs métier

- Donner une vue territoriale fiable des établissements raccordés.
- Identifier rapidement les classes surchargées et bâtiments à risque.
- Prioriser les besoins d'infrastructures avec pièces justificatives.
- Préparer des synthèses DREN / Ministère sans données nominatives inutiles.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Écoles géolocalisées avec qualité validée | ≥ 95% pilote | Référentiel écoles |
| Alertes surcharge/infrastructure qualifiées | ≥ 80% en J+14 | Statut de traitement |
| Carte DREN chargée | p95 < 5 s | Monitoring frontend/API |
| Données nominatives affichées sur carte nationale | 0 | Audit sécurité |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-CART-01](../user-stories/US-CART-01-geolocalisation-ecoles.md) | Géolocalisation des écoles | 🔴 Haute | 8 | À démarrer |
| [US-CART-02](../user-stories/US-CART-02-inventaire-infrastructures.md) | Inventaire infrastructures | 🔴 Haute | 8 | À démarrer |
| [US-CART-03](../user-stories/US-CART-03-alertes-cartographiques.md) | Alertes cartographiques DREN/Ministère | 🟠 Moyenne | 13 | À démarrer |

## Dépendances

- **Épics** : EPIC-TB (drill-down et indicateurs), EPIC-SIGE (référentiels), EPIC-SEC (RBAC/audit).
- **Externes** : référentiel officiel établissements, DREN/IEPP, validation métier des seuils de surcharge et d'état bâtiment.

## Risques

- Coordonnées manquantes ou imprécises sur les écoles.
- Interprétation politique sensible des alertes infrastructures.
- Performance carte si le volume national est affiché sans clustering.
- Photos justificatives contenant des personnes ou données sensibles.

## Notes

Aligné sur les tickets V2-13, V2-32 et le sprint V2-S6 du backlog stratégique V2.
