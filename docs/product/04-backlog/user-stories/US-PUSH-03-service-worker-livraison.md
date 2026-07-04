---
id: US-PUSH-03
titre: Service worker de livraison push
epic: EPIC-PUSH
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-08
created: 2026-06-07
---

# [US-PUSH-03] Service worker de livraison push

## Story

**En tant que** utilisateur Doniso,
**Je veux** recevoir une notification même si l'application n'est pas ouverte,
**Afin de** être informé rapidement d'un événement scolaire important.

## Critères d'acceptation

### Scénario 1 : Réception en arrière-plan
```gherkin
Given l'utilisateur est abonné aux notifications
And l'application Doniso est fermée
When le backend envoie un push valide
Then le service worker affiche une notification système
```

### Scénario 2 : Payload minimal
```gherkin
Given une absence est détectée
When le push est construit
Then le payload contient title, body, category, priority, eventId et deepLink
And il ne contient pas de donnée sensible complète
```

### Scénario 3 : Idempotence
```gherkin
Given un événement a déjà été notifié
When le backend rejoue le même eventId
Then Doniso évite les doublons visibles
```

## Dépendances

- Angular service worker.
- API subscriptions.
- Jobs d'envoi backend.

## Notes techniques

- Utiliser `ServiceWorkerRegistration.showNotification()`.
- Gérer `push`, `notificationclick`, `notificationclose`.
- Prévoir une icône école quand disponible, sinon Doniso.

## Plan de tests

- [ ] Unit service worker : parse payload valide/invalide.
- [ ] Intégration backend : envoi Web Push mocké.
- [ ] Test device Android : application fermée.
- [ ] Test device iOS PWA installée quand support disponible.
