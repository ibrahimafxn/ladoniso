---
id: ADR-023
titre: Préparation Vercel Render et vérification des dépendances critiques
statut: Accepted
date: 2026-12-04
---

# Préparation de la cible Vercel / Render / MongoDB géré

## Décision

Le frontend conserve Vercel et son API Render existante. Les ressources cloud
ne sont pas modifiées par la préparation locale. Le Blueprint Render configure
un disque persistant pour les archives et une promotion après contrôles CI.
Les clés existantes ne sont jamais régénérées automatiquement.

La configuration production est validée avant la création de l'application :
URLs HTTPS, origines explicites, secrets, clé distincte pour les sauvegardes,
Redis authentifié, stockage privé et courriel sont requis. Le démarrage refuse
un MongoDB sans transactions, un Redis indisponible, un stockage privé absent
ou un serveur SMTP inaccessible. La disponibilité contrôle également MongoDB
et Redis après le démarrage. L'arrêt gracieux ferme les connexions.

Les liens d'accès aux pièces restent signés. `MINIO_PUBLIC_URL` ne doit pas
être configuré en production ; un endpoint de signature public distinct peut
être fourni si l'endpoint de stockage interne n'est pas accessible aux clients.
La police Poppins est distribuée localement pour supprimer une dépendance
Google Fonts à la compilation et à la consultation.

## Sauvegardes et récupération

Les exports sont réalisés dans une session de lecture snapshot et utilisent
Extended JSON pour préserver les types BSON. Les index sont conservés dans le
manifeste. Les archives de production sont chiffrées en AES-256-GCM et chaque
fichier possède une empreinte SHA-256. Une clé de sauvegarde indépendante est
conservée hors du disque et du dépôt.

Le test de restauration crée une base aléatoire `doniso_restore_test_*`, y
réinsère les documents et recrée les index, contrôle les effectifs puis supprime
uniquement cette base. Il ne valide plus une restauration par simple lecture
de fichiers. L'identité de sauvegarde doit disposer des droits nécessaires sur
cet espace de test ; cela doit être vérifié sur l'environnement géré avant
ouverture des dossiers réels. Les copies hors du fournisseur et la protection
du stockage objet restent à organiser dans l'exploitation cloud.

## Portée et limites

L'activation du service suspendu, les paramètres privés Render, les DNS, le
stockage objet, les copies distantes, les droits de restauration et la recette
avec les utilisateurs doivent être contrôlés sur l'environnement cible.
Les tests locaux ne constituent pas une attestation de conformité ou une
preuve de disponibilité de l'environnement en ligne.

Le dossier d'hébergement actuel réserve Render/Vercel aux données fictives.
Le choix de cette cible est donc préparé techniquement ; l'ouverture à des
données personnelles réelles nécessite de résoudre le cadrage documentaire
avant de présenter cet environnement comme une production métier définitive.

## Références

- [Guide de déploiement](../../11-deploiement-exploitation/MISE_EN_SERVICE_VERCEL_RENDER.md)
- [Cadrage hébergement du projet](../../../artci/03-note-migration-hebergement-souverain.md)
