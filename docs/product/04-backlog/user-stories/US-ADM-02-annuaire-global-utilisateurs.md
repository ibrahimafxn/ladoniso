---
id: US-ADM-02
titre: Annuaire global des utilisateurs
epic: EPIC-ADM
priorité: Haute
points: 8
statut: À démarrer
sprint: S6
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-02] Annuaire global des utilisateurs

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** un annuaire de tous les utilisateurs, toutes écoles confondues,
**Afin de** retrouver et inspecter n'importe quel compte sans requête base.

## 🎯 Contexte & valeur

Le module admin sait compter les utilisateurs mais pas les **lister ni les rechercher** de façon transverse. Un support efficace exige de filtrer par école, rôle, statut (actif/inactif), et de retrouver un compte par email/nom en < 1 s.

## ✅ Critères d'acceptation

### Scénario 1 : Recherche et filtres
```gherkin
Given je suis super-admin sur l'annuaire utilisateurs
When je filtre par école et par rôle
And je saisis une portion d'email
Then la liste paginée se met à jour avec les comptes correspondants
And chaque ligne montre école, rôle(s), statut du compte, dernière connexion
```

### Scénario 2 : Fiche utilisateur
```gherkin
Given un utilisateur dans la liste
When je l'ouvre
Then je vois son école, ses rôles, l'état du compte et l'historique d'actions support le concernant
```

## 🔗 Dépendances

- [ ] US-ADM-03 (actions cycle de vie depuis la fiche)
- [ ] US-ADM-06 (historique support)

## 🛠️ Notes techniques

- Endpoints : `GET /api/v1/admin/utilisateurs?ecoleId=&role=&statut=&q=&page=` (pagination serveur).
- Ne jamais renvoyer de secret (hash MDP, tokens) — projection stricte.
- Schemas : `User`. Composant : `UsersAdminComponent` (nouvelle route `/supervision/utilisateurs`).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 800 ms sur 10k comptes (index `ecoleId`, `roles`) |
| Sécurité | RBAC `SUPER_ADMIN`, projection sans secrets, journalisation des consultations sensibles |
| Accessibilité | WCAG 2.2 AA (tableau navigable clavier) |
| Mobile | Liste condensée ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : filtres + pagination + projection sans secrets
- [ ] E2E : cross-tenant (super-admin voit toutes écoles ; accès refusé sinon)

## 📌 Notes
