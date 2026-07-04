---
id: US-UX-06
titre: Découpage ITCSS de styles.scss
epic: EPIC-UX
priorité: Moyenne
points: 13
statut: À démarrer
persona: PERSONA-03
created: 2026-06-07
updated: 2026-06-25
---

# [US-UX-06] Découpage ITCSS de styles.scss

## Story

**En tant que** mainteneur frontend,
**Je veux** découper le SCSS global en couches lisibles,
**Afin de** réduire les régressions visuelles et maîtriser la dette CSS.

## Critères d'acceptation

- `styles.scss` est découpé en couches settings, tools, generic, elements, objects, components et utilities.
- Chaque couche a un budget de taille documenté.
- Les imports restent déterministes.
