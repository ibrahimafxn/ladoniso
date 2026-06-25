---
id: US-SEC-02
titre: Gestion fine des rôles
epic: EPIC-SEC
priorité: Haute
points: 8
statut: En recette
persona: ADMIN
created: 2026-05-27
---

# [US-SEC-02] Gestion fine des rôles

## 📝 Story

**En tant qu'**administrateur,
**Je veux** gérer finement les permissions et rôles,
**Afin de** sécuriser l'accès aux données sensibles et faire respecter le principe du moindre privilège.

## 🎯 État actuel

Le RBAC est déjà en place (rôles ADMIN / DIRECTEUR / ENSEIGNANT / ATSEM / PARENT / ELEVE / DREN / DGPE / DPS / DISI / MINISTRE). Cette story consolide et offre une **UI d'administration** + audit + délégation.

## ✅ Critères d'acceptation

### Scénario 1 : UI d'administration des rôles
```gherkin
Given je suis ADMIN
When j'ouvre `/admin/roles`
Then je vois la matrice utilisateurs × rôles
And je peux ajouter/retirer un rôle à un utilisateur
And toute modification est confirmée + journalisée
```

### Scénario 2 : Permissions effectives
```gherkin
Given un utilisateur a plusieurs rôles
When je consulte sa fiche admin
Then je vois la liste exhaustive de ses permissions effectives (résolu côté backend)
And je peux simuler un accès "comme si j'étais lui"
```

### Scénario 3 : Délégation temporaire
```gherkin
Given un directeur part en formation
When je délègue son rôle DIRECTEUR à un enseignant pour 7 jours
Then la délégation est active jusqu'à expiration
And l'utilisateur retrouve ses anciens rôles automatiquement
And l'audit log trace la délégation et son expiration
```

### Scénario 4 : Cloisonnement
```gherkin
Given je suis ADMIN école A
When je tente de gérer un utilisateur école B
Then l'opération est refusée (sauf SUPER_ADMIN)
And l'audit log enregistre la tentative
```

## 🔗 Dépendances

- Module Auth existant (SEC-09 blocklist déjà fait)
- Module audit logs existant

## 🛠️ Notes techniques

- Schema `User.roles[]` existant
- Nouveau schema `Delegation { fromUserId, toUserId, role, expiresAt }`
- UI Angular : nouvelle page admin
- Endpoints : `POST /admin/users/:id/roles`, `POST /admin/delegations`

## 📊 NFR

| Audit | 100% des changements de rôle journalisés |
| Sécu | Double authentification (MFA) obligatoire pour modifs |
| Performance | Résolution permissions < 50ms |

## 🧪 Plan de tests

- [ ] Unit : résolution permissions effectives
- [ ] Intégration : workflow délégation
- [ ] E2E : ADMIN école A ne modifie pas école B
- [ ] Pentest : tentatives d'escalade de privilèges
