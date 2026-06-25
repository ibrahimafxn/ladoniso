---
id: US-MOB-03
titre: Mode hors-ligne
epic: EPIC-MOB
priorité: Critique
points: 13
statut: À démarrer
persona: PERSONA-02
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-MOB-03] Mode hors-ligne

## 📝 Story

**En tant qu'**enseignant (en zone à faible réseau ou rural),
**Je veux** continuer à utiliser l'app sans connexion,
**Afin de** gérer les zones blanches sans perdre de données.

## 🎯 Contexte & valeur

R-002 (faible connectivité) est l'un des risques majeurs CI. Sans mode hors-ligne, l'adoption sera très limitée dans les zones rurales — précisément où le besoin est le plus fort.

## ⚠️ Découpe (5+5+3)

| Feature | Points |
|---------|--------|
| F1 — Cache local des données critiques (presences, classes, élèves) | 5 |
| F2 — Saisie offline + queue de synchronisation | 5 |
| F3 — Résolution conflits + indicateur visuel statut | 3 |

## ✅ Critères d'acceptation

### Scénario 1 : Indicateur de connexion
```gherkin
Given je consulte l'app
When la connexion est perdue
Then un badge "Hors ligne" apparaît en haut de l'écran
And toutes les fonctions disponibles offline sont accessibles
```

### Scénario 2 : Saisie présences offline
```gherkin
Given je suis hors ligne
When je fais l'appel
Then les présences sont enregistrées localement (IndexedDB)
And un compteur "X actions en attente de sync" est affiché
```

### Scénario 3 : Synchronisation automatique
```gherkin
Given je récupère la connexion
When elle est stable depuis 10 secondes
Then la queue se synchronise automatiquement en arrière-plan
And je reçois une confirmation "X actions synchronisées"
```

### Scénario 4 : Résolution de conflit
```gherkin
Given la même présence a été modifiée online par un autre enseignant et offline par moi
When la sync s'exécute
Then la version la plus récente (timestamp) gagne
And je suis notifié du conflit avec les deux versions
```

### Scénario 5 : Persistance
```gherkin
Given l'app est fermée hors ligne
When je la rouvre
Then mes données locales sont toujours là
And ma queue de sync est intacte
```

## 🔗 Dépendances

- US-MOB-01 (wrapper)
- US-MOB-02 (cas d'usage enseignant)
- Service Worker / IndexedDB côté frontend

## 🛠️ Notes techniques

- Stratégie : offline-first avec PouchDB ? ou IndexedDB manuel ?
- Sync : protocole CRDT / Last-Write-Wins avec timestamps ?
- Frontend : Angular Service Worker + IndexedDB wrapper (Dexie)
- Backend : endpoint batch idempotent `POST /presences/sync-batch`

## 📊 NFR

| Stockage local | ≤ 50 MB par utilisateur |
| Sync | < 30s pour 100 actions |
| Fiabilité | ≥ 98% de réussite sync |

## 🧪 Plan de tests

- [ ] Unit : queue & sync
- [ ] Intégration : sync batch backend
- [ ] E2E : mode avion → saisie → reconnexion → sync
- [ ] Recette terrain : 1 classe en zone rurale (sans réseau pendant 4h)
