---
id: US-INS-01
titre: Persister les champs du dossier aujourd'hui perdus
epic: EPIC-INS
priorité: Critique
points: 8
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-01] Persister les champs du dossier aujourd'hui perdus

## 📝 Story

**En tant que** directrice
**Je veux** que tout ce qu'un parent saisit dans le dossier se retrouve sur la fiche de l'enfant
**Afin de** ne pas avoir à rouvrir un dossier chiffré pour retrouver un numéro d'urgence ou savoir si l'enfant est autorisé à sortir

## 🎯 Contexte & valeur

`buildElevePatchDepuisReinscription()` ne reprend que l'identité, la cantine, les responsables légaux, les personnes autorisées, une santé partielle et le droit à l'image. **24 champs collectés, validés et signés par le parent ne sont écrits nulle part** — ils restent enfermés dans `donneesChiffrees`, accessibles seulement via l'écran d'instruction réservé ADMIN/DIRECTEUR.

Vérifié par recherche sur l'arbre backend (0 occurrence hors DTO et tests) : `urgences`, `attentesObjectifs`, `lieuNaissance`, `nombreFreresSoeurs`, `initiationIslamique`, `activitesSorties`, `reglementInterieurAccepte`, `retraitParPersonnesAutorisees`, et l'intégralité du bloc `creche`.

Le cas le plus coûteux : les **deux contacts d'urgence**. Un incident un mercredi après-midi oblige à déchiffrer un dossier de réinscription pour trouver un numéro de téléphone.

## ✅ Critères d'acceptation

### Scénario 1 : Les contacts d'urgence atterrissent sur la fiche élève

```gherkin
Given un dossier soumis avec deux contacts d'urgence renseignés
When la directrice valide le dossier
Then la fiche élève porte les deux contacts avec nom, lien, téléphone et courriel
And ils sont lisibles sans déchiffrer le dossier
```

### Scénario 2 : Les autorisations diverses sont toutes conservées

```gherkin
Given un dossier où le parent a refusé l'initiation islamique et accepté les sorties
When la directrice valide le dossier
Then la fiche élève porte les cinq autorisations avec leur valeur et la date de signature
And le refus d'initiation islamique est visible de l'enseignant
```

### Scénario 3 : Les attentes du parent remontent à l'équipe pédagogique

```gherkin
Given un dossier contenant un texte libre "attentes et objectifs"
When la directrice valide le dossier
Then ce texte est rattaché à l'élève pour l'année scolaire concernée
And il est consultable par l'enseignant de la classe d'affectation
```

### Scénario 4 : Aucune régression sur les champs déjà persistés

```gherkin
Given un dossier complet crèche
When la directrice le valide
Then l'identité, la cantine, les responsables légaux, les personnes autorisées et le droit à l'image restent écrits comme avant
```

### Scénario 5 : Dossier partiel

```gherkin
Given un dossier sans contact d'urgence ni attentes
When la directrice le valide
Then la validation aboutit sans erreur
And les champs absents ne créent pas d'entrées vides sur la fiche élève
```

## 🔗 Dépendances

- Aucune. Livrable seul, sans arbitrage de la directrice.

## 🛠️ Notes techniques

- Schémas Mongoose : `eleves/eleve.schema.ts` — nouveaux sous-documents `ContactUrgence`, `AutorisationsSubdoc`, et champs `lieuNaissance`, `nombreFreresSoeurs`, `attentesObjectifs`.
- Service : `inscriptions/inscriptions.service.ts` — `buildElevePatchDepuisReinscription()`.
- Migration : les fiches existantes n'ont pas ces champs ; valeurs par défaut `[]` / `null`, aucune reprise rétroactive des dossiers déjà validés (les données restent dans le blob).
- Le droit à l'image reste dans `consentementImage` jusqu'à US-INS-10 qui le migrera vers la collection `consentements`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Aucune donnée de santé ajoutée ici (cf. US-INS-02) ; cloisonnement `ecoleId` inchangé |
| Performance | Aucune requête supplémentaire à la validation |
| Compatibilité | Champs optionnels — les fiches existantes restent valides |

## 🧪 Plan de tests

- [x] Tests unitaires : `inscriptions.service.spec.ts` — validation d'un dossier complet, puis d'un dossier partiel
- [x] Non-régression : les champs déjà persistés le restent
- [ ] Recette manuelle : dépôt d'un dossier crèche depuis le formulaire public, validation, contrôle de la fiche élève

## 📌 Notes

Cette story corrige une perte de données **déjà en production**. Elle est priorisée avant toute refonte du modèle.
