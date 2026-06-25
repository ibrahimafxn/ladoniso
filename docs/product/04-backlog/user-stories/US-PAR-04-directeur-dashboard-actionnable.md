---
id: US-PAR-04
titre: Directeur tableau de bord actionnable
epic: EPIC-PAR
priorité: Haute
points: 8
statut: À démarrer
persona: PERSONA-03
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-04] Directeur tableau de bord actionnable

## 📝 Story

**En tant que** directeur,
**Je veux** un tableau de bord qui met en avant les indicateurs et actions du jour,
**Afin de** piloter mon école rapidement.

## ✅ Critères d'acceptation

### Scénario 1 : Blocs prioritaires
```gherkin
Given je suis connecté comme directeur
When j'ouvre le tableau de bord
Then je vois Aujourd'hui, École, Finances, Communication et Actions rapides
```

### Scénario 2 : Actions rapides
```gherkin
Given je suis sur mobile
When je consulte le dashboard
Then je peux ajouter un élève, saisir une présence, envoyer une annonce, créer un événement, voir les paiements et importer un fichier
```

## 🛠️ Notes techniques

- Routes existantes : `/dashboard`, `/presences`, `/messages`, `/agenda`, `/frais`, `/import-eleves`.
