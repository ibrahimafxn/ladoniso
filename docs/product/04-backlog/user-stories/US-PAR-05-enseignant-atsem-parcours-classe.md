---
id: US-PAR-05
titre: Enseignant ATSEM parcours classe quotidien
epic: EPIC-PAR
priorité: Haute
points: 8
statut: À démarrer
persona: PERSONA-02
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-05] Enseignant ATSEM parcours classe quotidien

## 📝 Story

**En tant qu'**enseignant ou ATSEM,
**Je veux** accéder aux tâches quotidiennes de classe sans administration inutile,
**Afin de** gagner du temps en présence des élèves.

## ✅ Critères d'acceptation

### Scénario 1 : Parcours classe
```gherkin
Given je suis connecté comme enseignant ou ATSEM
When j'ouvre mon espace
Then je vois Accueil, Présences, Suivi journalier, Acquis, Galerie, Messages, Santé classe et Agenda
```

### Scénario 2 : Appel rapide
```gherkin
Given ma classe est ouverte
When je lance les présences
Then je peux terminer l'appel en moins de 30 secondes
```

## 🛠️ Notes techniques

- Route d'entrée : `/tableau-de-bord-enseignant`.
- Ne pas exposer les menus direction/finances.
