---
id: US-EXT-03
titre: Tableau de bord extra-scolaire établissement
epic: EPIC-EXT
priorité: Moyenne
points: 3
statut: En cours
persona: PERSONA-03
created: 2026-07-30
---

# [US-EXT-03] Tableau de bord extra-scolaire établissement

## Story

**En tant que** directeur,
**Je veux** voir les compteurs des activités extra-scolaires,
**Afin de** piloter l'offre et anticiper les activités saturées.

## Critères d'acceptation

```gherkin
Given je consulte le module extra-scolaire
When les données sont chargées
Then je vois le nombre d'activités, d'inscrits, d'élèves en attente et le taux de remplissage
```

## Notes techniques

- Backend : `GET /api/v1/extra-scolaire/dashboard`.
- Les agrégats sont calculés uniquement sur le périmètre établissement.
