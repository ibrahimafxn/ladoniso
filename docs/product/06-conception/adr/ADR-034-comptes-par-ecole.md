---
id: ADR-034
statut: Accepted
date: 2026-12-11
---

# Comptes indépendants par école et plateforme

## Problème

L’unicité globale de l’email empêchait un parent de s’inscrire dans une autre
école. Elle empêchait aussi le titulaire d’un compte plateforme de créer son
compte parent, même après suppression d’un précédent compte parent.

## Décision

Conserver un utilisateur distinct par adresse normalisée et établissement.
L’index unique `email_ecole_unique` porte sur `(email, ecoleId)`, avec
`ecoleId: null` pour les comptes plateforme. Aucun regroupement de comptes,
transfert de rôle ou rattachement d’enfant par email inter-écoles.

La connexion sélectionne l’établissement avant de vérifier le mot de passe.
Le portail ministère/supervision ne sélectionne que les comptes plateforme.
Une ancienne connexion sans portail ne reste possible que pour une adresse
sans ambiguïté, déterminée par une seule lecture limitée à deux résultats.
Les sessions, profils, MFA et liens familiaux restent attachés à leur userId.
Les nouvelles entrées Authenticator incluent le portail dans leur libellé.

Au démarrage, créer le nouvel index avant suppression de l’ancien index
unique sur email. Si la création échoue, conserver l’ancien index et refuser
le démarrage. La migration est rejouable et ne réécrit pas les comptes.
Les outils CLI refusent les mutations par email ambigu ; les scripts de
provisionnement ciblent également l’établissement ou la plateforme.

## Conséquences

Une même adresse peut avoir plusieurs mots de passe et configurations MFA.
Il faut utiliser le lien du portail concerné. Dans une même école, un compte
existant reste protégé : l’inscription ne remplace jamais son mot de passe.
Le changement doit être déployé sur toutes les instances : une ancienne
version supposant l’email global ne doit pas servir de nouvelles connexions
après la migration. Un retour arrière nécessite une migration explicite si
des doublons entre écoles ont été créés ; ne pas recréer l’ancien index.

## Validation

MongoDB temporaire avec index historique, échec de création et conservation
de l’index, migration rejouée, compte plateforme et parents dans deux écoles,
connexion avec mots de passe distincts, rejet d’un doublon local, inscriptions
concurrentes, suppression/recréation du parent et cloisonnement des secrets
MFA. Tests des invitations, imports, administration et isolation HTTP.
