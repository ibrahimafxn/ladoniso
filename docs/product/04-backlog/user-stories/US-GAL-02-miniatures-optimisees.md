---
id: US-GAL-02
titre: Miniatures optimisées
epic: EPIC-GAL
priorité: Moyenne
points: 5
statut: Fait
sprint: —
persona: PERSONA-01
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-02] Miniatures optimisées

## 📝 Story

**En tant que** parent consultant la galerie depuis son téléphone
**Je veux** que les grilles de photos chargent des vignettes légères plutôt que l'image pleine résolution
**Afin de** limiter ma consommation de data mobile

## 🎯 Contexte & valeur

Chaque vignette de grille chargeait l'image originale via URL signée. Dans un contexte où la donnée mobile a un coût réel pour les familles ([[mobile-first-modules-utilisateurs]], [[ladoniso-ecole-malienne]]), c'est le levier le plus direct pour réduire la facture data.

## ✅ Critères d'acceptation

### Scénario 1 : upload d'une photo
```gherkin
Given j'ajoute une photo à un album
When l'upload se termine
Then une miniature compressée (largeur ~480px, WebP) est générée et stockée à côté de l'original
```

### Scénario 2 : affichage
```gherkin
Given une photo a une miniature disponible
When elle s'affiche dans la grille, le blog ou le mur polaroïd
Then c'est la miniature qui est chargée, pas l'original
And le lightbox (plein écran) charge toujours l'image originale
```

## 🛠️ Notes techniques

- Endpoints concernés : `GET /api/v1/galerie` (retourne désormais `thumbnailUrl` en plus de `url`)
- Schemas Mongoose : `GaleriePhoto.thumbnailPath`
- Dépendance technique ajoutée : `sharp`
- Composants Angular : toutes les vues de `GalerieComponent` sauf le lightbox utilisent `thumbnailUrl ?? url`

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Poids miniature | < 60 Ko en moyenne |
| Compatibilité | Fallback sur l'original si la génération échoue (ne bloque jamais l'upload) |

## 🧪 Plan de tests

- [x] Tests unitaires backend : génération de miniature, fallback si `sharp` échoue
- [ ] Recette manuelle : mesure du poids réseau grille avant/après sur un compte parent

## 📌 Notes

Les vidéos n'ont pas de miniature dédiée dans cette itération — cf. [[US-GAL-01]].
