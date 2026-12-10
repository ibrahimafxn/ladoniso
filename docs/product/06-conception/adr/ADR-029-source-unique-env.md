---
id: ADR-029
titre: Source unique des secrets local et production
statut: Accepted
date: 2026-12-10
---

# Source unique des secrets local et production

## Contexte

L'opérateur veut maintenir tous ses secrets dans le même `.env`, pour éviter les divergences entre plusieurs fichiers. Cette décision remplace la politique de chargement de [ADR-028](ADR-028-fichier-secret-render-et-local.md) et précise [ADR-026](ADR-026-connexion-supervision-configurable.md).

## Décision

Le backend lit uniquement le `.env` racine, indépendamment du répertoire de lancement. Sur Render, le même contenu est déposé comme Secret File nommé `.env`, monté dans `/etc/secrets/.env`. Ce montage est prioritaire en production. Aucun repli sur `backend/.env` ni `.env.render` n'est effectué.

Les valeurs communes représentent la production. En local, les valeurs préfixées `LOCAL_` remplacent les valeurs communes correspondantes. Elles restent dans le même fichier et ne sont pas injectées en production. Les clés JWT distinctes sont ainsi conservées sans dupliquer les fichiers. Des valeurs locales par défaut couvrent les URL localhost, Redis désactivé, le port SMTP 587 et le répertoire de sauvegarde. Les surcharges explicites `LOCAL_*` priment sur ces valeurs par défaut.

Render impose le mode production via son indicateur `RENDER=true`. Hors Render, `NODE_ENV=production` fourni au processus sélectionne également la production ; sinon le mode développement est choisi, même si le fichier commun contient `NODE_ENV=production`. Le fichier est prioritaire sur les anciennes variables du processus pour ses clés explicites. Le port alloué par la plateforme et les indicateurs Render sont préservés. ConfigModule et SMS partagent ce chargeur. En test, aucun fichier privé n'est lu.

Si le fichier est absent, les variables du processus restent utilisables pour les services déjà déployés. Les contrôles de production continuent de refuser une configuration incomplète. Les secrets ne sont ni journalisés ni versionnés.

## Exploitation et validation

Les fichiers privés historiques sont fusionnés après sauvegarde et vérification de conservation des valeurs, puis retirés du projet. Après modification, l'opérateur redémarre manuellement son backend local. Pour Render, il remplace le contenu du Secret File et redéploie ; pousser le code ne transfère jamais les secrets locaux.

Les tests isolés couvrent le fichier unique, les surcharges locales, le montage Render, la priorité sur les valeurs obsolètes, la conservation du port plateforme, l'absence de repli sur un ancien fichier et l'isolation des tests.
