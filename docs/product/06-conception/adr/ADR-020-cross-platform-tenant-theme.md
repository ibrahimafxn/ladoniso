---
id: ADR-020
titre: Rendu cross-platform et thème cloisonné par tenant
statut: Accepted
---

# ADR-020 — Rendu cross-platform et thème cloisonné par tenant

## Décision

DONISO possède un Design System unique pour navigateur web, PWA et conteneurs
Capacitor iOS/Android. Les différences de plateforme sont limitées aux safe
areas, au clavier, aux APIs natives et à la barre de statut. Les couleurs,
rayons, typographies, dimensions de contrôles et ombres sont des tokens DONISO.

Le thème d'un établissement est stocké dans `School.theme`, exposé avec le
branding public et appliqué uniquement sur `.app-body[data-tenant-id]`.
Aucune couleur de marque d'un établissement ne doit être écrite sur `html` ou
`:root`, ce qui empêche une fuite visuelle entre tenants dans une même session.

Les thèmes historiques Ladonisô, JIN-A et Hills View restent des fallbacks de
compatibilité dans `TenantThemeService`; toute valeur persistée dans
`School.theme` est prioritaire.

Les préférences utilisateur sont persistées sous
`doniso.uiPreferences.<ecoleId>`. La clé historique `doniso.uiPreferences` est
lue uniquement comme mécanisme de migration.

## Conséquences

- même rendu de base sur Safari/WebView iOS, Android WebView, Chrome et Firefox ;
- création d'une nouvelle école sans ajout d'une classe CSS dédiée ;
- PWA `theme-color` et barre de statut native synchronisées avec le tenant ;
- isolation du branding et des préférences par `ecoleId` ;
- les composants existants utilisant encore `--ios-*` restent compatibles via
  les alias sémantiques alimentés par le thème du tenant.
