---
id: ADR-027
titre: Formulaire partagé de création et modification des écoles
statut: Accepted
date: 2026-12-10
---

# Formulaire partagé de création et modification des écoles

## Contexte

Le superadmin doit pouvoir corriger une école depuis sa fiche et créer son compte direction même après un échec d'invitation SMTP. La création du compte est proposée par défaut dans l'assistant ; le mot de passe temporaire est obligatoire lorsque cette option est cochée.

## Décision

La route `/supervision/ecoles/:id/modifier` réutilise l'assistant en cinq étapes, avec les informations existantes préremplies. Elle appelle `PATCH /api/v1/schools/:id`, sans rejouer la création de l'école. Le bouton « Modifier l'école » est disponible sur sa fiche. Les écrans conservent leur présentation mobile first.

L'API utilise un DTO de supervision distinct du DTO directeur. Seul SUPER_ADMIN, avec authentification récente et session complète selon la politique MFA, peut modifier l'email de direction, le statut de démonstration et les cycles, ou créer un compte direction manquant. Ces champs ne deviennent pas disponibles sur la route `/mon-ecole`.

Les modifications de l'école, du compte direction et des programmes des nouveaux cycles partagent une transaction MongoDB. Changer l'email de direction synchronise son identifiant de connexion. Un email utilisé par une autre école ou un autre compte provoque un conflit. Un compte direction existant conserve son mot de passe, ses rôles et sa MFA : le formulaire école ne permet pas de le réinitialiser. Un mot de passe temporaire est haché avec bcrypt avant stockage ; le compte créé doit changer ce mot de passe à sa première connexion. Aucun mot de passe n'est enregistré sur le document école ni dans le journal d'audit.

Créer un compte manquant annule le jeton et le suivi de l'ancienne invitation, sans envoyer de courriel. Une modification touchant la direction attend la fin d'un envoi déjà en cours. Les cycles contenant des classes ne peuvent pas être supprimés. Les programmes personnalisés sont conservés.

Le pays, l'année active, les dates d'essai, les abonnements, les classes existantes et l'historique ne sont pas rejoués par l'assistant : ils restent gérés par leurs outils dédiés. Le slug est conservé pour maintenir les liens de connexion. Les couleurs personnalisées du thème sont conservées lors de la modification du preset.

## Validation

Tests frontend du préremplissage, de la création du compte par défaut, des erreurs et des champs exclus du payload de modification. Tests sur un replica set MongoDB temporaire pour vérifier la synchronisation email, les collisions entre écoles, l'absence de réinitialisation de mot de passe, l'annulation transactionnelle après échec des programmes et le refus de retirer un cycle utilisé. Le test de validation compare les DTO directeur et supervision.
