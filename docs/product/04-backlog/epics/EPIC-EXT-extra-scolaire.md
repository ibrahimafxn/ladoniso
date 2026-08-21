---
id: EPIC-EXT
titre: Gestion des activités extra-scolaires
priorité: Haute
statut: En cours
owner: PO Doniso
date_creation: 2026-07-30
date_cible: 2026-12-31
stories_count: 4
points_total: 18
---

# [EPIC-EXT] Gestion des activités extra-scolaires

## Description

Permettre à chaque établissement de gérer ses activités extra-scolaires
depuis un module réservé à l'administration de l'école : création d'activités,
capacité, horaires, encadrants, inscriptions élèves et liste d'attente.

## Personas impactés

- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)

## Objectifs métier

- Centraliser les inscriptions aux activités comme football, taekwondo, arabe ou natation.
- Éviter les dépassements de capacité grâce au suivi des places disponibles.
- Garantir un cloisonnement strict par établissement.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Activités paramétrables | 100% par établissement | Audit fonctionnel |
| Inscriptions cross-tenant bloquées | 100% | Tests backend |
| Temps d'inscription d'un élève | < 30 s | Recette mobile |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-EXT-01](../user-stories/US-EXT-01-creer-activite.md) | Créer et maintenir une activité | 🔴 Haute | 5 | En cours |
| [US-EXT-02](../user-stories/US-EXT-02-inscrire-eleves.md) | Inscrire les élèves | 🔴 Haute | 5 | En cours |
| [US-EXT-03](../user-stories/US-EXT-03-tableau-bord.md) | Suivre les statistiques | 🟠 Moyenne | 3 | En cours |
| [US-EXT-04](../user-stories/US-EXT-04-cloisonnement-rbac.md) | Cloisonner par établissement | 🔴 Haute | 5 | En cours |

## Dépendances

- Module élèves existant.
- Auth JWT, RBAC et TenantGuard.
- Journal d'audit global.

## Risques

- Mauvaise affectation d'un élève à une activité d'une autre école.
- Surcharge d'une activité si la capacité n'est pas vérifiée au moment de l'inscription.
