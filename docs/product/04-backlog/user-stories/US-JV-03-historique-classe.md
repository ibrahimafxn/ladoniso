---
id: US-JV-03
titre: Historique classe (vue parent)
epic: EPIC-JV
priorité: Basse
points: 3
statut: À démarrer
persona: PERSONA-01
created: 2026-05-27
---

# [US-JV-03] Historique classe (vue parent)

## 📝 Story

**En tant que** parent,
**Je veux** consulter l'historique des publications de la classe de mon enfant,
**Afin de** suivre la vie scolaire dans la durée.

## ✅ Critères d'acceptation

### Scénario 1 : Timeline parent
```gherkin
Given je suis parent avec enfant rattaché à une classe
When je vais sur `/journal-de-vie`
Then je vois la liste des publications validées de la classe (tri descendant par date)
And je ne vois que les publications VALIDE (pas brouillon/en attente)
```

### Scénario 2 : Filtres
```gherkin
Given je consulte l'historique
When j'applique un filtre "Mois = avril 2026"
Then la liste se restreint à ce mois
And je peux aussi filtrer par activité, enseignant, mot-clé
```

### Scénario 3 : Cloisonnement
```gherkin
Given je suis parent de l'élève X dans la classe A
When je consulte l'historique
Then je ne vois que les publications de la classe A
And je ne vois que les photos sur lesquelles le consentement est respecté
```

### Scénario 4 : Multi-enfants
```gherkin
Given j'ai plusieurs enfants dans différentes classes
When je consulte le journal
Then je vois un sélecteur d'enfant en haut de page
And la liste change selon l'enfant sélectionné
```

## 🔗 Dépendances

- US-JV-01, US-JV-02
- Vue parent existante `/journal-de-vie` (à étoffer)

## 🛠️ Notes techniques

- Endpoint : `GET /journal-de-vie/parent?enfantId=...&mois=...`
- Pagination cursor (infinite scroll)
- Page Angular existante à enrichir

## 📊 NFR

| Mobile-first | Critique (consultation principalement mobile) |
| Performance | Lazy-loading images |
| Sécurité | Filtre `enfantId` validé côté backend (parent guard) |

## 🧪 Plan de tests

- [ ] Unit : filtre des publications visibles
- [ ] E2E : parent A ne voit pas classe B
