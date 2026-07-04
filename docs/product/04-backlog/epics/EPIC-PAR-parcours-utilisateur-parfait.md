---
id: EPIC-PAR
titre: Parcours utilisateur parfait Doniso
priorité: Haute
statut: En cours
owner: Ibrahima (PO)
date_creation: 2026-06-07
date_cible: 2026-09-30
stories_count: 8
points_total: 71
---

# 🧭 [EPIC-PAR] Parcours utilisateur parfait Doniso

## Description

Cet épic transforme le cahier des charges “Parcours utilisateur parfait Doniso” en backlog exécutable. L’objectif est que chaque profil arrive sur une interface adaptée, voie uniquement les actions utiles à son rôle et réalise son action principale sans confusion, surtout sur mobile.

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-04 ATSEM](../../03-personas-parcours/personas/PERSONA-04-atsem.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)
- Super-admin Doniso

## Objectifs métier

- Réduire la confusion : 100 % des rôles ont un point d’entrée et un menu cible documentés et testés.
- Accélérer les actions clés : parent comprend la journée en moins de 30 s, enseignant fait l’appel en moins de 30 s, directeur accède aux KPI école sans recherche.
- Préparer les démonstrations commerciales sur une école privée réelle avant l’extension institutionnelle.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Menus incohérents par rôle | 0 lien hors rôle prioritaire | Tests `UserJourneyService` + revue |
| Action principale parent | Compréhension < 30 s | Test utilisateur mobile |
| Appel enseignant | < 30 s | Recette terrain |
| Configuration école directeur | Assistant en 10 min | Test UAT |
| Liens morts dans navigation | 0 | `ng build` + revue routes |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| US-PAR-01 | Référentiel de parcours et menus par rôle | Haute | 8 | En cours |
| US-PAR-02 | Super-admin : supervision et création école | Haute | 13 | En cours |
| US-PAR-03 | Directeur : assistant de démarrage école en 10 minutes | Haute | 13 | En cours |
| US-PAR-04 | Directeur : tableau de bord actionnable | Haute | 8 | En cours |
| US-PAR-05 | Enseignant/ATSEM : parcours classe quotidien | Haute | 8 | En cours |
| US-PAR-06 | Parent : tableau de bord 30 secondes | Haute | 8 | En recette |
| US-PAR-07 | Institutionnel : pilotage sans remplacer le SIGE | Moyenne | 5 | En cours |
| US-PAR-08 | Support, audit et cloisonnement des parcours | Haute | 8 | En cours |

## Dépendances

- Épics : EPIC-UX, EPIC-ENS, EPIC-MVOC, EPIC-PUSH, EPIC-SIGE, EPIC-GOV.
- Code : `app.routes.ts`, `NavComponent`, `RoleUiService`, RBAC backend.

## Risques

- Régression d’accès si un lien de navigation pointe vers une route interdite par RBAC.
- Trop de fonctionnalités visibles au parent ou à l’enseignant, ce qui dégrade la promesse de simplicité.
- Extension institutionnelle prématurée avant stabilisation du MVP école.

## Notes

- Source : `/home/coulibaly/Téléchargements/Cahier_des_charges_Parcours_Utilisateur_Doniso.md`.
- Première tranche codée : centralisation des menus par rôle dans `UserJourneyService`.
- Réconciliation 2026-06-25 : routes principales parent, enseignant, direction, super-admin et institutionnelles présentes. Les parcours restent en cours tant que les tests mobiles, RBAC route par route et recettes utilisateurs ne sont pas complets.
