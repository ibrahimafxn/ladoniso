---
id: US-INS-06
titre: Chiffrement au champ et minimisation de l'exposition
epic: EPIC-INS
priorité: Critique
points: 8
statut: Fait partiel
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-06] Chiffrement au champ et minimisation de l'exposition

## 📝 Story

**En tant que** responsable du traitement des données
**Je veux** que seules les données réellement sensibles soient chiffrées, champ par champ
**Afin de** pouvoir rechercher, compter, corriger et purger un dossier sans tout déchiffrer

## 🎯 Contexte & valeur

`deposerReinscription()` sérialise l'intégralité du dossier et le chiffre dans un champ unique `donneesChiffrees`. La protection est réelle mais le coût fonctionnel est total : impossible de rechercher, de produire une statistique, de rouvrir partiellement un dossier, de laisser un parent corriger sa demande, ou de purger un champ précis au titre du droit à l'effacement.

L'exposition est également maximale à l'autre bout : `detailReinscription()` déchiffre **tout, à chaque consultation**, pour tout profil ADMIN ou DIRECTEUR. Il n'y a aucune minimisation.

Le projet dispose déjà du bon modèle : `SanteSubdoc` chiffre champ par champ via `CryptoService.encryptIfPresent`, et `VulnerabiliteSubdoc` documente explicitement pourquoi les marqueurs catégoriels restent en clair.

## ✅ Critères d'acceptation

### Scénario 1 : Chiffrement sélectif

```gherkin
Given un dossier déposé
When il est écrit en base
Then les données de santé nominatives, la situation familiale et les coordonnées des tiers sont chiffrées individuellement
And l'identité, le niveau, la formule, la catégorie et les statuts restent en clair
```

### Scénario 2 : Recherche et statistiques redevenues possibles

```gherkin
Given trente dossiers déposés
When la directrice filtre par niveau demandé et par formule horaire
Then le filtrage s'effectue en base, sans déchiffrement
And les compteurs par statut restent exacts
```

### Scénario 3 : Minimisation à la consultation

```gherkin
Given un dossier en cours d'instruction
When la directrice l'ouvre
Then seuls les champs nécessaires à l'instruction sont déchiffrés
And l'accès aux données de santé est tracé dans le journal
```

### Scénario 4 : Effacement ciblé

```gherkin
Given une demande d'effacement portant sur les données de santé d'un enfant
When elle est exécutée
Then les champs de santé sont effacés
And le reste du dossier, nécessaire à la preuve administrative, est conservé
```

### Scénario 5 : Échec de déchiffrement non bloquant

```gherkin
Given un champ dont le déchiffrement échoue
When la directrice ouvre le dossier
Then le reste du dossier reste consultable
And le champ en échec est signalé, sans faire échouer la page
```

## 🔗 Dépendances

- [x] US-INS-05 (blocs structurés)
- [ ] Validation DPO sur la liste des champs classés sensibles

## 🛠️ Notes techniques

- `CryptoService.encryptIfPresent` par champ, pattern déjà en place dans `eleves/eleve.schema.ts`.
- Le comportement défensif actuel de `detailReinscription()` (un échec de déchiffrement n'empêche pas la consultation) est conservé, mais au grain du champ et non du dossier entier.
- Traçabilité des accès santé : brancher sur le module `logs`.
- Couvre le point relevé par [[cloisonnement-primitives-scope]] : le chiffrement ne remplace pas le cloisonnement.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | AES-256 au champ ; aucune donnée sensible dans les index |
| Conformité | Minimisation et droit à l'effacement ciblé (dossier ARTCI) |
| Performance | Liste de dossiers sans aucun déchiffrement |

## 🧪 Plan de tests

- [ ] Tests unitaires : chiffrement/déchiffrement champ par champ, champ corrompu
- [ ] Test de non-fuite : aucun champ sensible dans les projections de liste
- [ ] Test d'effacement ciblé

## 📌 Notes

Le blob unique est la cause racine de plusieurs écarts de l'épic : sans cette story, les pertes de données se reproduiront à chaque évolution du formulaire.

### Livré le 2026-08-15

- `dossier-chiffrement.ts` : chiffrement au champ des seules données sensibles — santé nominative, adresse et situation familiale, coordonnées des tiers et des responsables. Identité, niveau, catégorie, formule, statuts et indicateurs de santé catégoriels restent en clair, donc requêtables.
- Projection `CHAMPS_RESUME_DOSSIER` : la liste des dossiers ne déchiffre **rien**, ce qu'un test vérifie explicitement.
- Un champ illisible ressort à `null` sans faire échouer la consultation, au grain du champ et non du dossier entier.

### Reste ouvert

- **Traçabilité des accès santé** (scénario 3) : le branchement sur le module `logs` n'est pas fait.
- **Effacement ciblé** (scénario 4) : le modèle le permet désormais, mais aucune commande d'effacement n'est exposée.
- **Validation DPO** de la liste des champs classés sensibles.
