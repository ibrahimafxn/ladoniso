---
id: US-PUSH-04
titre: Routage et comportement téléphone
epic: EPIC-PUSH
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-01
created: 2026-06-07
---

# [US-PUSH-04] Routage et comportement téléphone

## Story

**En tant que** parent ou enseignant,
**Je veux** qu'un appui sur une notification ouvre directement le bon écran,
**Afin de** traiter l'information sans chercher dans l'application.

## Critères d'acceptation

### Scénario 1 : Absence
```gherkin
Given je reçois une notification d'absence
When j'appuie dessus
Then Doniso s'ouvre sur le détail de l'enfant ou le tableau parent concerné
```

### Scénario 2 : Message
```gherkin
Given je reçois une notification de message ou vocal
When j'appuie dessus
Then Doniso ouvre la conversation correspondante
```

### Scénario 3 : Aide maison
```gherkin
Given un guide maison est publié
When le parent appuie sur la notification
Then Doniso ouvre l'espace Aide maison de l'enfant concerné
```

### Scénario 4 : Regroupement
```gherkin
Given plusieurs notifications non critiques arrivent rapidement
When elles appartiennent à la même catégorie
Then le téléphone les regroupe ou Doniso les remplace par un résumé
```

## Comportement téléphone attendu

- Titre court, lisible sur écran verrouillé.
- Body neutre et non stigmatisant.
- Tap = écran cible.
- Action secondaire uniquement si le support navigateur le permet.
- Badge PWA mis à jour si disponible.

## Plan de tests

- [ ] E2E : deep link parent.
- [ ] E2E : deep link enseignant.
- [ ] Device Android : notification groupée.
- [ ] Device iOS PWA : ouverture écran cible.
