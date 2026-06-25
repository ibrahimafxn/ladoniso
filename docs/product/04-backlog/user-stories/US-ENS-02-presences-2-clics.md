---
id: US-ENS-02
titre: Présences en 2 clics
epic: EPIC-ENS
priorité: Critique
points: 8
statut: En cours
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-02] Présences en 2 clics

## 📝 Story

**En tant qu'**enseignant,
**Je veux** faire l'appel avec Présent, Absent, Retard, Tout présent et Valider,
**Afin de** terminer la présence en moins de 2 minutes par cours.

## 🎯 Contexte & valeur

La présence est le geste quotidien le plus critique. Elle doit être rapide pour l'enseignant, déclencher les alertes parents et alimenter les tableaux de bord école, DREN et ministère.

## ✅ Critères d'acceptation

### Scénario 1 : Appel manuel rapide
```gherkin
Given je suis sur la liste des élèves d'un cours
When je touche Présent, Absent ou Retard
Then le statut de l'élève change immédiatement
And l'heure de saisie est enregistrée automatiquement
```

### Scénario 2 : Tout présent
```gherkin
Given la majorité des élèves est présente
When je touche "Tout présent"
Then tous les élèves sans statut deviennent Présent
And je peux modifier uniquement les exceptions
```

### Scénario 3 : Validation
```gherkin
Given les présences sont saisies
When je touche "Valider"
Then l'appel est sauvegardé
And les parents des élèves absents reçoivent une alerte automatique
And les agrégats remontent vers direction, DREN et ministère
```

## 🔗 Dépendances

- US-PR-02
- US-PR-03
- US-TB-02
- US-TB-03

## 🛠️ Notes techniques

- Boutons statut larges et fixes.
- Sauvegarde optimiste avec rollback en cas d'erreur.
- Journaliser heure, auteur, cours, section et terminal.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Temps cible | < 2 min par cours |
| Clics | 2 clics maximum pour valider un appel standard |
| Fiabilité | Aucune perte en coupure réseau |

## 🧪 Plan de tests

- [ ] E2E : appel sur 30 élèves avec Tout présent + 2 absents.
- [ ] Intégration : alerte parent après absence validée.
- [ ] Recette mobile : usage à une main.
