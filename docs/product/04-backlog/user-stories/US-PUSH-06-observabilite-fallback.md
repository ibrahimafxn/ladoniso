---
id: US-PUSH-06
titre: Observabilité et fallback multicanal
epic: EPIC-PUSH
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-08
created: 2026-06-07
---

# [US-PUSH-06] Observabilité et fallback multicanal

## Story

**En tant que** direction ou équipe technique,
**Je veux** suivre les push envoyés, échoués et relayés par un fallback,
**Afin de** garantir que les informations critiques atteignent les familles.

## Critères d'acceptation

### Scénario 1 : Journal d'envoi
```gherkin
Given un push est envoyé
When le backend traite la notification
Then un log contient eventId, userId, ecoleId, catégorie, priorité, statut et provider
```

### Scénario 2 : Token invalide
```gherkin
Given le provider indique qu'une subscription est invalide
When le job reçoit l'erreur
Then Doniso désactive la subscription
And le prochain envoi ne la réutilise pas
```

### Scénario 3 : Fallback
```gherkin
Given une absence critique n'est pas notifiable par push
When le parent a accepté le SMS
Then Doniso déclenche un fallback SMS ou in-app selon la politique école
And l'escalade est visible dans le journal
```

## Indicateurs à suivre

- Nombre de subscriptions actives.
- Taux opt-in par école.
- Push envoyés, affichés, cliqués.
- Échecs par navigateur/appareil.
- Fallback SMS déclenchés.
- Top catégories désactivées.

## Plan de tests

- [ ] Unit backend : log succès/échec.
- [ ] Unit backend : purge endpoint invalide.
- [ ] Intégration : fallback SMS mocké.
- [ ] Dashboard : métriques par école.
