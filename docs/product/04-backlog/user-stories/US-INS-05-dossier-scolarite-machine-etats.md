---
id: US-INS-05
titre: DossierScolarite — deux types d'entrée, machine à états
epic: EPIC-INS
priorité: Critique
points: 13
statut: Fait partiel
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-05] `DossierScolarite` — deux types d'entrée, machine à états

## 📝 Story

**En tant que** directrice
**Je veux** instruire indifféremment une première inscription et une réinscription, avec un statut qui reflète l'avancement réel du dossier
**Afin de** savoir à tout instant quels dossiers attendent quoi, et de qui

## 🎯 Contexte & valeur

Le module ne connaît que la **réinscription**. Or les documents distinguent nettement les deux cas : pièces différentes (extrait de naissance, 4 photos et certificat de scolarité contre 2 photos seulement) et surtout **tarifs différents** — 20 000 FCFA d'écart sur les droits d'entrée à tous les niveaux. Une première inscription est aujourd'hui impossible en ligne.

Le statut actuel (`soumise` / `validee` / `rejetee`) écrase par ailleurs trois moments distincts de la vie réelle d'un dossier : il manque l'état « il manque des pièces », l'état « la place est promise mais pas payée » et l'état « liste d'attente ». Aujourd'hui `validee` affecte immédiatement une place en classe, et une section complète se solde par un simple message d'erreur.

## ✅ Critères d'acceptation

### Scénario 1 : Première inscription

```gherkin
Given un enfant jamais scolarisé à Ladonisô
When son parent dépose un dossier de type INSCRIPTION
Then le dossier est créé sans eleveId
And le référentiel de pièces appliqué est celui de la première inscription
And les droits d'entrée retenus sont ceux de la première inscription
```

### Scénario 2 : Pièces manquantes

```gherkin
Given un dossier soumis dont une pièce obligatoire manque
When la directrice ouvre l'instruction
Then le dossier passe en PIECES_MANQUANTES
And il apparaît dans la liste des relances avec l'ancienneté de la demande
```

### Scénario 3 : Place promise mais non acquise

```gherkin
Given un dossier complet et une place disponible dans la section cible
When la directrice l'accepte
Then le dossier passe en ACCEPTE_SOUS_RESERVE_PAIEMENT
And la place est réservée sans que l'élève soit encore affecté à la classe
And le passage à INSCRIT n'intervient qu'après règlement des droits d'entrée
```

### Scénario 4 : Liste d'attente

```gherkin
Given un dossier complet et toutes les sections du niveau complètes
When la directrice l'instruit
Then le dossier passe en LISTE_ATTENTE avec son rang
And aucun refus n'est prononcé
```

### Scénario 5 : Historique des transitions

```gherkin
Given un dossier ayant changé trois fois d'état
When la directrice consulte son détail
Then chaque transition affiche l'état de départ, l'état d'arrivée, l'auteur, le motif et l'horodatage
```

### Scénario 6 : Transitions interdites

```gherkin
Given un dossier au statut REFUSE
When une tentative de passage direct à INSCRIT est effectuée
Then la transition est refusée
And le statut reste inchangé
```

### Scénario 7 : Cloisonnement multi-tenant

```gherkin
Given deux écoles A et B
When la directrice de l'école A liste ou instruit des dossiers
Then elle ne voit ni ne modifie aucun dossier de l'école B
```

## 🔗 Dépendances

- [x] US-INS-04 (année scolaire et catégories dynamiques)
- [ ] Migration de la collection `reinscriptions`

## 🛠️ Notes techniques

- Nouvelle collection `dossiers_scolarite`, remplaçant `reinscriptions`.
- Machine à états : `BROUILLON → SOUMIS → EN_INSTRUCTION → PIECES_MANQUANTES → ACCEPTE_SOUS_RESERVE_PAIEMENT → INSCRIT`, plus `LISTE_ATTENTE`, `REFUSE`, `ANNULE`. Transitions autorisées déclarées en table, pas dispersées dans le service.
- Le passage à `INSCRIT` **appelle `inscrire()`** plutôt que de réimplémenter le contrôle de capacité.
- Script de migration avec mode dry-run : déchiffrement des dossiers existants et reventilation en blocs structurés.
- Cloisonnement : routes en `:id`, donc passage obligatoire par une primitive d'assertion (cf. [[tenantguard-angle-mort-id]]).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Cloisonnement `ecoleId` sur chaque transition, matrice cross-tenant en test |
| Traçabilité | Toute transition horodatée et attribuée à un utilisateur |
| Performance | Liste des dossiers p95 < 500 ms sur 500 dossiers |
| Mobile | Écran d'instruction responsive ≥ 360 px |

## 🧪 Plan de tests

- [ ] Tests unitaires : chaque transition autorisée et chaque transition interdite
- [ ] Tests d'intégration : migration `reinscriptions` → `dossiers_scolarite` en dry-run puis réel
- [ ] Matrice cross-tenant
- [ ] Recette : instruction complète d'une première inscription et d'une réinscription

## 📌 Notes

Pivot du lot 2. Toutes les stories suivantes s'y rattachent.

### Livré le 2026-08-15

- Collection `dossiers_scolarite` avec `typeDemande`, les 3 catégories, blocs structurés et `historique[]`.
- Machine à états complète : `TRANSITIONS_AUTORISEES` déclarée en table, `REFUSE` et `ANNULE` terminaux, `INSCRIT` inaccessible par la route de statut.
- Inscription effective (`POST /:id/inscrire`) : crée ou rattache la fiche élève, résout la classe, contrôle la capacité, passe à `INSCRIT`.
- Script de migration `migrate-reinscriptions-to-dossiers.ts`, idempotent, `--dry-run` par défaut, conserve la collection source.
- 34 tests unitaires + **15 tests d'intégration contre un vrai MongoDB** (`dossiers.service.int.spec.ts`, `MongoMemoryReplSet`) ; les 2 routes publiques sont inscrites au registre `tenant-route-coverage`.

Ce que l'intégration a permis de vérifier et que les mocks ne pouvaient pas : 10 dépôts concurrents produisent 10 numéros distincts ; 3 dépôts concurrents portant la même clé d'idempotence ne créent qu'un dossier ; 3 dépôts concurrents avec le même jeton donnent 1 gagnant et 2 refus ; deux écoles émettent chacune leur `INS-2026-00001` ; aucune donnée sensible n'est écrite en clair dans la collection.

### Reste ouvert

- **Rang en liste d'attente** (scénario 4) : l'état `LISTE_ATTENTE` existe, le rang n'est pas calculé.
- **Référentiel de pièces** (scénario 1) : porté par US-INS-09.
- **Migration non jouée** : le script existe, il n'a pas encore tourné sur une base réelle.
- Écran d'instruction côté frontend : non commencé.
