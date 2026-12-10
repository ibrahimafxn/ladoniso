---
id: ADR-026
titre: Connexion supervision configurable par environnement
statut: Accepted
date: 2026-12-09
---

# Connexion supervision configurable par environnement

## Contexte

L'opérateur veut choisir les identifiants de supervision dans les variables du serveur et activer les étapes supplémentaires lors de la mise en production définitive. Cette décision complète [ADR-025](ADR-025-supervision-saas.md).

## Décision

`SUPERVISION_ENV_ACCOUNT_ENABLED=true` active la synchronisation au démarrage du compte défini par `SUPERVISION_EMAIL` et `SUPERVISION_PASSWORD`. Le mot de passe comporte au moins 16 caractères et au plus 72 octets, limite de bcrypt. Seul un hash bcrypt est enregistré en base. Les secrets ne sont jamais journalisés.

Un compte absent est créé avec le seul rôle SUPER_ADMIN et sans école. Un compte existant d'une école ou portant d'autres rôles ne peut pas être promu implicitement : le démarrage échoue. Une modification du mot de passe révoque les sessions avant l'enregistrement du nouveau hash. Un redémarrage avec les mêmes identifiants ne modifie pas le compte. Changer l'email crée un autre compte si celui-ci n'existe pas ; cela ne supprime pas l'ancien compte. Désactiver la synchronisation ne supprime pas le compte.

`SUPERVISION_MFA_REQUIRED` et `SUPERVISION_CONSOLE_PASSWORD_REQUIRED` valent implicitement `true`. Le choix explicite `false` permet respectivement de ne plus imposer l'enrôlement MFA et de supprimer l'étape visuelle du mot de passe secondaire. Une MFA déjà activée volontairement reste exigée. Le frontend suit les revendications signées du serveur. Réactiver la MFA bloque immédiatement côté serveur les sessions qui ne l'ont pas validée ; une reconnexion permet au frontend de prendre en compte la politique.

Le rôle SUPER_ADMIN, les contrôles JWT, la limitation des tentatives, les révocations et la récence d'authentification des opérations sensibles restent exigés. Le mot de passe secondaire demeure une barrière d'affichage, pas une autorisation API.

## Exploitation

Le fichier local `.env` est un export privé ignoré par Git. Render ne le lit pas automatiquement : importer les valeurs dans Environment et redéployer le backend. Pour modifier le mot de passe, modifier la variable serveur correspondante et redéployer. Une modification manuelle du mot de passe en base ou depuis l'application sera écrasée au prochain démarrage si la synchronisation reste activée.

Connexion : `/super-admin/login`, puis `/supervision`. Au passage en production définitive, remettre les deux indicateurs à `true` et suivre l'enrôlement MFA. Garder Redis authentifié et les autres contrôles de production actifs.

En local, le backend lit uniquement les six variables `SUPERVISION_*` décrites ici depuis le fichier `.env` à la racine du dépôt. Elles ont priorité sur les valeurs locales de supervision. Le reste de cet export (notamment NODE_ENV, MongoDB, Redis, SMTP et les clés de chiffrement) reste ignoré : les fichiers `.env` locaux continuent de configurer l’infrastructure. Un redémarrage du backend applique les changements. En production, le fichier `.env` n’est jamais chargé automatiquement ; les variables du service restent la référence.

La validation TOTP exige strictement `verifySync(...).valid === true` (otplib 13). Le même contrôle sert à l’activation, à la vérification de session et à la désactivation. Les tests simulent les objets retournés par cette version ; un contrôle exécuté en CI sur le code compilé utilise la vraie bibliothèque et vérifie aussi le refus des codes incorrects, expirés et malformés sans connexion à une base. Après activation, la déconnexion choisit le portail correspondant au rôle, sans navigation concurrente vers le portail générique.

Les paramètres TOTP sont explicitement SHA-1, six chiffres et période de 30 secondes, identiques au QR code. Une tolérance de 30 secondes avant et après l’heure serveur couvre une tranche de décalage ou un code saisi près du changement. Le test réel utilise une horloge figée et un vecteur RFC 6238 : il accepte les tranches adjacentes et refuse les codes à deux tranches ou davantage. Cette tolérance ne permet pas de retrouver une ancienne clé d’authentificateur : un secret différent demande un nouvel enrôlement via une procédure de récupération autorisée.

L’ordre de chargement local et le montage du fichier secret sont précisés par [ADR-028](ADR-028-fichier-secret-render-et-local.md).
