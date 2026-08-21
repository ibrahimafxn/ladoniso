---
id: US-INS-21
titre: Typage des saisies d'inscription — contrôles de fond côté famille et direction
epic: EPIC-INS
priorité: Haute
points: 5
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-18
updated: 2026-08-18
---

# [US-INS-21] Typage des saisies d'inscription

## 📝 Story

**En tant que** directrice
**Je veux** que les données saisies dans la fiche d'inscription soient contrôlées sur le fond
**Afin de** ne pas découvrir une adresse ou un numéro inexploitable le jour où l'école doit joindre la famille

## 🎯 Contexte & valeur

Le DTO de dépôt contrôlait la **forme** et presque jamais le fond : `@IsString()` sur un téléphone accepte « à demander à la maman », `@IsString()` sur un e-mail accepte « pas d'adresse », et `@Matches(/^\d{4}-\d{2}-\d{2}$/)` accepte le 31 février 2023.

Trois conséquences observées :

1. **L'e-mail est le seul canal d'information de la famille** (US-INS-16). Une adresse fautive ne se découvre qu'au premier envoi, tracé en échec, quand le dossier est déjà déposé.
2. **Le téléphone est le seul moyen de joindre en urgence** une famille qui n'a pas d'adresse e-mail — le cas courant.
3. **La date de naissance** détermine la classe proposée et sert de second facteur au suivi public du dossier.

Côté direction, `DefinirCampagneDto` acceptait « 2026-2030 » ou « 2027-2026 » : une campagne enregistrée ainsi ne correspond à l'année d'aucun dossier, et le **portail public reste muet** sans que rien ne le signale — exactement le symptôme déjà rencontré à l'ouverture des inscriptions.

## ✅ Critères d'acceptation

### Scénario 1 : Téléphone joignable, saisi comme les parents l'écrivent

```gherkin
Given une famille qui saisit « 76 12 34 56 » ou « +223 76-12-34-56 »
Then le numéro est accepté — espaces, points, tirets et parenthèses sont ignorés
When elle saisit « à demander à la maman » ou six chiffres
Then la saisie est refusée, à l'écran comme au serveur
```

### Scénario 2 : Date de naissance vraie

```gherkin
Given une date « 2023-02-31 », une date future, ou un enfant de plus de 25 ans
Then le dépôt est refusé
```

### Scénario 3 : Un champ facultatif laissé vide reste facultatif

```gherkin
Given un formulaire où le père n'est pas renseigné
When la fiche est envoyée avec ses champs à vide
Then le dépôt aboutit
And rien n'est enregistré sous ces champs — ni chaîne vide, ni « Non renseigné » fantôme
```

### Scénario 4 : Pas d'enregistrement vidé en silence

```gherkin
Given un prénom d'enfant fait uniquement d'espaces
Then la saisie est refusée au lieu d'être rognée puis enregistrée vide
```

### Scénario 5 : Campagne sur deux années consécutives

```gherkin
Given la direction qui enregistre une campagne « 2026-2030 » ou « 2027-2026 »
Then l'enregistrement est refusé
And un niveau hors référentiel est refusé de même
```

### Scénario 6 : L'écran dit ce qui ne va pas avant l'envoi

```gherkin
Given une famille qui a mal saisi un numéro
Then l'écran le signale avant l'envoi, dans les mêmes termes que le serveur
```

## 🔗 Dépendances

- [x] [US-INS-16](US-INS-16-information-famille-etapes.md) — l'information de la famille repose sur l'e-mail saisi ici
- [x] [US-INS-19](US-INS-19-fiche-allegee-entretien.md) — mêmes DTO de dépôt

## 🛠️ Notes techniques

- Trois validateurs réutilisables sous `backend/src/common/validators/` :
  - `telephone-afrique-ouest.validator.ts` — tolérant sur la forme, strict sur le fond. Mali (+223) 8 chiffres, Côte d'Ivoire (+225) 10 chiffres depuis la réforme de 2021, local 8 à 10 chiffres, indicatif étranger borné à 8–15.
  - `date-naissance.validator.ts` — aller-retour calendaire (rejette le 31 février), pas dans le futur, âge ≤ 25 ans.
  - `annee-scolaire.validator.ts` — deux années **consécutives**, pas deux nombres.
- Transformations avant validation : `Rogner()` sur les champs obligatoires (une chaîne d'espaces doit échouer, pas être vidée), `RognerOptionnel()` sur les facultatifs (vide = absent). Sans la seconde, le formulaire public — qui envoie toujours l'objet complet — aurait fait refuser tout dossier sans père.
- `@MaxLength` sur chaque texte libre : le dépôt est une route **publique**, rien ne bornait la taille des chaînes stockées.
- Le miroir front vit dans `frontend/src/app/core/model/saisie-famille.ts` : mêmes règles, appliquées avant l'envoi. Le serveur les refait — laisser une famille remplir toute la fiche pour recevoir un 400 sur un chiffre est la meilleure façon de la faire abandonner.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Route publique : longueurs bornées, contrôles refaits côté serveur |
| Accessibilité | La mise en forme du numéro n'est jamais un motif de refus |
| Cohérence | Règle unique, énoncée deux fois — serveur et écran ne divergent pas |
| Non-régression | Un facultatif vide reste accepté (famille monoparentale) |

## 🧪 Plan de tests

- [x] Validateurs : 8 cas unitaires (formes tolérées, indicatifs, dates impossibles, années non consécutives)
- [x] DTO : 18 cas (obligatoires, facultatifs vides, chaînes d'espaces, e-mail, campagne, entretien)
- [x] Écran : 5 cas de contrôle de fond avant envoi
