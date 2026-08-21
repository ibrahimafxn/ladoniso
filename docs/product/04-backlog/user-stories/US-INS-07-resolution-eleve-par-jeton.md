---
id: US-INS-07
titre: Résolution de l'élève par jeton (fin du rapprochement par nom)
epic: EPIC-INS
priorité: Critique
points: 5
statut: Fait partiel
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-07] Résolution de l'élève par jeton (fin du rapprochement par nom)

## 📝 Story

**En tant que** directrice
**Je veux** que le dossier de réinscription soit rattaché avec certitude au bon enfant
**Afin de** ne jamais écrire les données d'un enfant sur la fiche d'un autre, ni créer de doublon

## 🎯 Contexte & valeur

`resolveEleveDuDossier()` retrouve l'élève en **comparant des noms** : normalisation des accents, de la casse et des espaces, puis test de « Prénom Nom » et « Nom Prénom » contre toutes les fiches de l'école.

Le cas des homonymes est correctement traité (une erreur explicite demande une résolution manuelle). Restent deux défaillances :

- une **faute de frappe** dans le nom crée silencieusement un doublon de fiche élève, via `creerEleveDepuisReinscription()` ;
- une **correspondance fortuite** écrit les données du dossier sur la fiche d'un autre enfant — la validation écrase identité, santé, responsables et personnes autorisées.

Le remède est classique : un jeton de réinscription nominatif, généré par l'école et communiqué au parent, ou à défaut le couple identifiant élève + date de naissance.

## ✅ Critères d'acceptation

### Scénario 1 : Réinscription avec jeton

```gherkin
Given une campagne de réinscription ouverte
When l'école génère les jetons de réinscription
Then chaque famille reçoit un jeton nominatif par enfant déjà scolarisé
And le dossier déposé avec ce jeton est rattaché à l'élève sans ambiguïté
```

### Scénario 2 : Jeton invalide ou expiré

```gherkin
Given un jeton expiré ou déjà consommé
When un parent tente de déposer un dossier avec
Then le dépôt est refusé avec un message clair
And aucun rattachement n'est effectué
```

### Scénario 3 : Première inscription sans jeton

```gherkin
Given un enfant jamais scolarisé
When son parent dépose un dossier de type INSCRIPTION
Then aucun jeton n'est requis
And aucune tentative de rapprochement par nom n'est effectuée
```

### Scénario 4 : Aucun rapprochement automatique par nom

```gherkin
Given un dossier de réinscription sans jeton valide
When la directrice l'instruit
Then le système ne propose aucun rattachement automatique
And la directrice sélectionne explicitement l'élève concerné
```

### Scénario 5 : Confirmation par date de naissance

```gherkin
Given une directrice qui sélectionne manuellement un élève
When la date de naissance du dossier diffère de celle de la fiche
Then un avertissement bloquant demande confirmation explicite
```

## 🔗 Dépendances

- [x] US-INS-05 (dossier avec `typeDemande`)
- [ ] Canal de diffusion des jetons aux familles (module `messages` ou `sms`)

## 🛠️ Notes techniques

- Jeton : aléatoire, à usage unique, portant `ecoleId`, `eleveId`, `anneeScol` et une date d'expiration alignée sur la fermeture de la campagne.
- Suppression de `resolveEleveDuDossier()` dans sa forme actuelle ; `normaliserNom()` peut rester pour l'aide à la recherche manuelle, jamais pour décider.
- `creerEleveDepuisReinscription()` n'est plus appelé que sur `typeDemande = INSCRIPTION`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Jeton non devinable, à usage unique, expirant ; cloisonné par école |
| Intégrité | 0 doublon de fiche élève créé par une faute de frappe |
| Accessibilité | Jeton court et lisible pour saisie manuelle sur mobile |

## 🧪 Plan de tests

- [ ] Tests unitaires : jeton valide, expiré, consommé, appartenant à une autre école
- [ ] Test de non-régression : les homonymes ne sont plus un cas particulier
- [ ] Test d'intégrité : deux dépôts avec le même jeton

## 📌 Notes

Risque d'écriture croisée entre dossiers d'enfants différents : gravité élevée, y compris sur données de santé.

### Livré le 2026-08-15

- Collection `jetons_reinscription` : jeton nominatif à usage unique, **stocké en SHA-256** — le clair n'est retourné qu'à la génération.
- Réservation **atomique** (`consommeLe: null` dans le filtre de mise à jour) et relâchement si la création du dossier échoue.
- Le nouveau chemin de dépôt (`/dossiers-public`) n'effectue **aucun** rapprochement par nom.

### ⚠ La faille reste ouverte sur le chemin en service

`InscriptionsService.resolveEleveDuDossier()` continue d'exister et de rapprocher par nom, et c'est **lui que le portail utilise réellement** : le formulaire appelle toujours `POST /reinscriptions-public/:slug`. Tant que la bascule n'est pas faite, la story ne protège rien en production.

La bascule ne se résume pas à changer une URL : le formulaire n'envoie ni `typeDemande`, ni `jeton`, ni `idempotencyKey`. Pointé tel quel sur la nouvelle route, **tout dépôt échouerait** (type par défaut `REINSCRIPTION` → jeton exigé). Il faut, dans l'ordre :

1. remettre les jetons aux familles (`POST /dossiers/jetons`) ;
2. ouvrir une campagne (`POST /dossiers/campagne`) ;
3. faire porter au formulaire `typeDemande`, `jeton` et `idempotencyKey` ;
4. jouer la migration ;
5. seulement alors, retirer l'ancienne route et `resolveEleveDuDossier`.
