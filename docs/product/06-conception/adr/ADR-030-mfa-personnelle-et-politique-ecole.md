---
id: ADR-030
titre: MFA personnelle chiffrée et politique par école
statut: Accepted
date: 2026-12-10
---

# MFA personnelle chiffrée et politique par école

## Contexte

Le QR de configuration existait mais son affichage avait été masqué. Une déduction depuis le JWT pouvait également afficher la vérification avant l'enrôlement. Les écoles doivent pouvoir exiger la MFA pour certains rôles, avec une clé personnelle par compte et des moyens de récupération.

## Décision

L'écran `/securite/mfa` lit d'abord l'état du compte via l'API. Sans secret actif, il prépare le QR personnel DONISO et une clé manuelle. Le QR est rendu dans le navigateur sans service tiers. Avec un secret actif, la page demande la vérification de connexion ou propose la gestion des codes de récupération si la session a déjà validé la MFA. Aucun QR de remplacement n'est fourni à un compte déjà actif. Le secret en attente reste stable jusqu'à activation et une écriture conditionnelle empêche une activation concurrente de remplacer la clé.

Les champs `User.mfaSecret` et `pendingMfaSecret` contiennent désormais une enveloppe `mfa:v1:` chiffrée en AES-256-GCM avec `ENCRYPTION_KEY`, liée à l'identifiant du compte. Au démarrage, les anciennes valeurs sont migrées sans changer leur secret TOTP ; chaque écriture compare l'ancienne valeur pour respecter les modifications concurrentes. Les secrets ne vont ni dans un JWT, ni dans le journal d'audit, ni dans les fichiers frontend. La clé de chiffrement existante doit être conservée.

L'activation produit dix codes de récupération aléatoires de 80 bits. Seules des empreintes SHA-256 liées au compte sont enregistrées dans `mfaRecoveryHashes`. Le code est consommé atomiquement par suppression conditionnelle, y compris si deux requêtes se croisent. Après le mot de passe, il peut remplacer un TOTP pour une connexion ; il ne désactive pas la politique de l'école et ne fournit pas un nouveau QR. La régénération exige un TOTP valide dans une session MFA complète et invalide les anciens codes. Les codes apparaissent une seule fois ; l'écran attend leur sauvegarde avant de déconnecter. En cas de perte du téléphone et des secours, une récupération administrative vérifiée reste nécessaire.

`School.mfaRequiredRoles` contient les rôles métier auxquels la MFA est imposée, par défaut aucun. La supervision peut le choisir à la création ou à la modification. Le DTO directeur ne peut pas modifier cette politique. Le régime est recalculé au login, au refresh, au statut et à la désactivation. La stratégie JWT relit la politique à chaque requête HTTP et revalidation WebSocket. Un ancien jeton sans MFA ne devient pas vérifié parce que son école vient de l'imposer : la session est bloquée jusqu'au parcours requis. Une école ne modifie pas la politique d'une autre. Les sessions d’assistance signées du SUPER_ADMIN restent gouvernées par la politique plateforme et leurs restrictions de support, sans réclamer le téléphone du directeur incarné. Une activation personnelle reste exigible même si le rôle n'est pas imposé.

Les contrôles TOTP SHA-1, six chiffres, période 30 secondes et tolérance de 30 secondes restent identiques à [ADR-026](ADR-026-connexion-supervision-configurable.md). La limitation des tentatives s'applique à la vérification, à l'activation et à la régénération des secours. Activation et désactivation révoquent les sessions existantes. Les réponses contenant QR, clé ou secours sont `Cache-Control: no-store` et les événements de récupération sont audités sans code.

## Validation

Tests de chiffrement, liaison au compte, migration conditionnelle, consommation atomique et régénération. Le script `backend/scripts/check-mfa-e2e.cjs` utilise la vraie bibliothèque TOTP et des comptes synthétiques sur MongoDB temporaire : enrôlement, code invalide, activation, reconnexion, secours, concurrence, politique par école et WebSocket. Le script de contrat TOTP confirme également les limites temporelles sans base. La CI exécute ces scénarios après compilation. Les écrans sont vérifiés en 360 et 1440 pixels.
