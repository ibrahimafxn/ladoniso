---
id: US-MOB-01
titre: App parent native
epic: EPIC-MOB
priorité: Haute
points: 13
statut: À démarrer
persona: PERSONA-01
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-MOB-01] App parent native

## 📝 Story

**En tant que** parent,
**Je veux** accéder à Doniso depuis une app native sur mon téléphone,
**Afin de** suivre mon enfant facilement (icône sur écran d'accueil, notifications push fiables).

## ⚠️ Découpe (5+5+3)

| Feature | Points |
|---------|--------|
| F1 — Wrapper Capacitor de la PWA existante | 5 |
| F2 — Notifications push natives (FCM + APNs) | 5 |
| F3 — Publication sur stores (Google Play + App Store) | 3 |

## ✅ Critères d'acceptation

### Scénario 1 : Installation depuis le store
```gherkin
Given je suis parent
When je cherche "Doniso" sur Google Play / App Store
Then je trouve l'app officielle (icône, captures, description)
And je peux l'installer en un clic
```

### Scénario 2 : Onboarding
```gherkin
Given j'ouvre l'app pour la première fois
When je saisis mon email + mot de passe
Then je suis connecté et je vois le dashboard parent
And l'app est mémorisée (pas de reconnexion à chaque ouverture)
```

### Scénario 3 : Notifications push natives
```gherkin
Given une absence est saisie pour mon enfant
When le backend déclenche une notification
Then je la reçois via FCM (Android) ou APNs (iOS) en < 60s
And cliquer dessus ouvre l'app sur la fiche concernée (deep link)
```

### Scénario 4 : Performance
```gherkin
Given l'app est ouverte
When je navigue
Then les transitions sont fluides (60 fps)
And le démarrage est < 3s sur un téléphone d'entrée de gamme (Android 8+)
```

## 🔗 Dépendances

- PWA stable (déjà OK)
- Comptes développeurs (Apple 99 USD/an, Google 25 USD one-shot)
- Certificat iOS + signing key Android

## 🛠️ Notes techniques

- Wrapper : Capacitor (recommandé — partage maximal du code PWA)
- Push : FCM + APNs via Capacitor Push plugin
- Deep links : `donisoapp://...`
- CI/CD mobile : EAS / Fastlane

## 📊 NFR

| Démarrage | < 3s sur Android 8 |
| Stores | Note ≥ 4.2 |
| Plantages | < 0.5% sessions |
| Tailles | < 30 MB |

## 🧪 Plan de tests

- [ ] Unit : pas pertinent (wrapper)
- [ ] E2E : flow critique sur device réel
- [ ] Tests sur ≥ 5 modèles Android + 3 iPhone
- [ ] Recette : 10 parents pilotes
