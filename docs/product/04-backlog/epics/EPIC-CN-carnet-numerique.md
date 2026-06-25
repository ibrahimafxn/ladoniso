---
id: EPIC-CN
titre: Carnet numérique de l'élève
priorité: Haute
statut: En recette
owner: PO Doniso
date_creation: 2026-05-27
date_cible: 2027-06-30
stories_count: 3
points_total: 16
---

# 🟫 [EPIC-CN] Carnet numérique de l'élève

## Description

Carnet pédagogique numérique continu de l'élève sur l'ensemble du cursus (TPS → Tle), permettant la saisie de compétences par l'enseignant, la consultation par le parent et l'archivage / export PDF par la direction. Remplace le carnet papier et garantit la continuité inter-cycles.

## Personas impactés

- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-05 Élève](../../03-personas-parcours/personas/PERSONA-05-eleve.md)

## Objectifs métier

- Tracer la progression des compétences sur l'ensemble du cursus.
- Fournir aux parents une lecture simple et continue des acquis.
- Faciliter le transfert d'élève entre écoles via export normalisé.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| % élèves avec carnet à jour mensuel | ≥ 80% | Logs saisie |
| % parents consultant le carnet | ≥ 60% / mois | Analytics |
| Temps de saisie enseignant / élève | < 2 min | UX measure |
| Export PDF conforme DECO | 100% | Validation |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-CN-01](../user-stories/US-CN-01-saisie-competences.md) | Saisie compétences | 🔴 Haute | 8 | En recette |
| [US-CN-02](../user-stories/US-CN-02-vue-parent.md) | Vue parent | 🟠 Moyenne | 5 | En recette |
| [US-CN-03](../user-stories/US-CN-03-export-pdf.md) | Export PDF | 🟢 Basse | 3 | En recette |

## Dépendances

- **Internes** : module Acquis (existant), référentiel pédagogique CI (CI-12).
- **Externes** : modèle carnet officiel DECO-MENA à valider.

## Risques

- R-004 (référentiel pédagogique CI non finalisé).
- R-003 (résistance enseignants à la saisie).

## Notes

Réconciliation 2026-06-25 : module `carnet-numerique`, vue parent et export PDF présents dans l'application. Statut conservé en recette tant que le modèle officiel DECO-MENA, la signature et la recette terrain ne sont pas validés.
