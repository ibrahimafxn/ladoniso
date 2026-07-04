---
id: C4-COMP-SECURITE
titre: Diagramme C4 — Niveau 3 (Composants) — Sécurité transverse
version: 1.0
date: 2026-05-29
référentiel: C4 Model (Simon Brown)
owner: Lead Dev + RSSI
---

# 🔐 C4 Niveau 3 — Sécurité transverse

> Vue des composants de sécurité qui s'appliquent à toutes les routes API Donisô.

## 1. Diagramme

```mermaid
C4Component
    title Composants — Sécurité transverse

    Container_Boundary(api, "API NestJS") {
        Component(authCtrl, "AuthController", "NestJS Controller", "Routes /auth: login, refresh, mfa")
        Component(authSvc, "AuthService", "NestJS Service", "Logique d'authentification")
        Component(jwtSvc, "JwtService", "@nestjs/jwt", "Sign/verify JWT")
        Component(mfaSvc, "MfaService", "otplib", "TOTP RFC 6238")
        Component(rateLimit, "RateLimitGuard", "NestJS Guard", "Anti brute-force")

        Component(jwtGuard, "JwtAuthGuard", "Passport-jwt", "Validation JWT Bearer")
        Component(tenantGuard, "TenantGuard", "NestJS Guard", "Vérif ecoleId")
        Component(rbacGuard, "RbacGuard", "NestJS Guard", "Vérif roles + permissions")
        Component(ownerGuard, "OwnershipGuard", "NestJS Guard", "Parent peut accéder à SES enfants seulement")

        Component(cryptoSvc, "CryptoService", "Node crypto + AES", "Chiffrement PII AES-256-GCM")
        Component(hashSvc, "HashService", "bcrypt", "Hashing mots de passe")
        Component(auditSvc, "AuditLogService", "NestJS Service", "Trace actions sensibles")

        Component(userRepo, "UserRepository", "Mongoose")
        Component(sessionRepo, "RefreshTokenRepository", "Mongoose / Redis")
        Component(auditRepo, "AuditLogRepository", "Mongoose")
    }

    Container_Ext(redis, "Redis", "Sessions + rate-limit")
    Container_Ext(vault, "Vault", "Secrets + clés chiffrement (R1.5+)")

    Rel(authCtrl, rateLimit, "uses (login)")
    Rel(authCtrl, authSvc, "delegates")
    Rel(authSvc, hashSvc, "verify password")
    Rel(authSvc, mfaSvc, "verify TOTP")
    Rel(authSvc, jwtSvc, "issue access + refresh token")
    Rel(authSvc, sessionRepo, "store refresh + revoke")
    Rel(authSvc, userRepo, "lookup user")
    Rel(authSvc, auditSvc, "log auth events")

    Rel(jwtGuard, jwtSvc, "verify")
    Rel(jwtGuard, sessionRepo, "check refresh non-revoked")
    Rel(tenantGuard, userRepo, "lookup ecoleId user")
    Rel(rbacGuard, userRepo, "lookup roles user")
    Rel(ownerGuard, userRepo, "lookup parent-enfant links")

    Rel(cryptoSvc, vault, "fetch key (R1.5+)", "Vault SDK")
    Rel(sessionRepo, redis, "store/retrieve")
    Rel(rateLimit, redis, "counter")
    Rel(auditSvc, auditRepo, "insert")

    Note "Tous les Controllers métier passent par<br/>JwtAuthGuard → TenantGuard → RbacGuard (+ OwnershipGuard si besoin)"
```

## 2. Chaîne de guards standard

Toute route métier school-scope doit être annotée :

```typescript
@UseGuards(JwtAuthGuard, TenantGuard, RbacGuard)
@Roles('ENSEIGNANT', 'DIRECTEUR')
@Controller('eleves')
export class ElevesController { ... }
```

Pour les routes parent accédant à un enfant spécifique :

```typescript
@UseGuards(JwtAuthGuard, OwnershipGuard)
@Get(':eleveId/carnet')
async getCarnet(@Param('eleveId') id: string, @Req() req) { ... }
```

## 3. Responsabilités

### 3.1 JwtAuthGuard
- Extraire `Authorization: Bearer <token>` du header
- Verify signature JWT (clé Vault)
- Vérifier expiration
- Vérifier que le refresh associé est non-révoqué (Redis)
- Injecter `req.user = { id, ecoleId, roles, mfaVerified }`

### 3.2 TenantGuard
- Si la route a `:ecoleId` ou body `ecoleId` ou query `ecoleId`, comparer à `req.user.ecoleId`
- Sinon, **force injection** : tout body sortant a `req.user.ecoleId` forcé
- Lance `ForbiddenException` si mismatch

### 3.3 RbacGuard
- Lire `@Roles(...)` décorateur du handler
- Vérifier `req.user.roles.some(r => requiredRoles.includes(r))`
- Pour rôles transverses (DREN, DGPE, MINISTRE), appliquer logique spécifique (région, national)

### 3.4 OwnershipGuard (parent-enfant)
- Si rôle = PARENT, vérifier que `eleveId` ∈ `req.user.enfants[]`
- Si rôle = DIRECTEUR, vérifier que `eleveId.ecoleId === req.user.ecoleId`
- Si rôle = ENSEIGNANT, vérifier que `eleveId.classeId` ∈ enseignant.classesAccessibles

### 3.5 RateLimitGuard
- Anti brute-force login : 5 tentatives / 15 min / IP
- Anti spam endpoints critiques
- Stockage compteurs Redis (TTL court)

## 4. Authentification — flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Ctrl as AuthController
    participant Svc as AuthService
    participant Hash as HashService
    participant Mfa as MfaService
    participant Jwt as JwtService
    participant DB as UserRepo
    participant Redis

    User->>Ctrl: POST /auth/login {email, password}
    Ctrl->>Svc: login(dto)
    Svc->>DB: findByEmail(email)
    DB-->>Svc: user
    Svc->>Hash: compare(password, user.passwordHash)
    alt Match
        Svc->>Svc: check MFA required (role sensible OR user opt-in)?
        alt MFA requise
            Svc-->>Ctrl: { mfaRequired: true, mfaToken: temp }
            Ctrl-->>User: 200 + mfaToken
            User->>Ctrl: POST /auth/mfa/verify {totpCode}
            Ctrl->>Svc: verifyMfa(totpCode, mfaToken)
            Svc->>Mfa: verify(user.mfaSecret, code)
            Mfa-->>Svc: valid
        end
        Svc->>Jwt: signAccess + signRefresh
        Svc->>Redis: store refreshToken (hashed)
        Svc-->>Ctrl: { accessToken, refreshToken }
        Ctrl-->>User: 200 + tokens
    else
        Svc->>AuditSvc: log auth failure
        Svc-->>Ctrl: throw UnauthorizedException
    end
```

## 5. Chiffrement transversal

| Donnée | Mode | Clé |
|--------|------|-----|
| Mots de passe | bcrypt (cost 12) — irréversible | — |
| MFA secrets | AES-256-GCM | Vault — clé `mfa` |
| PII utilisateur (email, phone) | AES-256-GCM | Vault — clé `pii` |
| Données santé (PAI) | AES-256-GCM | Vault — clé `health` (dédiée + rotation annuelle) |
| Backups MongoDB | AES-256 (mongodump) | Vault — clé `backup` |
| Objets MinIO | SSE-S3 ou SSE-KMS | Vault — KMS |
| Refresh tokens | hashage SHA-256 (stockage) | — |
| Tokens API SIGE | JWT machine | Vault — clé `sige-machine` |

## 6. Audit log

### 6.1 Événements obligatoires
- Toute connexion (succès, échec, MFA verify)
- Création / modification / suppression de comptes
- Changement de rôle
- Accès aux données santé (T-008) — systématique
- Modification post-validation (bulletin, présence)
- Suppression de données (RGPD ou administrative)
- Configuration sécurité (rotation clés, etc.)

### 6.2 Format
```typescript
interface AuditLog {
  ecoleId?: ObjectId; // null pour actions globales
  userId: ObjectId;
  action: string; // ex: "ELEVE_UPDATE", "AUTH_LOGIN_SUCCESS"
  target: string; // ex: "Eleve"
  targetId?: ObjectId;
  diff?: object; // avant/après
  ip: string;
  userAgent: string;
  date: Date;
  // anti-tampering R1.5+
  signature?: string;
}
```

### 6.3 Rétention
- Audit logs : 1 an minimum
- Audit logs santé / sécurité : 3 ans
- Audit logs administratifs sensibles : 5 ans

## 7. RBAC — matrice synthèse

Voir [RACI](../../00-pilotage-projet/RACI.md) et [REGLES_DE_GESTION §RG-RBAC](../../02-expression-besoin/REGLES_DE_GESTION.md). Tableau synthétique :

| Route | ADMIN | DIR | ENS | ATSEM | PARENT | ELEVE | IEPP | DREN | DGPE | DPS | MIN | DISI |
|-------|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| /auth/login | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| /api/v1/ecoles | RW | R(own) | — | — | — | — | R(circ) | R(reg) | R(nat) | R(nat) | R(nat) | — |
| /api/v1/presences (POST) | — | RW | RW | RW(maternelle) | — | — | — | — | — | — | — | — |
| /api/v1/presences (GET) | — | R | R(own class) | R(own) | R(own enfant) | R(own self) | R(circ agg) | R(reg agg) | R(nat agg) | R(nat agg) | R(nat agg) | — |
| /api/v1/journal/publish | — | val | RW | RW | R(own enfant) | R(own self) | — | — | — | — | — | — |
| /api/v1/bulletins | — | val | RW notes | — | R(own enfant) | R(own self) | R(circ) | R(reg) | R(nat) | R(nat) | R(nat) | — |
| /api/v1/sige/* | — | — | — | — | — | — | — | — | R machine | R machine | R machine | RW config |
| /api/v1/admin/* | RW | — | — | — | — | — | — | — | — | — | — | RW |

Légende : RW = read+write, R = read only, val = validation, — = no access, (own) = restreint à sa propriété, (circ/reg/nat) = circonscription / région / national, (agg) = agrégé anonymisé.

## 8. Patterns sécurité

- **Defense in depth** : Guards multiples (Jwt + Tenant + Rbac + Ownership)
- **Principle of least privilege** : 11 rôles fins, pas de "super-admin" sauf DISI strict
- **Fail safe defaults** : si Guard incertain, refus
- **Complete mediation** : 100% routes school-scope passent par Guards
- **Separation of duties** : direction valide ≠ enseignant publie
- **Audit trail** : log de toute action sensible

## 9. Tests sécurité

Voir [CAS_DE_TESTS §1 MT, §2 AUTH](../../08-qualite-tests/CAS_DE_TESTS.md) et matrice E2E cross-tenant (bloquante CI).

| Type | Couverture |
|------|-----------|
| Tests unitaires guards | 95%+ |
| Tests intégration auth | 80%+ |
| Tests cross-tenant systématiques | 100% routes school-scope |
| Tests RBAC 11 rôles × routes critiques | 100% |
| Tests OWASP Top 10 dédiés | annuel + à chaque release |
| Audit intrusion externe | annuel par tiers |

## 10. Liens

- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
- [RGPD](../../10-conformite/RGPD.md)
- [ADR-001 Multi-tenant](../adr/ADR-001-mongodb-multitenant.md)
- [ADR-003 JWT natif](../adr/ADR-003-auth-jwt-native.md)
- [ARCHITECTURE §7](../ARCHITECTURE.md)
- [UML/SEQUENCE-AUTH](../UML/SEQUENCE-AUTH.md)
- [REGISTRE_RISQUES R-007 cross-tenant](../../00-pilotage-projet/REGISTRE_RISQUES.md)
