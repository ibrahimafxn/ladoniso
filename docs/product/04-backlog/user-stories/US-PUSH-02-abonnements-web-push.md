---
id: US-PUSH-02
titre: Abonnements Web Push et registre appareils
epic: EPIC-PUSH
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-08
created: 2026-06-07
---

# [US-PUSH-02] Abonnements Web Push et registre appareils

## Story

**En tant que** plateforme Doniso,
**Je veux** enregistrer les abonnements push par utilisateur, école, appareil et navigateur,
**Afin de** envoyer des notifications fiables et purger les appareils invalides.

## Critères d'acceptation

### Scénario 1 : Enregistrement
```gherkin
Given un utilisateur a accepté les notifications
When le frontend obtient une subscription Web Push
Then le backend l'enregistre avec userId, ecoleId, endpoint, p256dh, auth, deviceLabel et userAgent
And la subscription est rattachée au tenant école
```

### Scénario 2 : Mise à jour
```gherkin
Given une subscription existe déjà pour le même endpoint
When l'utilisateur se reconnecte
Then Doniso met à jour les métadonnées sans créer de doublon
```

### Scénario 3 : Désabonnement
```gherkin
Given je désactive les notifications
When le frontend appelle l'API de désabonnement
Then le backend désactive la subscription
And aucun push n'est envoyé vers cet endpoint
```

## Dépendances

- Clés VAPID.
- Modèle MongoDB `PushSubscription`.
- TenantGuard.

## Notes techniques

- Endpoints proposés : `POST /api/v1/push/subscriptions`, `DELETE /api/v1/push/subscriptions/:id`, `GET /api/v1/push/me`.
- Ne jamais stocker de payload sensible dans la subscription.
- Index unique recommandé : `endpoint`.

## Plan de tests

- [ ] Unit backend : création subscription.
- [ ] Unit backend : update idempotent.
- [ ] Unit backend : cloisonnement tenant.
- [ ] E2E API : désabonnement.
