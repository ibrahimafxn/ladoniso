---
id: US-PAR-02
titre: Super-admin supervision et création école
epic: EPIC-PAR
priorité: Haute
points: 13
statut: À démarrer
persona: PERSONA-07
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-02] Super-admin supervision et création école

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** superviser les écoles et créer une nouvelle école depuis un parcours guidé,
**Afin de** déployer Doniso sans intervention technique répétée.

## ✅ Critères d'acceptation

### Scénario 1 : Tableau de bord plateforme
```gherkin
Given je suis connecté comme super-admin
When j'arrive sur /supervision
Then je vois écoles totales, actives, en essai, suspendues, élèves, utilisateurs et alertes
```

### Scénario 2 : Création école
```gherkin
Given je clique sur Nouvelle école
When je valide les champs minimum
Then l'école, le compte directeur, les rôles par défaut et le lien d'activation sont créés
```

## 🛠️ Notes techniques

- Routes : `/super-admin/login`, `/supervision`, `/nouvelle-ecole`, `/supervision/ecoles/:id`.
- Journaliser toute action support.
