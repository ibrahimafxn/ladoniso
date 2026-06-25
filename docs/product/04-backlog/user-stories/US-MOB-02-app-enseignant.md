---
id: US-MOB-02
titre: App enseignant native
epic: EPIC-MOB
priorité: Moyenne
points: 8
statut: À démarrer
persona: PERSONA-02
created: 2026-05-27
---

# [US-MOB-02] App enseignant native

## 📝 Story

**En tant qu'**enseignant,
**Je veux** saisir mes données en mobilité depuis une app native,
**Afin de** gagner du temps (appel, journal de vie, messages parents) en classe ou en sortie.

## ✅ Critères d'acceptation

### Scénario 1 : Installation et auth
```gherkin
Given je suis enseignant
When j'installe l'app et me connecte
Then je vois le dashboard enseignant adapté mobile
And mes classes apparaissent en premier
```

### Scénario 2 : Appel rapide
```gherkin
Given je suis dans ma classe
When j'ouvre "Appel du jour"
Then je peux marquer les présences en un swipe
And la latence par marquage est < 200ms
```

### Scénario 3 : Journal de vie en mobilité
```gherkin
Given je suis en sortie scolaire
When je prends une photo via l'app
Then je peux la lier directement à une activité de journal de vie
And la publication suit le workflow validation (US-JV-02)
```

### Scénario 4 : QR scan intégré
```gherkin
Given US-PR-01 est livré
When je suis dans l'app
Then la fonction scan QR est accessible en un seul tap depuis l'accueil
```

## 🔗 Dépendances

- US-MOB-01 (architecture wrapper partagée)
- US-PR-01 (scan QR)
- US-JV-01 (publication)

## 🛠️ Notes techniques

- Même app que MOB-01 ou app séparée ? **Décision** : même app, vue conditionnelle selon rôle (utiliser auth.hasRole)
- Caméra : Capacitor Camera plugin
- Permissions natives : caméra, notifications, stockage

## 📊 NFR

| Performance | Saisie présence < 200ms par tap |
| Mobile | Optimisé tablette aussi |

## 🧪 Plan de tests

- [ ] E2E : appel sur 30 élèves
- [ ] Recette : 5 enseignants pilotes
