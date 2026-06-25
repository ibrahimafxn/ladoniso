---
id: US-PAR-03
titre: Directeur assistant de démarrage école en 10 minutes
epic: EPIC-PAR
priorité: Haute
points: 13
statut: À démarrer
persona: PERSONA-03
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-03] Directeur assistant de démarrage école en 10 minutes

## 📝 Story

**En tant que** directeur,
**Je veux** un assistant de démarrage clair,
**Afin de** configurer mon école sans assistance technique.

## ✅ Critères d'acceptation

### Scénario 1 : Progression guidée
```gherkin
Given je me connecte pour la première fois comme directeur
When l'assistant démarre
Then je vois les 10 étapes école, année, classes, enseignants, élèves, parents, frais, cantine, communication, vérification
And la progression est visible à tout moment
```

### Scénario 2 : Vérification finale
```gherkin
Given j'ai terminé les étapes obligatoires
When j'arrive à la vérification finale
Then je vois classes, enseignants, élèves, parents, frais, cantine et espace parent activé
And je peux accéder au tableau de bord
```

## 🛠️ Notes techniques

- Assistant mobile-first, étapes sauvegardées automatiquement.
- Prévoir import Excel élèves/enseignants.
