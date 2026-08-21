---
id: US-PR-04
titre: Surveillant entrée : pointage rapide
epic: EPIC-PR
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-04
---

# US-PR-04 — Surveillant entrée : pointage rapide

## User Story

**En tant que** surveillant d'entrée d'une école,
**je veux** pointer rapidement les élèves au moment où ils franchissent le portail,
**afin de** fiabiliser les arrivées du matin sans accéder aux autres données de l'établissement.

## Règles métier

- Le rôle `SURVEILLANT` est rattaché à une seule école via `ecoleId`.
- Il peut uniquement consulter les classes actives de son école et enregistrer les arrivées/départs dans le module pointage.
- Il ne peut pas gérer les élèves, utilisateurs, finances, santé, messages, galerie, présences pédagogiques ou paramètres école.
- Les mutations de pointage vérifient que l'élève appartient à la même école que le token utilisateur.

## Critères d'acceptation

- Given un compte `SURVEILLANT` connecté sur le portail de son école, when il ouvre l'application, then il est dirigé vers `/pointage`.
- Given un surveillant, when il consulte le menu, then seule l'entrée pointage est proposée.
- Given un surveillant, when il saisit un nom/prénom, then la liste des élèves affichée est filtrée immédiatement.
- Given un surveillant, when il pointe un élève d'une autre école par identifiant forcé, then l'API refuse l'opération.
- Given un directeur/admin, when il crée un utilisateur, then le rôle `SURVEILLANT` est disponible sans donner de droits d'administration.
