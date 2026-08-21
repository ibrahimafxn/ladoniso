---
id: US-GAL-03
titre: Notification push nouvel album
epic: EPIC-GAL
priorité: Moyenne
points: 5
statut: Fait
sprint: —
persona: PERSONA-01
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-03] Notification push nouvel album

## 📝 Story

**En tant que** parent
**Je veux** être notifié quand l'école publie de nouvelles photos concernant la classe de mon enfant
**Afin de** ne pas avoir à ouvrir l'application « au cas où »

## 🎯 Contexte & valeur

Recrée l'effet d'engagement recherché par l'idée initiale de « blog interactif », sans ouvrir aucune interaction sociale entre parents : c'est une notification école → parent, pas un fil social.

## ✅ Critères d'acceptation

### Scénario 1 : publication dans une section
```gherkin
Given un enseignant ajoute une photo dans l'album d'une section
When l'upload réussit
Then chaque parent ayant un enfant actif dans cette section reçoit une notification (push si abonné, in-app sinon)
And la notification pointe vers /galerie
```

### Scénario 2 : plusieurs photos le même jour
```gherkin
Given un enseignant ajoute 10 photos dans le même album le même jour
When chaque upload se termine
Then un seul parent ne reçoit qu'UNE notification pour cet album ce jour-là (pas 10)
```

### Scénario 3 : préférences de notification
```gherkin
Given un parent a désactivé les notifications "photo" dans ses réglages
When une nouvelle photo est publiée
Then aucune notification ne lui est envoyée
```

## 🛠️ Notes techniques

- `TypeNotification.PHOTO_GALERIE_AJOUTEE` (nouveau, catégorie de préférence `photo`, deep link `/galerie`)
- `NotificationBusinessEventType.GALERIE_PUBLICATION` dans `NotificationRulesService`
- Déduplication via `dedupeKey = galerie:{ecoleId}:{album}:{YYYY-MM-DD}:{parentId}`
- Résolution des destinataires : parents des élèves actifs de la section (ou de toute l'école si album sans section), même logique que `AgendaService.resolveConcernedParentIds`

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Non-régression | Échec d'envoi de notification ne bloque jamais l'upload (best-effort, logué) |
| Anti-spam | 1 notification / parent / album / jour maximum |

## 🧪 Plan de tests

- [x] Tests unitaires backend : déduplication même jour, respect des préférences utilisateur
- [ ] Recette manuelle : réception effective d'une notification web push

## 📌 Notes
