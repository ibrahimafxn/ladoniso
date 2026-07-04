---
id: ADR-003
titre: Authentification JWT native plutôt que Keycloak
date: 2026-04-12
statut: Accepted
décideurs: [CdP, Lead Dev, RSSI]
consultés: [OPS Lead]
informés: [Équipe]
---

# ADR-003 — Authentification JWT native

## Contexte

Donisô doit gérer l'authentification de plusieurs millions d'utilisateurs à terme, avec :
- 11 rôles RBAC fins
- MFA TOTP obligatoire pour rôles sensibles
- Multi-tenant (`ecoleId` dans le token)
- Auth machine pour API SIGE
- Souveraineté CI (hébergement local)
- Budget limité

Trois options ont été évaluées pour la couche d'authentification.

## Options envisagées

### Option 1 : JWT natif NestJS (`@nestjs/jwt` + `passport-jwt`)
- ✅ Simple, sous contrôle total.
- ✅ Pas de service externe à opérer.
- ✅ Refresh tokens stockés Redis (révocables).
- ✅ TenantGuard + RbacGuard alignés.
- ❌ À développer en interne (MFA, rotation, révocation…).
- ❌ Pas de SSO standard out-of-the-box (SAML/OIDC).

### Option 2 : Keycloak (self-hosted)
- ✅ SSO standard, OIDC, SAML supportés.
- ✅ UI admin riche (réalmes, mappings, fédérations).
- ✅ MFA, rotation, audit, sessions inclus.
- ❌ Service JVM lourd à opérer (RAM, JVM tuning).
- ❌ Multi-tenant `ecoleId` à intégrer via custom mappers (complexe).
- ❌ Courbe d'apprentissage équipe (admin Keycloak ≠ admin NestJS).
- ❌ Surface d'attaque supplémentaire.

### Option 3 : Auth0 / Cognito (SaaS)
- ✅ Tout inclus, robuste.
- ❌ ⚠️ **Données auth hors CI** — incompatible souveraineté (R-001 ARTCI).
- ❌ Coût croissant à l'échelle (par MAU).
- ❌ Lock-in fournisseur.

## Décision

> **Option 1 retenue** : JWT natif (NestJS + Passport + Redis pour refresh tokens), MFA TOTP RFC 6238 développé en interne.

## Justification

- La **souveraineté** des données auth (Loi 2013-450) impose un hébergement CI — exclut les SaaS.
- Keycloak est puissant mais surdimensionné pour notre cas : nous n'avons pas besoin de SAML, de fédération SSO d'identités externes, ni de réalmes multi-niveaux.
- Nos rôles RBAC sont gérés au niveau métier (collection `users.roles[]` MongoDB) — pas besoin de mapper Keycloak.
- La complexité d'opérer un Keycloak (JVM, performance, backups dédiés) n'est pas justifiée face à du JWT natif maîtrisé.
- En cas de besoin futur de SSO (ex: connexion via compte CI Pass national), une **couche OIDC** pourra être ajoutée devant le système actuel sans refonte.

## Conséquences

### Positives
- Stack homogène TypeScript (pas d'opérateur Keycloak / JVM).
- Performance contrôlée (JWT stateless + refresh Redis).
- TenantGuard + RbacGuard cohérents avec le reste de l'archi.
- Audit log natif intégré.

### Négatives / Trade-offs acceptés
- Implémentation interne MFA TOTP (test rigoureux requis).
- Pas de SSO out-of-the-box (à ajouter si besoin futur).
- Rotation / révocation tokens : à coder explicitement.

## Plan de mitigation

- **Bibliothèques éprouvées** : `@nestjs/jwt`, `passport-jwt`, `otplib` (TOTP RFC 6238 standard).
- **Tests sécurité dédiés** : matrice auth (cf. [CAS_DE_TESTS](../../08-qualite-tests/CAS_DE_TESTS.md) §2 TC-AUTH).
- **Audit annuel** par tiers (test intrusion auth).
- **Rotation secrets** annuelle (`JWT_SECRET`, `JWT_REFRESH_SECRET`) — voir [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md).
- **Refresh tokens Redis** : révocation immédiate possible (logout, départ agent, incident).

## Métriques de succès

- 0 incident d'authentification en production.
- 100% routes school-scope passent par TenantGuard.
- MFA obligatoire respecté pour ADMIN/DIRECTEUR/MINISTRE/DREN/DGPE.
- Test intrusion auth annuel : 0 vulnérabilité critique.

## Évolution prévisible

- **R2.0** : si compte CI Pass national disponible, ajouter une couche OIDC en frontal (le JWT interne reste).
- **R2.5** : envisager WebAuthn pour rôles sensibles.

## Liens

- [ADR-001 — Multi-tenant](ADR-001-mongodb-multitenant.md)
- [ADR-002 — Stack NestJS](ADR-002-nestjs-angular-stack.md)
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
- [CAS_DE_TESTS §2 AUTH](../../08-qualite-tests/CAS_DE_TESTS.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-04-12 | Création + Accepted | CdP + Lead Dev + RSSI |
