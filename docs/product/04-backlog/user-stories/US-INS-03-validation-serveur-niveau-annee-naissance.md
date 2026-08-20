---
id: US-INS-03
titre: Validation serveur du niveau maternelle-élémentaire
epic: EPIC-INS
priorité: Critique
points: 3
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-03] Validation serveur du niveau maternelle-élémentaire

## 📝 Story

**En tant que** directrice
**Je veux** que la règle « un niveau correspond à une année de naissance » soit appliquée par le serveur
**Afin de** ne pas recevoir de dossiers incohérents déposés hors du formulaire officiel

## 🎯 Contexte & valeur

`assertCrecheCoherence()` sort immédiatement si `parcours !== 'creche'`. La correspondance PS = 2023, MS = 2022, GS = 2021, CP = 2020, CE1 = 2019, CE2 = 2018, CM1 = 2017, CM2 = 2016 n'existe **que côté navigateur**, dans `frontend/src/app/features/reinscription-ladoniso/reinscription-ladoniso.rules.ts`.

La route de dépôt est publique et non authentifiée. Un appel direct inscrit un enfant né en 2016 en Petite Section, sans aucun contrôle. Le parcours crèche, lui, est correctement protégé côté serveur — l'asymétrie est purement accidentelle.

## ✅ Critères d'acceptation

### Scénario 1 : Niveau incohérent rejeté par le serveur

```gherkin
Given un dépôt direct sur la route publique, sans passer par le formulaire
When le dossier demande "PS" pour un enfant né en 2016
Then le serveur rejette la demande avec un message explicite indiquant l'année attendue
And aucun dossier n'est créé
```

### Scénario 2 : Niveau cohérent accepté

```gherkin
Given un dossier maternelle-élémentaire
When il demande "CE1" pour un enfant né en 2019
Then le dossier est accepté
```

### Scénario 3 : Tolérance de redoublement

```gherkin
Given un dossier marqué redoublant = true pour la rentrée 2026 (CP attend 2020)
When il demande "CP" pour un enfant né en 2019 ou en 2018
Then le dossier est accepté
When il demande "CP" pour un enfant né en 2017
Then le dossier est refusé — la tolérance est de deux ans
When il demande "CP" pour un enfant né en 2021
Then le dossier est refusé — un redoublant n'est jamais plus jeune que sa cohorte
```

### Scénario 4 : Cohérence front/back

```gherkin
Given la règle serveur et la règle navigateur
When une année de naissance est saisie dans le formulaire
Then les deux appliquent exactement la même correspondance niveau ↔ année
And la règle est définie une seule fois côté serveur, le front restant un confort de saisie
```

## 🔗 Dépendances

- [x] Arbitrage n°7 de l'épic (redoublement M/E) — rendu le 2026-08-15 : **tolérance de 2 ans** en maternelle-élémentaire, la marge crèche restant à 12 mois.

## 🛠️ Notes techniques

- Fichier : `inscriptions/reinscription-creche.rules.ts` — à renommer conceptuellement en règles de niveau (crèche + maternelle-élémentaire).
- Appelé depuis `deposerReinscription()`, avant toute écriture.
- Le front conserve sa propre table pour l'ergonomie (pré-sélection du niveau) mais n'est plus la seule barrière.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Validation systématique côté serveur sur route publique |
| Message d'erreur | Indique l'année de naissance attendue pour le niveau demandé |

## 🧪 Plan de tests

- [x] Tests unitaires : chaque niveau PS→CM2 avec année correcte, année incorrecte, et redoublement
- [x] Test de contournement : appel direct à la route publique avec un couple incohérent
- [ ] Recette manuelle : saisie via le formulaire public

## 📌 Notes

Faille de validation exploitable sans authentification. Coût de correction faible, gravité élevée.
