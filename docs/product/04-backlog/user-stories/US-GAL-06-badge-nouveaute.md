---
id: US-GAL-06
titre: Badge « nouveau depuis ta dernière visite »
epic: EPIC-GAL
priorité: Basse
points: 3
statut: Fait
sprint: —
persona: PERSONA-01
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-06] Badge « nouveau depuis ta dernière visite »

## 📝 Story

**En tant que** parent
**Je veux** voir en un coup d'œil combien de photos ont été ajoutées depuis ma dernière visite
**Afin de** ne rien manquer sans avoir à parcourir tous les albums

## 🎯 Contexte & valeur

Repère purement individuel — pas de donnée sociale, pas de « qui a vu quoi » visible par d'autres parents.

## ✅ Critères d'acceptation

### Scénario 1 : nouvelles photos depuis la dernière visite
```gherkin
Given j'ai consulté la galerie pour la dernière fois il y a 3 jours
And 5 photos ont été ajoutées depuis
When j'ouvre la galerie
Then je vois un badge « 5 nouvelles »
And les nouvelles photos sont visuellement repérées dans la grille
```

### Scénario 2 : visite marquée
```gherkin
Given je viens de voir le badge « 5 nouvelles »
When je quitte puis reviens sur la galerie sans nouvelle publication entretemps
Then le badge n'affiche plus ces 5 photos comme nouvelles
```

## 🛠️ Notes techniques

- Endpoints concernés : `GET /api/v1/galerie/derniere-visite`, `POST /api/v1/galerie/derniere-visite`
- Schemas Mongoose : nouvelle collection `galerie_visites` (un document par `ecoleId + userId`)
- Composants Angular : `GalerieComponent` (badge dans l'en-tête, pastille sur les photos récentes)

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Confidentialité | Aucune visibilité inter-parents de cette donnée |

## 🧪 Plan de tests

- [x] Tests unitaires backend : calcul du delta, mise à jour de la date de visite
- [ ] Recette manuelle : badge affiché puis effacé après visite

## 📌 Notes
