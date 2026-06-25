---
id: US-PAR-06
titre: Parent tableau de bord 30 secondes
epic: EPIC-PAR
priorité: Haute
points: 8
statut: En recette
persona: PERSONA-01
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-06] Parent tableau de bord 30 secondes

## 📝 Story

**En tant que** parent,
**Je veux** comprendre la journée de mon enfant en quelques secondes,
**Afin de** suivre sa scolarité sans effort.

## ✅ Critères d'acceptation

### Scénario 1 : Synthèse enfant
```gherkin
Given je suis connecté comme parent
When j'ouvre /parent/dashboard
Then je vois l'enfant sélectionné, sa classe, sa présence, les messages importants, photos, événements, paiements et bulletins
```

### Scénario 2 : Plusieurs enfants
```gherkin
Given j'ai plusieurs enfants
When j'ouvre le dashboard
Then je peux changer d'enfant facilement
And les données restent limitées à mes enfants
```

## 🛠️ Notes techniques

- Menu parent : Accueil, Journal de vie, Messages, Paiements, Bulletins, Agenda, Profil.
- Mobile-first strict.
