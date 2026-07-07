---
id: US-ADM-03
titre: Cycle de vie utilisateur cross-tenant
epic: EPIC-ADM
priorité: Haute
points: 13
statut: À démarrer
sprint: S7
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-03] Cycle de vie utilisateur cross-tenant

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** créer, inviter et administrer n'importe quel utilisateur de n'importe quelle école,
**Afin de** dépanner et provisionner sans intervention technique ni accès base.

## 🎯 Contexte & valeur

C'est le cœur du « super-admin qui peut tout faire » côté comptes : créer un compte (direction, enseignant, ATSEM, parent), réinitialiser un mot de passe, activer/désactiver, (re)assigner des rôles, renvoyer un lien d'activation — sur l'école cible. Chaque action est **sensible** et doit être **tracée**.

## ✅ Critères d'acceptation

### Scénario 1 : Créer / inviter un utilisateur
```gherkin
Given je suis super-admin sur la fiche d'une école
When je crée un utilisateur avec email, rôle(s) et nom
Then le compte est créé rattaché à l'école, avec lien d'activation
And l'action est journalisée (auteur, cible, école, horodatage)
```

### Scénario 2 : Réinitialiser / (dé)activer / changer de rôle
```gherkin
Given un utilisateur existant
When je réinitialise son mot de passe ou je change son statut/rôle
Then l'opération respecte la politique MDP et le RBAC
And un enregistrement d'audit est créé et consultable
```

## 🔗 Dépendances

- [ ] US-ADM-02 (annuaire, point d'entrée des actions)
- [ ] US-ADM-06 (audit), US-ADM-07 (garde-fous)
- [ ] Politique MDP (`docs/SECURITE_HASHING_MDP.md`), gestion des rôles (`US-SEC-02`)

## 🛠️ Notes techniques

- Endpoints : `POST /api/v1/admin/utilisateurs`, `PATCH /api/v1/admin/utilisateurs/:id` (statut/rôles), `POST /api/v1/admin/utilisateurs/:id/reset-mdp`, `POST /api/v1/admin/utilisateurs/:id/renvoyer-activation`.
- Réutiliser `AuthService`/provisioning existant (création directeur lors de la création d'école) plutôt que dupliquer.
- Garde-fous : interdiction de s'auto-rétrograder / supprimer le dernier super-admin ; confirmation forte.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 1 s par action |
| Sécurité | RBAC `SUPER_ADMIN`, MFA requis, politique MDP, audit 100 % |
| Accessibilité | WCAG 2.2 AA (formulaires, confirmations) |
| Mobile | Formulaires exploitables ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : création, reset, changement rôle/statut, garde-fous
- [ ] Intégration : lien d'activation, hash MDP
- [ ] E2E : cross-tenant + audit systématique

## 📌 Notes
