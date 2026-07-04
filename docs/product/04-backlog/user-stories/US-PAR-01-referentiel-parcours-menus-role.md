---
id: US-PAR-01
titre: Référentiel de parcours et menus par rôle
epic: EPIC-PAR
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-01
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-01] Référentiel de parcours et menus par rôle

## 📝 Story

**En tant qu'**utilisateur Doniso,
**Je veux** voir uniquement les menus utiles à mon rôle,
**Afin de** comprendre immédiatement quoi faire dans l'application.

## ✅ Critères d'acceptation

### Scénario 1 : Menu par rôle
```gherkin
Given je suis connecté avec un rôle Doniso
When la navigation s'affiche
Then les liens visibles correspondent au parcours cible de mon rôle
And aucun lien prioritaire ne pointe vers une route interdite à mon rôle
```

### Scénario 2 : ATSEM
```gherkin
Given je suis connecté comme ATSEM
When j'ouvre la navigation
Then je vois le parcours classe
And je ne vois pas les menus finances et administration direction
```

## 🛠️ Notes techniques

- Centraliser dans `UserJourneyService`.
- Couvrir par tests unitaires parent, enseignant/ATSEM, direction, super-admin, ministère.

## 🧪 Plan de tests

- [ ] Tests unitaires `UserJourneyService`.
- [ ] `ng build` pour valider routes et templates.
