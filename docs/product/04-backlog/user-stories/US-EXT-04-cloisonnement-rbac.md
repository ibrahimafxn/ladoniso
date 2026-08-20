---
id: US-EXT-04
titre: Cloisonnement et accès admin/directeur
epic: EPIC-EXT
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-03
created: 2026-07-30
---

# [US-EXT-04] Cloisonnement et accès admin/directeur

## Story

**En tant que** responsable d'établissement,
**Je veux** que les activités extra-scolaires soient strictement isolées par école,
**Afin de** protéger les données des élèves et l'organisation interne.

## Critères d'acceptation

```gherkin
Given je suis parent, enseignant, ATSEM ou surveillant
When j'accède au module extra-scolaire
Then l'accès est refusé
```

```gherkin
Given une activité appartient à une autre école
When je tente de la lire, modifier ou utiliser pour inscrire un élève
Then l'API refuse l'opération
```

## Notes techniques

- Routes protégées par `JwtAuthGuard`, `RolesGuard` et `TenantGuard`.
- Vérification service via `ecoleId` issu du JWT.
- Les routes par `:id` doivent appeler une vérification de propriété explicite.
