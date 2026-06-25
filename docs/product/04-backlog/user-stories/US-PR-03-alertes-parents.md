---
id: US-PR-03
titre: Alertes parents (absences)
epic: EPIC-PR
priorité: Critique
points: 13
statut: À démarrer
persona: PERSONA-01
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-PR-03] Alertes parents (absences)

## 📝 Story

**En tant que** parent,
**Je veux** être notifié immédiatement en cas d'absence de mon enfant,
**Afin d'**assurer la sécurité (savoir où est mon enfant) et réagir rapidement.

## 🎯 Contexte & valeur

C'est l'un des cas d'usage les plus mis en avant par les parents (qualitatif terrain). Pour beaucoup, c'est la fonction qui justifie l'usage de la plateforme à elle seule. Critique côté lutte contre l'absentéisme MENET-FP.

## ✅ Critères d'acceptation

### Scénario 1 : Notification dans la minute
```gherkin
Given mon enfant est marqué absent par l'enseignant
When la saisie est validée
Then je reçois une notification (push + SMS + in-app) dans les 60 secondes
And le message contient : nom enfant, date, session (matin/après-midi), classe
```

### Scénario 2 : Canaux multiples avec fallback
```gherkin
Given le push mobile n'est pas livré (offline)
When le système détecte l'échec dans les 5 minutes
Then un SMS est envoyé via l'opérateur (Orange/MTN/Moov)
And l'email est aussi envoyé en parallèle
```

### Scénario 3 : Préférences utilisateur
```gherkin
Given je suis dans mes préférences notification
When je désactive le canal SMS pour les absences
Then je ne reçois plus que push + email
And le canal SMS est effectivement désactivé côté backend
```

### Scénario 4 : Justification d'absence
```gherkin
Given j'ai reçu une notification d'absence
When je clique sur "Justifier l'absence"
Then je peux saisir un motif + joindre un document (certificat)
And l'enseignant + direction reçoivent la justification
```

### Scénario 5 : Anti-spam (regroupement)
```gherkin
Given mon enfant est absent matin ET après-midi
When les deux absences sont saisies en moins de 4h d'intervalle
Then je reçois une seule notification regroupée (pas deux)
```

## 🔗 Dépendances

- Module Notifications (existant)
- Passerelle SMS opérateurs CI (US-CI-08)
- Consentement parents pour SMS / Push (à valider)

## 🛠️ Notes techniques

- Module `notifications/` (existant) à étoffer avec canal SMS
- Worker async (BullMQ ?) pour découpler la saisie présence de l'envoi
- Stockage préférences utilisateur : `user.notificationPrefs`
- Templates multilingues FR / langues locales (Dioula, Baoulé… — à valider)

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Latence | < 60s p95, < 180s p99 |
| Délivrabilité | ≥ 95% SMS, ≥ 90% push |
| Coût SMS | Suivi mensuel, alerte si > seuil |
| RGPD | Opt-out facile, log conservation 12 mois |

## 🧪 Plan de tests

- [ ] Unit : routage canal selon préférences
- [ ] Intégration : envoi SMS via mock provider
- [ ] E2E : flow complet absence → notification reçue
- [ ] Charge : 1 000 absences simultanées
- [ ] Recette : avec 5 familles pilotes

## 📌 Notes

À découper : (1) push, (2) SMS, (3) email, (4) justification, (5) préférences.
