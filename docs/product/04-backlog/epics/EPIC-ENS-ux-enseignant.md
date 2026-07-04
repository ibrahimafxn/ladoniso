---
id: EPIC-ENS
titre: UX enseignant quotidienne
priorité: Critique
statut: En cours
owner: PO Doniso + UX Lead + Lead Front
date_creation: 2026-06-06
date_cible: 2027-06-30
stories_count: 6
points_total: 39
---

# 🧑‍🏫 [EPIC-ENS] UX enseignant quotidienne

## Description

Créer une expérience enseignant ultra-simple, rapide et mobile-first. L'objectif est que les tâches quotidiennes d'un cours soient réalisées en moins de 2 minutes : voir ses cours, faire l'appel, saisir les notes, communiquer et valider les bulletins sans surcharge cognitive, même avec un réseau instable.

## Personas impactés

- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)

## Principes UX obligatoires

- 1 écran = 1 action principale.
- 2 clics maximum pour les tâches quotidiennes.
- Toutes les actions essentielles accessibles depuis la home enseignant.
- Mobile-first à partir de 360 px, utilisable sur Android bas/moyen de gamme.
- Auto-sauvegarde partout où une saisie est faite.
- Mode hors-ligne pour présences, notes et messages en attente.
- Aucune génération PDF manuelle demandée à l'enseignant.

## Objectifs métier

- Réduire le temps d'appel et de saisie quotidienne.
- Augmenter l'adoption terrain par les enseignants.
- Fiabiliser les données remontées vers direction, DREN et ministère.
- Réduire les erreurs de notes, moyennes et bulletins.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Tâche présence complète | < 2 min par cours | Analytics événementiels |
| Accès action essentielle depuis home | 1 clic | Audit UX mobile |
| Saisie présence | 2 clics maximum | Test UAT enseignant |
| Auto-sauvegarde notes | 100% des cellules modifiées | Logs sync |
| Taux sync offline réussie | ≥ 98% | Logs synchronisation |
| Satisfaction enseignants pilotes | ≥ 4/5 | Questionnaire UAT |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-ENS-01](../user-stories/US-ENS-01-home-enseignant-1-clic.md) | Home enseignant 1 clic | 🔴 Critique | 5 | En cours |
| [US-ENS-02](../user-stories/US-ENS-02-presences-2-clics.md) | Présences en 2 clics | 🔴 Critique | 8 | En cours |
| [US-ENS-03](../user-stories/US-ENS-03-notes-fluides-autosave.md) | Notes fluides autosave | 🔴 Critique | 8 | À démarrer |
| [US-ENS-04](../user-stories/US-ENS-04-bulletins-automatiques.md) | Bulletins automatiques | 🟠 Haute | 5 | À démarrer |
| [US-ENS-05](../user-stories/US-ENS-05-communication-whatsapp-like.md) | Communication WhatsApp-like | 🟠 Haute | 5 | À démarrer |
| [US-ENS-06](../user-stories/US-ENS-06-hors-ligne-enseignant.md) | Hors-ligne enseignant | 🔴 Critique | 8 | À démarrer |

## Dépendances

- EPIC-PR : présences numériques et alertes parents.
- EPIC-CN : carnet numérique, compétences, bulletins.
- EPIC-MOB : app enseignant et mode hors-ligne.
- EPIC-TB : remontées direction, DREN et ministère.
- EPIC-SEC : chiffrement du cache local et audit.

## Risques

- Interface trop riche pour un usage en classe.
- Tableaux de notes difficiles à manipuler sur petit écran.
- Offline mal conçu entraînant doublons ou pertes de données.
- Notifications trop nombreuses et fatigantes pour enseignants/parents.

## Notes

Spécification UX de référence : [UX_ENSEIGNANT_2026_2027](../../07-design-ux/UX_ENSEIGNANT_2026_2027.md).
