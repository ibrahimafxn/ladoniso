---
id: US-EXT-02
titre: Inscrire les élèves aux activités extra-scolaires
epic: EPIC-EXT
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-03
created: 2026-07-30
---

# [US-EXT-02] Inscrire les élèves aux activités extra-scolaires

## Story

**En tant que** directeur,
**Je veux** inscrire ou retirer des élèves d'une activité,
**Afin de** suivre les effectifs réels par activité.

## Critères d'acceptation

```gherkin
Given une activité active et un élève actif de mon établissement
When j'inscris l'élève à l'activité
Then une inscription active est créée
And l'élève ne peut pas être inscrit deux fois à la même activité
```

```gherkin
Given la capacité maximale est atteinte
When j'inscris un nouvel élève
Then l'élève est placé en liste d'attente
```

```gherkin
Given je retire un élève inscrit
When une place se libère
Then le premier élève en liste d'attente est promu inscrit
```

## Notes techniques

- Backend : `POST/DELETE /api/v1/extra-scolaire/activites/:id/inscriptions`.
- Vérification obligatoire : activité et élève doivent partager le même `ecoleId`.
