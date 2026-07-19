# PWA multi-écoles — parent ayant des enfants dans plusieurs établissements

> Cas traité : un parent a deux enfants scolarisés dans **deux écoles
> différentes**, toutes deux clientes de Doniso. Que se passe-t-il sur son
> téléphone, et que peut-il faire ?

## Réponse courte

| Question | Réponse |
|---|---|
| Peut-il installer les 2 PWA ? | **Oui** — deux icônes distinctes, chacune au nom et au logo de son école. |
| Peut-il être connecté aux 2 en même temps ? | **Non** — une seule session à la fois sur l'appareil. |
| Lui faut-il 2 comptes ? | **Oui**, avec **2 adresses e-mail différentes**. |
| Risque de voir les données de l'autre école ? | **Non** — cloisonnement garanti (voir plus bas). |

---

## 1. Deux applications installables

Chaque établissement expose son propre manifeste :

```
GET /api/v1/schools/public/:id/manifest.webmanifest
```

Le frontend bascule le `<link rel="manifest">` vers celui de l'école courante
(`PwaBrandingService`). Le manifeste porte le **nom**, le **logo** et surtout
une **identité propre** à l'établissement :

```jsonc
{
  "id":        "https://ladoniso.ci/login/ecole/<ecoleId>?audience=family",
  "start_url": "https://ladoniso.ci/login/ecole/<ecoleId>?audience=family",
  "scope":     "https://ladoniso.ci/"
}
```

C'est le champ `id` qui distingue deux installations. Le navigateur considère
donc les deux écoles comme **deux applications différentes** : le parent obtient
bien deux icônes, sans que l'une écrase l'autre.

### ⚠️ Ne jamais modifier `id`

`id` est la **clé d'identité des PWA déjà installées** chez les familles. La
changer aurait pour effet, sur chaque téléphone où l'app est installée :

- l'installation existante cesserait de recevoir les mises à jour ;
- une **seconde icône** apparaîtrait au lieu d'une mise à jour.

C'est pourquoi `id` est figé sur la valeur qu'avait `start_url` lors de son
introduction (migration non cassante pour le parc installé), et verrouillé par
un test : `schools.service.spec.ts › getPublicManifest()`. Un échec de ce test
signale un changement à **ne pas publier tel quel** — il faudrait un plan de
migration du parc.

En revanche, `start_url` est désormais libre d'évoluer (nouvelle route de
connexion, paramètre supplémentaire) sans casser les installations.

## 2. Une seule session à la fois

Les deux PWA partagent la **même origine** (`ladoniso.ci`), donc le même
`localStorage`. Les jetons sont stockés sous des clés globales, sans
cloisonnement par école :

```
ent_access_token
ent_refresh_token
```

Conséquences concrètes pour le parent :

- se connecter à l'école B **écrase** la session de l'école A ;
- s'il ouvre ensuite l'icône « École A » alors que la session active est celle
  de l'école B, le `schoolContextGuard` le **redirige vers l'espace de l'école
  B** (celui de son compte réellement connecté) ;
- pour basculer d'une école à l'autre, il doit se **déconnecter puis se
  reconnecter**.

C'est une limite d'expérience utilisateur, **pas** une faille : voir §4.

## 3. Deux comptes, deux e-mails

Le modèle est **mono-école par compte** :

- `User.ecoleId` est une valeur unique (`string | null`) ;
- `User.email` porte un index **unique au niveau plateforme**.

Le parent doit donc disposer de **deux adresses e-mail distinctes**, une par
établissement.

Si la seconde école tente de rattacher l'adresse déjà utilisée, elle reçoit un
refus explicite (`famille.service.ts`) :

> « Ce compte appartient à un autre établissement. »

Ce garde-fou est volontaire : rattacher un compte d'une autre école à un élève
le ferait entrer dans **deux tenants à la fois**, ce que le modèle de
cloisonnement n'autorise pas.

## 4. Aucun risque de fuite entre les deux écoles

Le cloisonnement tient, à trois niveaux :

1. **Jeton** — l'`ecole_id` du JWT est unique et détermine tout le périmètre
   serveur (`TenantGuard`, `assertScopedAccess`, `assertOwnedByEcole`).
2. **URL** — le `schoolContextGuard` renvoie l'utilisateur vers l'espace de son
   école réelle si l'URL désigne une autre école.
3. **Temps réel** — les WebSockets appliquent les mêmes règles que l'API
   (jeton d'accès uniquement + blocklist).

Le parent ne voit jamais que les données de l'école correspondant à sa session
active. Couvert par la matrice `test/cross-tenant-matrix.e2e-spec.ts` (backend) et
par `app.routes.navigation.spec.ts` (frontend).

## 5. Évolutions possibles (non implémentées)

Si le cas devient fréquent (fratries réparties, écoles d'un même groupe) :

| Piste | Bénéfice | Coût / risque |
|---|---|---|
| **Sélecteur d'école** dans l'UI, un jeton conservé par école | Bascule sans ressaisie du mot de passe | Plusieurs sessions actives sur un appareil — affaiblit le modèle de session actuel |
| **Compte multi-écoles** (`ecoleIds: string[]`) | Le plus propre fonctionnellement | **Remet en cause tout le cloisonnement** : l'`ecole_id` unique du JWT est le pivot du TenantGuard, des primitives de scoping et de la matrice cross-tenant. Chantier lourd |

**Recommandation actuelle** : conserver deux comptes + reconnexion. C'est sûr,
et le cas reste marginal. N'engager le sélecteur d'école que si l'usage réel le
justifie.
