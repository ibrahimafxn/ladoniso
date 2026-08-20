---
id: US-GAL-05
titre: Favoris persistés côté serveur
epic: EPIC-GAL
priorité: Basse
points: 5
statut: Fait
sprint: —
persona: PERSONA-01
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-05] Favoris persistés côté serveur

## 📝 Story

**En tant que** parent
**Je veux** que mes photos favorites (« Ma collection ») restent disponibles si je change d'appareil
**Afin de** ne pas perdre ma sélection en cas de réinstallation ou de nouveau téléphone

## 🎯 Contexte & valeur

Les favoris étaient stockés en `localStorage` uniquement : perdus au changement d'appareil, non isolés entre comptes sur un appareil partagé.

## ✅ Critères d'acceptation

### Scénario 1 : ajout d'un favori
```gherkin
Given je consulte une photo dans mon périmètre d'accès
When je clique sur le cœur
Then la photo est ajoutée à mes favoris côté serveur, visible uniquement par moi
```

### Scénario 2 : changement d'appareil
```gherkin
Given j'ai des favoris enregistrés sur un premier appareil
When je me connecte sur un second appareil
Then je retrouve les mêmes favoris
```

### Scénario 3 : isolement entre utilisateurs
```gherkin
Given deux parents partagent le même appareil
When chacun se connecte avec son propre compte
Then les favoris de l'un ne sont jamais visibles ni modifiables par l'autre
```

## 🛠️ Notes techniques

- Endpoints concernés : `GET /api/v1/galerie/favoris`, `POST /api/v1/galerie/:id/favoris`, `DELETE /api/v1/galerie/:id/favoris`
- Schemas Mongoose : nouvelle collection `galerie_favoris` (index unique `userId + photoId`)
- Composants Angular : `GalerieComponent` (vue polaroïd, section « Ma collection »)

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Un favori ne peut être posé/retiré que par son propriétaire, sur une photo de son périmètre |

## 🧪 Plan de tests

- [x] Tests unitaires backend : ajout/retrait, idempotence, refus hors périmètre
- [ ] Recette manuelle : synchronisation multi-appareil

## 📌 Notes
