# Plan d'exécution — V2-S1 : Socle Architecture & Sécurité

Date de référence : 2026-05-30

Durée cible : 1 sprint de 2 semaines (≈ 10 jours ouvrés).

Branche : `v2/s1`.

Objectif : consolider le socle technique V2 (API v2, RBAC État, audit DISI immuable, base SIGE) afin de débloquer tous les sprints métier suivants (V2-S2 à V2-S8). Aucun module métier nouveau n'est livré dans V2-S1 — c'est un sprint de fondation.

## Contexte post-PR #23

La PR #23 (RBAC durci + amorces V2, mergée le 2026-05-30) a déjà posé plusieurs briques attendues du socle. V2-S1 doit donc les **consolider, durcir, formaliser** avant ouverture des sprints métier.

### Déjà en place (à consolider)

| Brique | État | Reste à faire en V2-S1 |
|--------|------|------------------------|
| API v2 namespace `api/v2/*` | ✅ Présent sur pilotage-national/territorial, connecteur-sige, logs, presences, infrastructures, facilities | Documenter politique de versioning, non-régression v1, deprecation policy |
| RBAC État (rôles MINISTRE, DGPE, DPS, DISI, DREN) | ✅ Ajoutés dans `roles.enum.ts` | Compléter matrice droits (tous controllers), spec exhaustif |
| Export audit DISI | ✅ Format `DONISO-DISI-AUDIT-v1` (JSON + CSV) opérationnel dans `LogsService.exportDisi` | **Immuabilité (hash chaîné), rétention longue, signature** |
| Connecteur SIGE | ✅ Format `SIGE-MENA-CI v1` pilote dans `ConnecteurSigeService` | Marquer comme document de travail, contrat à valider DISI/DPS |
| Spec `access-rules/v2-routes-access` | ✅ 7 règles couvertes | Étendre à 100 % des contrôleurs v2, contrat figé |

### Manquant (briques critiques V2-S1)

- Audit DISI **immuable** (hash chaîné, rétention 5 ans, suppression interdite)
- Politique de hashing mot de passe **auditée**
- Cadrage hébergement souverain CI (ADR uniquement, pas d'exécution infra)
- Matrice RBAC État **complète et figée** (spec exhaustif sur tous les controllers v2)
- Politique d'API versioning **documentée** (v1 maintenue ou dépréciée ?)

## Principes d'exécution

- V2-S1 ne livre aucune fonctionnalité métier nouvelle — il pose les rails que les sprints suivants utiliseront.
- Aucune régression sur les API v1 existantes. Si une route est déplacée vers v2, la v1 doit retourner `301`/`410` documenté pendant une période transitoire.
- Tout ce qui touche au journal d'audit doit être **append-only** côté code (aucune méthode `update` ou `delete` exposée par les services audit).
- Toute matrice de droits ajoutée doit être **figée par un test** dans `access-rules/v2-routes-access.spec.ts`.
- Décisions techniques structurantes documentées en ADR (`docs/adr/`).
- Aucune nouvelle dépendance lourde sans justification (vault, chiffrement, signature) — on capitalise sur l'existant (mongoose, crypto natif Node).

## Périmètre V2-S1

### V2-S1-01 — Immuabilité du journal d'audit (V2-15 + V2-52)

Spécifications :

- Chaque entrée `journal_acces` et `admin_audit` porte un champ `prevHash` et `currentHash` calculés sur les champs métier (action, ressource, acteur, timestamp).
- Le `currentHash` chaîne l'entrée précédente du même tenant pour produire une trace inaltérable détectable.
- Désactiver toute opération `update`/`delete` sur les collections audit côté service (pas de méthode exposée).
- Ajouter un endpoint `GET /api/v2/logs/verify-chain` qui vérifie l'intégrité de la chaîne sur une période.
- Allonger la rétention des entrées audit DISI : conserver 5 ans (60 mois) au lieu du TTL 12 mois actuel. Le TTL 12 mois reste en place pour les actions non DISI (consultation simple).

Critères d'acceptation :

- Toute mutation manuelle d'une entrée audit (test injectant un changement direct en base) est détectée par l'endpoint de vérification.
- La rétention long-terme s'applique uniquement aux actions classées DISI (à définir : LOGIN, ACCESS_SANTE, ACCESS_CONSENTEMENT, EXPORT, DELETE_*, REVOKE_*).
- Aucune route HTTP n'expose un `PATCH` ou `DELETE` direct sur `journal_acces`.
- Tests unitaires : hash recalculé, chaîne validée, chaîne invalidée détectée.
- Test cross-tenant : la chaîne d'un tenant n'est jamais influencée par un autre tenant.

Livrables dev :

- ADR `docs/adr/0001-audit-immuabilite.md`.
- Migration mongoose : champs `prevHash`, `currentHash`, index supplémentaire.
- `LogsService.appendAudit()` calcule + chaîne, remplace les 2 méthodes actuelles (`log`/`logAudit`).
- `LogsController.verifyChain()`.
- Job de migration `scripts/migrate-audit-hash.ts` pour les entrées existantes.

### V2-S1-02 — Matrice RBAC État complète et figée (V2-11 + V2-13 + V2-43)

Spécifications :

- Compléter `access-rules/v2-routes-access.spec.ts` pour couvrir **100 % des contrôleurs `api/v2/*`** existants.
- Documenter la matrice dans `docs/RBAC_V2_MATRICE.md` (lecture humaine, exhaustivité, source de vérité).
- Décider de la cohabitation `SUPERVISEUR_*` (V1) ↔ `MINISTRE/DGPE/DPS/DISI/DREN` (V2) : conserver les deux ? déprécier les SUPERVISEUR_* ?

Critères d'acceptation :

- Le spec couvre tous les contrôleurs v2 listés dans le routing (au moins 7 + nouveaux).
- Un test `it('every v2 controller has explicit @Roles', …)` échoue si un nouveau contrôleur v2 oublie d'annoter les rôles.
- Le document `RBAC_V2_MATRICE.md` liste chaque endpoint et les rôles autorisés.

Livrables dev :

- `docs/RBAC_V2_MATRICE.md`.
- Spec étendu `v2-routes-access.spec.ts`.
- Décision cohabitation SUPERVISEUR_* ↔ rôles V2 (ADR `docs/adr/0002-rbac-roles-etat.md`).

### V2-S1-03 — Versioning API v2 documenté + non-régression v1

Spécifications :

- Documenter la politique de versioning : préfixe `api/v2/*`, durée de cohabitation avec v1, modalités de dépréciation.
- Lister les routes v1 actuellement actives et leur statut (maintenue, dépréciée, supprimée).
- Préserver les routes v1 existantes sans régression. Test sentinelle : un `GET /api/v1/*` connu retourne toujours 200 avec le même contrat.

Critères d'acceptation :

- Document `docs/API_VERSIONING.md` à jour.
- Suite de tests `api-v1-sentinel.spec.ts` qui couvre au moins 10 routes v1 critiques.
- Aucune route v1 n'a disparu silencieusement.

Livrables dev :

- `docs/API_VERSIONING.md`.
- `backend/test/api-v1-sentinel.e2e-spec.ts`.

### V2-S1-04 — Sécurité bout-à-bout : audit hashing mot de passe (V2-52)

Spécifications :

- Auditer l'algorithme actuel (bcrypt cost, sel, rotation).
- Documenter la politique : algorithme retenu, cost minimum, rotation périodique, gestion des comptes inactifs.
- Si écart constaté → ticket de correction (hors V2-S1 si non bloquant).

Critères d'acceptation :

- Document `docs/SECURITE_HASHING_MDP.md` produit.
- Cost bcrypt ≥ 12 confirmé (ou ticket de remédiation).
- Aucun mot de passe stocké en clair / réversible (vérification manuelle code).

Livrables dev :

- `docs/SECURITE_HASHING_MDP.md`.
- Tickets de remédiation éventuels (si audit révèle des écarts).

### V2-S1-05 — Cadrage hébergement souverain CI (V2-52, volet documentaire)

Spécifications :

- ADR sur le choix d'hébergement souverain (VITIB / data center CI / cloud souverain).
- Critères de sélection : conformité ARTCI, latence Abidjan, SLA, coût.
- Pas d'exécution infra dans V2-S1 — uniquement la note de décision.

Critères d'acceptation :

- ADR `docs/adr/0003-hebergement-souverain-ci.md` rédigé.
- 2 à 3 options évaluées avec critères.
- Recommandation argumentée du PO/DSI.

Livrables dev :

- ADR seul (volet documentaire).

### V2-S1-06 — Base interopérabilité SIGE figée (V2-12)

Spécifications :

- Le `ConnecteurSigeService.getSchema()` marque déjà `statut: 'document_de_travail_a_valider_DISI_DPS'`. À conserver tant qu'aucune convention officielle n'est signée.
- Lister les hypothèses de mapping (`CODE_ETAB ← School._id`, etc.) dans un document partageable avec la DSPS.
- Préparer une endpoint de validation : `GET /api/v2/connecteur-sige/schema/validate` qui répond avec les écarts entre le schéma actuel et un schéma de référence.

Critères d'acceptation :

- Document `docs/SIGE_INTEROP_PROPOSITION.md` listant le mapping complet.
- Endpoint de validation testé.
- Pas d'export production tant que la convention DSPS n'est pas signée (warning dans la console UI).

Livrables dev :

- `docs/SIGE_INTEROP_PROPOSITION.md`.
- Endpoint validate + spec.

### V2-S1-07 — Stabilisation des amorces V2 mergées

Spécifications :

- Reviser tous les modules amorcés en PR #23 (pilotage, SIGE, présences QR, infrastructures, alerting, portfolio validation) pour s'assurer qu'ils respectent le socle V2-S1.
- Pas de nouvelle fonctionnalité, seulement durcissement (gestion erreurs, validations DTO manquantes, tests qui manquent).

Critères d'acceptation :

- Aucun controller v2 sans test de RBAC dans le spec access-rules.
- Couverture backend unitaire ≥ 85 % maintenue.
- cross-tenant-matrix toujours 13/13.

Livrables dev :

- Audit code des modules touchés.
- Tests ajoutés au cas par cas.

## Contrats API ajoutés en V2-S1

```http
GET  /api/v2/logs/verify-chain?from=<ISO>&to=<ISO>&ecoleId=<id?>
GET  /api/v2/connecteur-sige/schema/validate
```

Réponses minimales :

```json
// GET /api/v2/logs/verify-chain
{
  "ok": true,
  "verifiedAt": "ISO-8601",
  "period": { "from": "ISO-8601", "to": "ISO-8601" },
  "totalEntries": 12453,
  "brokenEntries": [],
  "format": "DONISO-AUDIT-CHAIN-v1"
}
```

```json
// GET /api/v2/connecteur-sige/schema/validate
{
  "schemaVersion": "SIGE-MENA-CI v1",
  "statut": "document_de_travail_a_valider_DISI_DPS",
  "ecartsDetectes": [],
  "recommandations": []
}
```

## Backlog GitHub Issues recommandé

| Issue | Titre | Labels |
|-------|-------|--------|
| V2-S1-01a | Immuabilité audit : hash chaîné + champs `prevHash`/`currentHash` | backend, security, audit |
| V2-S1-01b | Endpoint `verify-chain` + tests d'intrusion | backend, security |
| V2-S1-01c | Rétention 5 ans pour actions DISI | backend, rgpd |
| V2-S1-01d | Migration entrées audit existantes | backend, migration |
| V2-S1-02a | Matrice RBAC État exhaustive + ADR cohabitation SUPERVISEUR_* | docs, security |
| V2-S1-02b | Spec `every-v2-controller-has-roles` | test, security |
| V2-S1-03a | Politique versioning API v2 + sentinelles v1 | backend, docs |
| V2-S1-04a | Audit hashing mot de passe + politique | docs, security |
| V2-S1-05a | ADR hébergement souverain CI | docs |
| V2-S1-06a | Doc proposition mapping SIGE pour DSPS | docs |
| V2-S1-06b | Endpoint `schema/validate` SIGE | backend |
| V2-S1-07a | Durcissement amorces V2 (pilotage, SIGE, présences QR, infra) | backend, refactor |

## Ordre de livraison recommandé

1. V2-S1-01 (immuabilité audit) en premier — bloque V2-15 et V2-52 sur les sprints suivants.
2. V2-S1-02 (matrice RBAC) en parallèle — peu de couplage technique.
3. V2-S1-03 (versioning) après V2-S1-02 — la matrice doit être figée avant le doc versioning.
4. V2-S1-04, V2-S1-05, V2-S1-06 documentaires, à mener en parallèle.
5. V2-S1-07 (stabilisation) en fil rouge, au fur et à mesure des revues.

## Risques à surveiller

- **Migration audit existant** : si la chaîne hash est calculée a posteriori, le `prevHash` du premier élément n'est pas vérifiable. Décision : le premier élément après migration ouvre une nouvelle chaîne avec `prevHash = "GENESIS"`.
- **TTL Mongo** : modifier un TTL existant n'agit pas rétroactivement. Bien tester sur une copie de prod avant déploiement.
- **Cohabitation SUPERVISEUR_* / V2 rôles** : risque de double assignation utilisateur si on ne tranche pas. Décision ADR obligatoire.
- **Convention SIGE non signée** : tant que la DSPS n'a pas validé le schéma, on reste en mode "document de travail". Risque de devoir re-développer si la convention diverge.
- **Hébergement souverain** : décision politique hors équipe dev. Le risque est de découvrir tardivement que l'option retenue impose des contraintes (durée de déploiement, OS, etc.).

## Definition of Done V2-S1

- Tous les ADR rédigés et merged.
- Backend unitaire ≥ 85 % stmts maintenu.
- cross-tenant-matrix 13/13 toujours OK.
- Spec `v2-routes-access` couvre 100 % des contrôleurs `api/v2/*`.
- Endpoint `verify-chain` testé sur scénario d'intrusion.
- Endpoint `schema/validate` testé.
- Aucune régression v1 (sentinelles vertes).
- PR `v2/s1` mergée sur `main` avec récap exécutif.

## Indicateurs de succès

- 100 % des contrôleurs v2 ont une matrice RBAC testée.
- 0 entrée audit modifiable sans détection.
- 0 régression v1 sur les routes sentinelles.
- 0 chaîne d'audit brisée détectée en environnement de test.
- Rétention audit DISI ≥ 5 ans configurée.
