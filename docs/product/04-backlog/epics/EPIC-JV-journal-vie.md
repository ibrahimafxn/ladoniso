---
id: EPIC-JV
titre: Journal de vie pédagogique
priorité: Moyenne
statut: En cours
owner: PO Doniso
date_creation: 2026-05-27
date_cible: 2027-01-31
stories_count: 3
points_total: 11
---

# 🟨 [EPIC-JV] Journal de vie pédagogique

## Description

Publication par les enseignants de moments de classe (activités, photos, compétences associées) à destination des parents, avec workflow de validation par la direction. Valorise le travail pédagogique et renforce le lien école-famille.

## Personas impactés

- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)

## Objectifs métier

- Augmenter l'engagement des parents sur l'app (sessions/sem).
- Valoriser la communication pédagogique de l'école.
- Garantir la qualité éditoriale via validation direction.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| % publications validées en J+1 | ≥ 80% | Workflow |
| Sessions parents / semaine | +30% post-lancement | Analytics |
| Posts publiés / classe / mois | ≥ 4 | Logs |
| Taux consentement image en règle | 100% sur publications | Audit |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-JV-01](../user-stories/US-JV-01-publication-activites.md) | Publication activités | 🟠 Moyenne | 5 | En cours |
| [US-JV-02](../user-stories/US-JV-02-validation-direction.md) | Validation direction | 🟠 Moyenne | 3 | En cours |
| [US-JV-03](../user-stories/US-JV-03-historique-classe.md) | Historique classe | 🟢 Basse | 3 | En cours |

## Dépendances

- **Internes** : module Galerie (existant), MinIO storage, module Consentement image.
- **Critique** : statut consentement image vérifié avant publication (EPIC-SEC).

## Risques

- R-014 (consentement image non recueilli).
- Modération : risque de publication inappropriée → mitigation via validation direction.

## Notes

Aligné sur V2-21 du backlog V2 et EP-04 du backlog Espace Parent V1.

Réconciliation 2026-06-25 : modules journal/galerie/consentements présents. L'épic reste en cours tant que le workflow de validation, la modération et les tests de consentement sur photos ne sont pas recettés.
