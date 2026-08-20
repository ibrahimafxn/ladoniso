---
id: US-EXT-01
titre: Créer et maintenir une activité extra-scolaire
epic: EPIC-EXT
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-03
created: 2026-07-30
---

# [US-EXT-01] Créer et maintenir une activité extra-scolaire

## Story

**En tant que** directeur,
**Je veux** créer et modifier les activités extra-scolaires de mon établissement,
**Afin de** proposer une offre claire aux familles et à l'administration.

## Critères d'acceptation

```gherkin
Given je suis directeur ou admin d'une école
When je crée une activité avec nom, catégorie, horaires, lieu, encadrant et capacité
Then l'activité est rattachée uniquement à mon établissement
And elle apparaît dans la liste extra-scolaire de mon école
```

```gherkin
Given une activité existe
When je la modifie ou l'archive
Then les changements ne s'appliquent qu'à mon établissement
And les autres écoles ne voient aucune donnée de cette activité
```

## Notes techniques

- Backend : `POST/PATCH/DELETE /api/v1/extra-scolaire/activites`.
- Frontend : route établissement `/:schoolSlug/logiciel/extra-scolaire`.
- Archivage logique par statut `archivee`.
