---
id: ADR-028
titre: Fichier secret Render et configuration locale déterministe
statut: Superseded
date: 2026-12-10
---

# Fichier secret Render et configuration locale déterministe

La politique de fichiers et de priorité est remplacée par [ADR-029](ADR-029-source-unique-env.md). La décision sur l’enrôlement MFA reste applicable.

## Contexte

L'opérateur choisit le fichier `.env` à la racine comme export de production à déposer dans les Secret Files Render. Le fichier `backend/.env` garde les URL et le mode de développement. Un chargement dépendant du répertoire courant pouvait importer le mode production avant la configuration locale. Cette décision précise [ADR-026](ADR-026-connexion-supervision-configurable.md).

## Décision

Les variables du processus sont prioritaires. En local, `backend/.env` est lu avant le `.env` racine, indépendamment du répertoire de lancement. En production (`NODE_ENV=production` ou environnement Render), `/etc/secrets/.env` est lu en premier, puis le fichier racine et celui du backend en complément. Le module SMS utilise le même chargeur avant de décider s'il active ses files. ConfigModule ne relit pas de fichiers avec un ordre différent.

En développement uniquement, les six variables de connexion/politique `SUPERVISION_*` sont reprises depuis le `.env` racine, choisi par l'opérateur comme source de ces identifiants. Le fichier `.env.render` peut rester une copie d'export ; il n'est plus la source locale implicite. En test, aucun fichier privé n'est chargé : les paramètres des fixtures font foi. Aucun contenu de secret n'est journalisé ni committé.

Le dépôt conserve les exemples sans secrets. Le fichier `.env` privé contient les valeurs de production ; `backend/.env` garde notamment NODE_ENV=development, les URL localhost et son JWT local. L'adresse Redis interne de Render n'est pas réutilisée sur le poste local.

## MFA

Un enrôlement non encore activé est réutilisé. La génération d'un nouveau QR par une deuxième page ne remplace plus la clé déjà scannée : l'écriture conditionnelle accepte uniquement un compte sans clé en attente, puis le service renvoie la clé réellement enregistrée. Un changement concurrent provoque un message de reprise si aucune clé en attente ne subsiste. L'activation exige toujours un code TOTP valide.

## Validation

Tests isolés du chargement local, du fichier secret monté, de la priorité des variables du processus et de l'absence de lecture des fichiers privés en test. Tests de reprise et de concurrence de l'enrôlement MFA. Le fichier privé est vérifié avec `scripts/check-prod-env.ts` sans affichage des valeurs.
