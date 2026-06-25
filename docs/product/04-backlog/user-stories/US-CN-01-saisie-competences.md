---
id: US-CN-01
titre: Saisie des compétences
epic: EPIC-CN
priorité: Haute
points: 8
statut: En recette
persona: PERSONA-02
created: 2026-05-27
---

# [US-CN-01] Saisie des compétences

## 📝 Story

**En tant qu'**enseignant,
**Je veux** saisir les compétences acquises de mes élèves,
**Afin de** suivre la progression pédagogique de chacun.

## ✅ Critères d'acceptation

### Scénario 1 : Vue par classe
```gherkin
Given je suis enseignant rattaché à une classe
When j'ouvre `/acquis/classe`
Then je vois la matrice élèves × compétences du référentiel CI applicable à mon cycle
And chaque cellule permet 4 niveaux : NON_EVALUE, EN_COURS, ACQUIS, NON_ACQUIS
```

### Scénario 2 : Saisie rapide
```gherkin
Given je clique sur une cellule
When je sélectionne un niveau
Then la valeur est sauvegardée en moins de 500ms (optimistic UI)
And le timestamp + l'auteur sont enregistrés
```

### Scénario 3 : Saisie en lot
```gherkin
Given je sélectionne plusieurs élèves
When je clique sur "Marquer la compétence X comme ACQUIS pour tous"
Then les modifications sont appliquées en bulk
And le compteur d'élèves modifiés s'affiche
```

### Scénario 4 : Observations qualitatives
```gherkin
Given je saisis une compétence
When je clique sur "Ajouter une observation"
Then je peux saisir un texte libre, ajouter une photo (lien module galerie)
And l'observation est associée à la compétence
```

## 🔗 Dépendances

- Module Acquis existant (à étoffer)
- Référentiel pédagogique CI complet (CI-12)

## 🛠️ Notes techniques

- Endpoints : `POST /acquis/bulk`, `POST /acquis/observation`
- Schema `Acquis` existant à étendre
- Optimistic UI Angular avec rollback
- Réconciliation 2026-06-25 : socle acquis/carnet présent ; recette à terminer sur saisie tablette, rollback et rattachement référentiel CI complet.

## 📊 NFR

| Mobile | Saisie sur tablette en classe |
| Performance | Bulk 30 élèves x 10 compétences < 2s |
| RBAC | Enseignant uniquement ses classes (déjà fait) |

## 🧪 Plan de tests

- [ ] Unit : niveaux, transitions
- [ ] Intégration : bulk update
- [ ] E2E : enseignant école A ne saisit pas pour classe école B
