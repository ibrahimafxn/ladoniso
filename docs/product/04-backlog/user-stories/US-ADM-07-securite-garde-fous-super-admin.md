---
id: US-ADM-07
titre: Sécurité & garde-fous super-admin (MFA, portail)
epic: EPIC-ADM
priorité: Critique
points: 5
statut: À démarrer
sprint: S6
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-07] Sécurité & garde-fous super-admin (MFA, portail)

## 📝 Story

**En tant que** responsable sécurité Doniso,
**Je veux** que l'accès super-admin soit fortement protégé et borné,
**Afin de** limiter le risque d'un compte « qui peut tout faire ».

## 🎯 Contexte & valeur

Un super-admin cross-tenant est la cible la plus sensible. Il faut : portail de connexion dédié (`/super-admin/login` existe), **MFA obligatoire**, RBAC strict sur toutes les routes admin, et des garde-fous métier (ne pas supprimer le dernier super-admin, confirmations fortes, rate-limiting).

## ✅ Critères d'acceptation

### Scénario 1 : MFA obligatoire
```gherkin
Given un compte super-admin
When il se connecte via le portail dédié
Then la MFA est exigée avant tout accès à la console
```

### Scénario 2 : Garde-fous métier
```gherkin
Given des actions à fort impact (suppression, rétrogradation, impersonation)
When je les déclenche
Then une confirmation forte est requise
And les invariants critiques sont protégés (ex. au moins un super-admin actif)
```

## 🔗 Dépendances

- [ ] `roles.guard`, `securite-mfa`, portail `access-portal`
- [ ] EPIC-SEC (RBAC, chiffrement, audit)

## 🛠️ Notes techniques

- Guards : `authGuard` + `rolesGuard` (`SUPER_ADMIN`) sur 100 % des routes `/api/v1/admin/**` et routes Angular console.
- MFA : réutiliser `securite-mfa` ; rate-limit sur endpoints sensibles.
- Invariants : refuser la suppression/rétrogradation du dernier `SUPER_ADMIN`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | MFA 100 %, RBAC 100 %, rate-limit, audit |
| Performance | Overhead auth < 100 ms |
| Accessibilité | WCAG 2.2 AA (MFA, confirmations) |
| Mobile | Portail responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : garde-fous invariants
- [ ] Sécurité/E2E : accès refusé sans MFA/rôle, matrice cross-tenant

## 📌 Notes
