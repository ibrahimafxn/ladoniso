---
id: US-PAR-08
titre: Support audit et cloisonnement des parcours
epic: EPIC-PAR
priorité: Haute
points: 8
statut: À démarrer
persona: PERSONA-08
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-08] Support audit et cloisonnement des parcours

## 📝 Story

**En tant que** responsable sécurité ou support,
**Je veux** que les interventions et accès sensibles soient journalisés,
**Afin de** protéger les données des écoles et rassurer les clients.

## ✅ Critères d'acceptation

### Scénario 1 : Connexion support
```gherkin
Given un super-admin assiste une école
When une action support est réalisée
Then une trace d'audit horodatée est créée
And l'école peut savoir qu'une intervention a eu lieu
```

### Scénario 2 : Cloisonnement
```gherkin
Given deux écoles utilisent Doniso
When un utilisateur consulte ses données
Then aucune donnée d'une autre école n'est visible
```

## 🛠️ Notes techniques

- Réutiliser les logs d'audit existants.
- Renforcer les tests cross-tenant et RBAC.
