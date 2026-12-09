---
id: ADR-021
titre: Périodes des acquis sans collision et intégrité des saisies hors ligne
date: 2026-12-04
statut: Accepted
---

# Périodes des acquis et saisies hors ligne

## Contexte

L'ancienne convention réutilisait `2026-S1` pour le troisième trimestre
2025-2026 et le premier trimestre 2026-2027. Une évaluation pouvait donc
écraser celle de l'année précédente. La file IndexedDB pouvait également
perdre les paramètres HTTP, les pièces jointes ou l'identité de l'auteur.

## Décisions

- Les nouvelles écritures d'acquis utilisent `AAAA-AAAA-T1`, `T2` ou `T3`,
  avec deux années consécutives. Le service refuse les clés ambiguës, y
  compris lors de l'application groupée d'un référentiel.
- Les bulletins, exports annuels et le passeport utilisent ces mêmes clés.
- Les anciens documents sont conservés sans réécriture automatique. Ils
  restent accessibles par leur période exacte, sans filtre, ou via le
  filtre `legacy` de la liste des acquis et de son export PDF. L'interface
  enseignant propose « Anciennes périodes — lecture seule ».
- Les anciens acquis ne sont pas attribués automatiquement à une année dans
  les nouveaux bulletins. Leur reprise nécessite la vérification de leur
  année et trimestre d'origine. Une donnée déjà écrasée nécessite une
  sauvegarde ou une autre source : la clé ambiguë ne permet pas de la recréer.
- Une requête hors ligne conserve l'URL complète et les champs multipart,
  fichiers compris, dans IndexedDB. Aucun nouveau jeton n'est enregistré
  dans la file.
- La file est cloisonnée par utilisateur, école et session d'incarnation.
  Le rejeu utilise la session actuelle de cet auteur et vérifie à nouveau
  cette identité avant un rejeu après rafraîchissement du jeton.
- Une saisie est retirée uniquement après une réponse serveur réussie.
  Les échecs restent visibles et peuvent être retentés. Le lot s'arrête sur
  l'échec pour respecter l'ordre des mutations.
- Les anciennes entrées incomplètes de pointage ou de justificatif restent
  conservées avec un message invitant à vérifier et ressaisir. L'application
  ne fabrique pas une date ou une pièce jointe qui a déjà été perdue.
- L'auteur peut abandonner une saisie en erreur après une confirmation qui
  précise la perte de la copie locale. Le contrôle d'identité est répété
  après la confirmation ; aucune autre saisie n'est supprimée.

## Conséquences

Les clients doivent être mis à jour pour écrire des périodes explicites.
La lecture historique reste disponible. Les changements de schéma de la
file utilisent une nouvelle version Dexie sans effacer les files existantes.
Les anciennes données ambiguës ne sont jamais fusionnées silencieusement
avec les nouvelles évaluations.

## Références

- [Architecture](../ARCHITECTURE.md)
- [Stratégie hors ligne](ADR-006-strategie-offline-first.md)
- [Isolation multi-tenant](ADR-001-mongodb-multitenant.md)
