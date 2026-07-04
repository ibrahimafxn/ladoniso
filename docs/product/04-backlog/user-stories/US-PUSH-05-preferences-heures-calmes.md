---
id: US-PUSH-05
titre: Préférences et heures calmes
epic: EPIC-PUSH
priorité: Moyenne
points: 5
statut: En cours
persona: PERSONA-01
created: 2026-06-07
---

# [US-PUSH-05] Préférences et heures calmes

## Story

**En tant que** utilisateur Doniso,
**Je veux** choisir les catégories de notifications et mes heures calmes,
**Afin de** rester informé sans subir trop d'interruptions.

## Critères d'acceptation

### Scénario 1 : Catégories
```gherkin
Given je vais dans mes préférences
When je désactive "messages généraux"
Then je ne reçois plus de push pour cette catégorie
And les alertes critiques restent expliquées séparément
```

### Scénario 2 : Heures calmes
```gherkin
Given j'ai configuré 21h00-06h00 comme heures calmes
When un événement non critique arrive à 22h00
Then Doniso retarde ou regroupe la notification
```

### Scénario 3 : Urgence
```gherkin
Given une alerte urgente école est envoyée
When elle arrive pendant les heures calmes
Then Doniso peut notifier si la catégorie urgente est autorisée
And l'envoi est journalisé
```

## Catégories initiales

- Absences et retards.
- Messages école.
- Messages vocaux.
- Aide maison.
- Paiements.
- Urgences école.
- Informations générales.

## Plan de tests

- [ ] Unit backend : filtrage par catégorie.
- [ ] Unit backend : heures calmes.
- [ ] Frontend : écran préférences mobile-first.
- [ ] UAT : compréhension parent.
