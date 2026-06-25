# ADR 0001 — Immuabilité du journal d'audit (V2-S1-01)

Statut : accepté.
Date : 2026-05-30.
Sprint : V2-S1.
Tickets liés : V2-15 (export DISI), V2-52 (sécurité bout-à-bout).

## Contexte

Le journal d'audit Donisô est composé de deux collections Mongo :

- `journal_acces` (par tenant `ecoleId`) — actions métier (santé, consentements, élèves, …).
- `admin_audit` (globale, sans tenant) — actions plateforme SUPER_ADMIN/ADMIN (création école, export SIGE, MFA, …).

Constat avant V2-S1-01 :

- Aucun mécanisme ne détecte une modification a posteriori d'une entrée. Toute personne avec un accès direct à MongoDB peut altérer une trace sans être démasquée.
- Le TTL Mongo de 12 mois est appliqué uniformément à toutes les actions, y compris les actions classées DISI (LOGIN, ACCESS_SANTE, REVOKE_CONSENTEMENT, DELETE_*). Or la DISI exige typiquement une rétention de 5 ans pour les actions sensibles.

Le sprint V2-S1 doit donc poser un socle d'audit **append-only et inaltérable détectable** avant l'ouverture des sprints métier (V2-S2+).

## Décision

### 1. Chaînage hash SHA-256 par tenant

Chaque entrée `journal_acces` porte désormais :

- `prevHash: string | null` — `currentHash` de l'entrée précédente du même `ecoleId`, ou `GENESIS_HASH` (64 zéros) pour la première entrée du tenant.
- `currentHash: string | null` — `SHA-256(prevHash || action || ressource || userId || ecoleId || timestamp.toISOString() || resourceId || details)`.

Pour `admin_audit` (chaîne unique plateforme) :

- `prevHash` = `currentHash` de l'entrée précédente globale.
- `currentHash` = `SHA-256(prevHash || action || actorId || actorEmail || targetId || targetLabel || JSON.stringify(metadata) || timestamp.toISOString())`.

Le chaînage est calculé côté `LogsService.log()`, `LogsService.logAudit()`, `AdminAuditService.log()`. Aucun appelant n'a besoin d'être modifié.

### 2. Rétention différenciée

Le TTL Mongo de `journal_acces` devient **partiel** :

```ts
JournalAccesSchema.index(
  { timestamp: 1 },
  {
    expireAfterSeconds: 31_536_000,
    partialFilterExpression: { categorie: AuditCategorie.STANDARD },
  },
);
```

Les entrées classées DISI (LOGIN, ACCESS_*, REVOKE_*, EXPORT, DELETE_*) ne portent pas le TTL Mongo et sont conservées **indéfiniment** côté base. La purge applicative future (V2-S2+) gérera la rétention à 5 ans pour les entrées DISI.

La classification est dérivée de l'action via `categorieOf(action)` au moment de l'insertion.

### 3. Endpoint de vérification d'intégrité

Nouveau endpoint :

```
GET /api/v2/logs/verify-chain?ecoleId=<id?>&from=<ISO?>&to=<ISO?>
```

Réponse (format `DONISO-AUDIT-CHAIN-v1`) :

```json
{
  "ok": true,
  "verifiedAt": "ISO-8601",
  "period": { "from": null, "to": null },
  "ecoleId": null,
  "totalEntries": 12453,
  "legacyEntries": 0,
  "brokenEntries": [],
  "format": "DONISO-AUDIT-CHAIN-v1"
}
```

Réservé aux rôles `SUPER_ADMIN`, `SUPERVISEUR_MENA`, `MINISTRE`, `DGPE`, `DPS`, `DISI`. Tracé par `access-rules/v2-routes-access.spec.ts`.

Algorithme : pour chaque entrée triée par `(ecoleId asc, timestamp asc)`, recalculer le hash attendu (`computeHash(prevHash, signifiant)`) et le comparer au `currentHash` stocké. Détecter aussi les ruptures de chaîne (`prevHash` ≠ `currentHash` de l'entrée précédente du même tenant). Les entrées pré-migration (`currentHash` nul) sont comptées dans `legacyEntries` et n'invalident pas la chaîne.

## Alternatives écartées

- **Signature cryptographique par clé privée serveur** : plus coûteux à mettre en place (gestion de clé Vault), surdimensionné pour le besoin actuel (détecter, pas authentifier).
- **WORM / Merkle tree avancé** : excessif tant que la détection simple par chaînage SHA-256 suffit aux exigences DISI documentées.
- **MongoDB `$$NOW` immutable collections** : nécessite Mongo Enterprise ; non disponible sur notre cible souveraine CI.
- **Désactiver complètement le TTL** : simple mais explose la taille de la collection (12 mois d'historique métier complet conservé inutilement).

## Conséquences

Positives :

- Toute mutation directe en base d'une entrée audit est détectable par un appel API simple.
- La rétention longue DISI est en place sans impact sur le volume des entrées non sensibles.
- Pas de nouvelle dépendance (crypto natif Node).
- Compatibilité ascendante : les entrées pré-migration restent lisibles et exportables.

Négatives :

- Chaque écriture audit déclenche un `findOne` supplémentaire pour récupérer le dernier hash (O(1) avec l'index `{ecoleId: 1, timestamp: -1}`).
- La purge des entrées DISI doit être implémentée applicativement (pas avant V2-S2).
- Migration des entrées existantes nécessaire pour les inclure dans la chaîne (script V2-S1-01d à venir).

## Mise en œuvre

| Fichier | Modification |
|---------|--------------|
| `backend/src/logs/journal-acces.schema.ts` | + champs `categorie`, `prevHash`, `currentHash` ; TTL partiel ; helper `categorieOf` ; constante `GENESIS_HASH` |
| `backend/src/admin/admin-audit.schema.ts` | + champs `prevHash`, `currentHash` |
| `backend/src/logs/logs.service.ts` | + `getLastHash()`, `computeHash()` (statique), `verifyChain()` ; chaînage dans `log()` et `logAudit()` |
| `backend/src/admin/admin-audit.service.ts` | + `getLastHash()`, `computeHash()` (statique) ; chaînage dans `log()` |
| `backend/src/logs/logs.controller.ts` | + endpoint `GET /api/v2/logs/verify-chain` |
| `backend/src/access-rules/v2-routes-access.spec.ts` | + règle RBAC pour `verifyChain` |
| `backend/src/logs/logs.service.audit-chain.spec.ts` | + 12 tests unitaires (hash, chaînage, détection d'intrusion, isolation tenants) |

Résultats tests :

- Backend unitaire : 360/360 (47 nouveaux passés)
- Cross-tenant-matrix e2e : 13/13 (non-régression)

## Hors périmètre V2-S1-01 (à ouvrir séparément)

- Script `scripts/migrate-audit-hash.ts` pour rétro-chaîner les entrées existantes (ticket V2-S1-01d).
- Purge applicative DISI à 5 ans (ticket V2-S2-xx).
- UI de consultation `verify-chain` côté console DISI (ticket V2-S2-xx).
