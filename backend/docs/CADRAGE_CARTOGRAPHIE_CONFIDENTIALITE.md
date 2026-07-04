# Cadrage — Confidentialité géolocalisation & cloisonnement DREN (V2-S6 Cartographie)

> Note de cadrage sécurité établie le 2026-06-03, en appui du WIP carte-scolaire / pilotage
> national en cours. Objectif : figer le contrat de confidentialité **avant** d'ouvrir la
> « vue DREN » prévue à la roadmap S6. Aucune action de code ici (l'arbre PO est en édition).

## 1. État constaté (grounded, `pilotage-national.service.ts`)

- `GET /api/v2/pilotage-national/cartographie/ecoles?regionDrena=…`
  - `select('nom ville regionDrena codeIepp typeEtablissement statut latitude longitude statutGeolocalisation sourceGeolocalisation')`
  - Renvoie la **lat/long précise** de chaque école + statut géoloc.
- RBAC actuel (`pilotage-national.controller.ts`) : `SUPERVISEUR_MENA, MINISTRE, DGPE, DPS, DISI, SUPER_ADMIN`.
  → **rôles nationaux uniquement** : pas de fuite aujourd'hui.
- `regionDrena` est un **filtre de query optionnel**, PAS un périmètre imposé : un appelant
  autorisé qui l'omet obtient **toutes les écoles du pays**.

## 2. Risque à l'ouverture « vue DREN » (S6)

Dès qu'un rôle **DREN / DRENA / IEPP** est ajouté aux `@Roles` de cet endpoint :
- il pourra **omettre `regionDrena`** → géoloc précise nationwide = **fuite de données sensibles**
  (la roadmap S6 qualifie explicitement la géoloc de « données sensibles »).
- même en passant `regionDrena`, rien ne l'empêche de passer **une autre** circonscription que
  la sienne (évasion par query param, cf. pattern déjà couvert ailleurs par `cross-tenant-matrix`).

## 3. Recommandation (à implémenter quand l'arbre est propre)

1. **Périmètre dérivé du token, pas du query param.** Pour un rôle DREN/DRENA/IEPP, le
   `regionDrena`/`codeIepp` effectif doit être **forcé** depuis le JWT (claim circonscription),
   le param de query étant ignoré ou rejeté s'il diffère. Les rôles nationaux gardent la vue
   complète + filtre libre.
2. **Granularité géoloc adaptative.** Option : ne renvoyer la lat/long **précise** qu'aux rôles
   nationaux + DREN de la circonscription ; pour les autres, agréger au centroïde DRENA (pas de
   point école exact). À trancher avec la DSP.
3. **Figer le contrat** :
   - étendre `v2-routes-access.spec.ts` quand les rôles DREN sont ajoutés (gel RBAC) ;
   - ajouter un scénario `cross-tenant-matrix` : `DREN(région X)` ne voit pas les écoles de la
     région Y (ni via omission, ni via param Y).
4. **Audit** : journaliser l'accès cartographie (catégorie données sensibles) comme pour Santé.

## 4. Pourquoi maintenant
La « vue DREN » est la prochaine marche logique de ta carte-scolaire. Poser ce contrat **avant**
d'élargir les `@Roles` évite d'exposer la géoloc nationale puis de devoir la reprendre. C'est un
durcissement défensif, cohérent avec le cloisonnement déjà figé (SEC-07, RBAC État V2-S1).

Voir aussi : `RBAC_V2_MATRICE.md`, `cross-tenant-matrix.e2e-spec.ts` (oracle d'isolation).
