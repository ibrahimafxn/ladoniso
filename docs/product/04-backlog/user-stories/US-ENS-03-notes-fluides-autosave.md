---
id: US-ENS-03
titre: Notes fluides autosave
epic: EPIC-ENS
priorité: Critique
points: 8
statut: À démarrer
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-03] Notes fluides autosave

## 📝 Story

**En tant qu'**enseignant,
**Je veux** saisir les notes dans un tableau simple avec auto-sauvegarde et moyennes automatiques,
**Afin de** éviter les calculs manuels et les pertes de saisie.

## 🎯 Contexte & valeur

La saisie des notes doit être fluide au clavier comme au tactile. L'enseignant ne doit pas scroller inutilement ni vérifier les calculs de moyenne.

## ✅ Critères d'acceptation

### Scénario 1 : Tableau par évaluation
```gherkin
Given je suis dans la saisie des notes d'une classe
When je choisis une matière ou une période
Then je vois un tableau simple avec les élèves et une colonne par évaluation
```

### Scénario 2 : Auto-sauvegarde
```gherkin
Given je modifie une note
When je quitte la cellule
Then la note est sauvegardée automatiquement
And un état "sauvegardé" ou "en attente" est visible
```

### Scénario 3 : Moyennes et extrêmes
```gherkin
Given des notes sont saisies
When Doniso calcule les moyennes
Then les moyennes sont affichées automatiquement
And les valeurs extrêmes sont repérées par couleur et libellé accessible
```

## 🔗 Dépendances

- Module évaluations existant.
- US-CN-01
- US-ENS-06

## 🛠️ Notes techniques

- Prévoir saisie au clavier physique et clavier mobile.
- Sur mobile, privilégier une évaluation active à la fois pour éviter le scroll horizontal.
- Autosave debounce + file d'attente offline.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Auto-save | < 1 s après modification |
| Calculs | Moyennes recalculées sans action manuelle |
| Accessibilité | Couleur + libellé, jamais couleur seule |

## 🧪 Plan de tests

- [ ] Unit : calcul moyenne et bornes.
- [ ] Composant : autosave et états.
- [ ] E2E : saisie tactile de 10 notes sans perte.
