---
id: US-ADM-04
titre: Cycle de vie établissement (assistant + statuts)
epic: EPIC-ADM
priorité: Haute
points: 8
statut: En cours
sprint: S6
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-04] Cycle de vie établissement (assistant + statuts)

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** créer une école via un assistant et piloter son statut (essai, active, suspendue, archivée),
**Afin de** gérer tout le cycle commercial et opérationnel des établissements.

## 🎯 Contexte & valeur

La création d'école et l'activation/suspension existent déjà (`/nouvelle-ecole`, `PATCH /schools/:id/activer|suspendre`). Cette story les **consolide dans la console** : assistant guidé, statuts explicites, gestion des essais (trial) et de l'archivage, avec cohérence référentiel territorial (IEPP/DRENA).

## ✅ Critères d'acceptation

### Scénario 1 : Assistant de création
```gherkin
Given je clique sur « Nouvelle école »
When je renseigne identité, localisation, type et email direction
Then l'école, le compte direction, les rôles par défaut et le lien d'activation sont créés
And l'école apparaît immédiatement dans la supervision
```

### Scénario 2 : Transitions de statut
```gherkin
Given une école en essai
When je l'active, la suspends ou l'archive
Then le statut et les accès associés sont mis à jour de façon cohérente
And la transition est journalisée
```

## 🔗 Dépendances

- [ ] US-PAR-02 (base supervision & création école — déjà en cours)
- [ ] Référentiel territorial (`US-GOV-01`), garde-fous (US-ADM-07)

## 🛠️ Notes techniques

- Endpoints : `POST /api/v1/schools`, `PATCH /schools/:id/activer|suspendre` (+ archiver à ajouter).
- Composants : `NouvelleEcoleComponent`, `SchoolDetailComponent`.
- Cohérence `codeIepp`/`regionDrena` dérivés de `ieppId`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Création < 2 s |
| Sécurité | RBAC `SUPER_ADMIN`, audit des transitions |
| Accessibilité | WCAG 2.2 AA (assistant multi-étapes) |
| Mobile | Assistant utilisable ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : création + transitions de statut
- [ ] E2E : provisioning complet (école + direction + activation)

## 📌 Notes
