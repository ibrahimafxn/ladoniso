---
id: US-GAL-01
titre: Vidéos courtes dans la galerie
epic: EPIC-GAL
priorité: Moyenne
points: 8
statut: Fait
sprint: —
persona: PERSONA-02
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-01] Vidéos courtes dans la galerie

## 📝 Story

**En tant qu'** enseignant ou directeur
**Je veux** pouvoir ajouter une courte vidéo dans un album de la galerie
**Afin de** partager un moment (spectacle, sortie) que la photo seule ne rend pas

## 🎯 Contexte & valeur

La galerie n'acceptait que jpeg/png/webp/gif. L'idée produit d'origine mentionnait explicitement « photos et vidéos » — c'était un manque réel plutôt qu'une nouveauté de confort.

## ✅ Critères d'acceptation

### Scénario 1 : upload vidéo valide
```gherkin
Given je suis ENSEIGNANT et j'ai les droits d'écriture sur un album
When j'ajoute un fichier vidéo (mp4/webm/quicktime) de moins de 80 Mo
Then la vidéo est stockée et apparaît dans l'album avec un lecteur natif
```

### Scénario 2 : fichier trop lourd ou format non supporté
```gherkin
Given je tente d'ajouter une vidéo de plus de 80 Mo, ou un format non supporté
When je lance l'upload
Then la requête est rejetée avec un message explicite, aucun fichier n'est stocké
```

## 🔗 Dépendances

- Aucune modification du modèle de cloisonnement (même scoping ecole/section que les photos).

## 🛠️ Notes techniques

- Endpoints concernés : `POST /api/v1/galerie` (mimetype étendu, plafond de taille différencié photo/vidéo)
- Schemas Mongoose : `GaleriePhoto.type` (`photo` | `video`), `GaleriePhoto.mimeType`
- Composants Angular : `GalerieComponent` (rendu `<video>` en grille/blog/polaroïd/saisons/lightbox)

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Taille max | 10 Mo (photo) / 80 Mo (vidéo) |
| Sécurité | Même RBAC que l'upload photo (ENSEIGNANT/DIRECTEUR/ADMIN), périmètre section vérifié |
| Mobile | `preload="metadata"` — pas de téléchargement complet en grille |

## 🧪 Plan de tests

- [x] Tests unitaires backend (`galerie.service.spec.ts`) : upload vidéo valide, rejet format/poids
- [ ] Recette manuelle : upload vidéo depuis mobile, lecture en grille et en lightbox

## 📌 Notes

Pas d'extraction de frame vidéo (nécessiterait `ffmpeg`, hors périmètre) — cf. section Risques de [[EPIC-GAL]].
