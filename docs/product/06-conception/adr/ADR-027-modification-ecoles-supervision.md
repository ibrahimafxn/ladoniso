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

Le pays, l'année active, les dates d'essai, les abonnements, les classes existantes et l'historique ne sont pas rejoués par l'assistant : ils restent gérés par leurs outils dédiés. Le slug est conservé par défaut ; sa modification explicite dans le formulaire est décrite par [ADR-031](ADR-031-modification-explicite-slug-ecole.md). Les couleurs personnalisées du thème sont conservées lors de la modification du preset.

## Validation

Tests frontend du préremplissage, de la création du compte par défaut, des erreurs et des champs exclus du payload de modification. Tests sur un replica set MongoDB temporaire pour vérifier la synchronisation email, les collisions entre écoles, l'absence de réinitialisation de mot de passe, l'annulation transactionnelle après échec des programmes et le refus de retirer un cycle utilisé. Le test de validation compare les DTO directeur et supervision.

## Fiabilisation des styles, du rattachement et des images

Le choix d'un style par défaut active automatiquement ce style ; désactiver le style courant bascule vers un autre style disponible. Le dernier style ne peut pas être retiré. Le payload de thème ne contient que le preset et les couleurs prévues par le contrat API, jamais `_id` ou `__v`. L'API nettoie aussi les thèmes historiques à la lecture et les nouveaux sous-documents ne génèrent plus d'identifiant. Un changement de preset reprend sa palette ; une modification sans changement de preset conserve ses couleurs personnalisées.

La DRENA utilise un contrôle de formulaire réactif, qui conserve sa sélection même lorsque les options du référentiel arrivent après l'école. Le libellé et le code du rattachement enregistré restent visibles pendant le chargement ou en cas d'erreur, avec possibilité de relancer la lecture du référentiel. Un rattachement hors référentiel actif est affiché comme tel et conservé tant que l'opérateur ne le modifie pas. Les étapes sont accessibles directement en mode modification ; la création d'un compte manquant y reste une action explicite, sans bloquer une simple modification de style.

Le panneau d'images est partagé entre la fiche et le formulaire. Le fichier choisi est prévisualisé avant enregistrement ; une erreur permet de réessayer avec le même fichier. Il est possible de rétablir DONISO ou de retirer la photo de connexion après confirmation. Chaque téléversement utilise un chemin versionné dans le répertoire de l'école afin d'éviter les images périmées en cache. Les anciens chemins restent acceptés. Les limites sont de 5 Mo pour le logo et de 10 Mo pour le visuel, en JPEG, PNG ou WebP. Les mutations d'images restent soumises au rôle superadmin, à la récence d'authentification et au journal d'audit. Les liens privés expirés utilisent le logo DONISO en repli ; une actualisation des aperçus relit les liens signés. Les réponses et confirmations d'une ancienne école ne sont pas appliquées à une nouvelle école après navigation.

L'annuaire présente des liens directs vers le portail et vers « Logo et styles », plutôt que l'ensemble des contrôles de personnalisation dans chaque ligne.
