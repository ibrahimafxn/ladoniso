---
id: US-JV-02
titre: Validation direction
epic: EPIC-JV
priorité: Moyenne
points: 3
statut: À démarrer
persona: PERSONA-03
created: 2026-05-27
---

# [US-JV-02] Validation direction

## 📝 Story

**En tant que** directeur,
**Je veux** valider les publications du journal de vie avant qu'elles soient visibles aux parents,
**Afin de** garantir la qualité éditoriale et la conformité (image, langage).

## ✅ Critères d'acceptation

### Scénario 1 : File de validation
```gherkin
Given des publications sont en attente
When j'accède à `/journal-de-vie/validation`
Then je vois la liste des publications "EN_ATTENTE_VALIDATION"
And je peux les ouvrir, voir l'aperçu parents
```

### Scénario 2 : Approbation
```gherkin
Given j'ouvre une publication en attente
When je clique sur "Valider"
Then la publication passe en statut "VALIDE"
And elle devient visible aux parents concernés
And l'enseignant reçoit une notification
```

### Scénario 3 : Rejet avec motif
```gherkin
Given j'ouvre une publication
When je clique sur "Rejeter" et saisis un motif
Then la publication passe en "REJETE" avec le motif
And l'enseignant reçoit une notification avec le motif
And il peut éditer + resoumettre
```

### Scénario 4 : Validation rapide en lot
```gherkin
Given plusieurs publications similaires (même classe, même activité)
When je sélectionne plusieurs et clique "Valider la sélection"
Then toutes sont validées en une seule action
```

## 🔗 Dépendances

- US-JV-01 (publication)

## 🛠️ Notes techniques

- Endpoint : `POST /journal-de-vie/:id/valider` et `/rejeter`
- RBAC : DIRECTEUR + ADMIN
- Audit log : qui valide quoi à quel moment

## 📊 NFR

| Mobile | Validation possible depuis téléphone direction |
| Charge | Validation de 50 publications en lot < 5s |
| Audit | 100% des actions journalisées |

## 🧪 Plan de tests

- [ ] Unit : transitions de statut
- [ ] Intégration : workflow validation/rejet
- [ ] E2E : DIRECTEUR école A ne valide pas école B
