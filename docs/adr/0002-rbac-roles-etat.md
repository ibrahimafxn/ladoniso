# ADR 0002 — Cohabitation des rôles État V1 (SUPERVISEUR_*) et V2 (MINISTRE/DGPE/DPS/DISI/DREN)

Statut : accepté.
Date : 2026-05-31.
Sprint : V2-S1 (V2-S1-02).
Tickets liés : V2-11 (dashboard national), V2-13 (cartographie), V2-43 (mode Ministère).

## Contexte

La PR #23 (mergée le 2026-05-30) a introduit cinq nouveaux rôles État dans `roles.enum.ts` pour coller au vocabulaire MENET-FP :

- `MINISTRE`
- `DGPE` (Direction Générale de la Planification et des Études)
- `DPS` (Direction des Politiques Sectorielles)
- `DISI` (Direction de l'Informatique et des Systèmes d'Information)
- `DREN` (Direction Régionale de l'Éducation Nationale)

Ils s'ajoutent à trois rôles État pré-existants (V1) :

- `SUPERVISEUR_IEPP` (échelle locale)
- `SUPERVISEUR_DRENA` (échelle régionale)
- `SUPERVISEUR_MENA` (échelle nationale)

Question à trancher : comment ces deux nomenclatures coexistent-elles ? Faut-il déprécier les `SUPERVISEUR_*`, les fusionner, les conserver indéfiniment ?

## Décision

**Conservation des deux nomenclatures en cohabitation, avec déprécation programmée des `SUPERVISEUR_*` à horizon V2-S6.**

### Règles immédiates (V2-S1)

1. Les rôles `SUPERVISEUR_*` restent **fonctionnels** : les utilisateurs existants gardent leur accès sans interruption.
2. Les nouveaux contrôleurs `api/v2/*` doivent **systématiquement** autoriser le rôle V2 équivalent. L'autorisation parallèle du rôle V1 reste possible quand l'échelle correspond :
   - Vue nationale → `SUPERVISEUR_MENA` ↔ `MINISTRE`, `DGPE`, `DPS`, `DISI`
   - Vue régionale → `SUPERVISEUR_DRENA` ↔ `DREN`
   - Vue locale → `SUPERVISEUR_IEPP` (pas d'équivalent V2 — IEPP n'a pas été renommé)
3. La création de nouveaux utilisateurs **doit** privilégier les rôles V2 ; la création d'un nouveau compte `SUPERVISEUR_MENA` n'est plus encouragée.
4. Le mapping de cohabitation est figé par le spec `v2-routes-access.spec.ts` et documenté dans `RBAC_V2_MATRICE.md`.

### Évolution programmée

- **V2-S6 (UX/UI)** : ajouter, dans la console SUPER_ADMIN, un assistant de migration d'utilisateurs `SUPERVISEUR_*` vers les rôles V2.
- **V2-S8 (stabilisation)** : si la migration de la base utilisateur dépasse 95 %, lever un warning de déprécation au login `SUPERVISEUR_*`.
- **Sprint V3-S1 (à cadrer)** : suppression définitive de `SUPERVISEUR_MENA` et `SUPERVISEUR_DRENA` de l'enum, conservation conditionnelle de `SUPERVISEUR_IEPP` (à arbitrer selon l'évolution du vocabulaire MENET-FP).

## Alternatives écartées

- **Fusion immédiate `SUPERVISEUR_*` → rôles V2 au login** : casse les sessions actives, exige une migration data de masse, déstabilise les démos en cours.
- **Suppression sèche des `SUPERVISEUR_*`** : rompt la rétrocompatibilité avec les utilisateurs en place ; aucune urgence justifie cette rupture.
- **Suppression des nouveaux rôles V2 et alias** : empêche d'aligner le vocabulaire produit sur celui du Ministère ; bloque les démos institutionnelles V2.
- **Mapping côté frontend uniquement** : le RBAC backend doit rester source de vérité ; reposer sur le front est une régression sécurité.

## Conséquences

Positives :

- Aucune régression pour les utilisateurs `SUPERVISEUR_*` existants.
- Le vocabulaire métier MENET-FP devient disponible dès V2-S1 (démo institutionnelle possible).
- La trajectoire de déprécation est explicite et tracée.

Négatives :

- Les contrôleurs et la matrice doivent lister deux rôles équivalents pour chaque échelle nationale/régionale, augmentant la verbosité.
- Risque d'incohérence si un nouveau contrôleur oublie un des deux rôles équivalents — mitigé par la garde paramétrique `every-v2-controller-has-roles` qui exige au moins un `@Roles` mais ne vérifie pas la complétude du couple V1+V2.
- Migration utilisateurs nécessaire à horizon V2-S6/V2-S8.

## Règle de codage

À chaque nouveau contrôleur `api/v2/*` exposant une vue nationale ou régionale, l'auteur doit :

1. Lister conjointement le(s) rôle(s) V1 et V2 équivalent(s) dans `@Roles(...)`.
2. Mettre à jour la matrice `docs/RBAC_V2_MATRICE.md`.
3. Ajouter une règle spécifique dans `v2-routes-access.spec.ts` qui affirme la présence des rôles V1+V2 attendus.

## Indicateurs

- 100 % des contrôleurs `api/v2/*` à portée nationale/régionale listent au moins une paire (V1, V2) cohérente.
- Aucun nouvel utilisateur créé avec un rôle `SUPERVISEUR_*` après V2-S4.
- Tests de la suite `access-rules` passants en CI.
