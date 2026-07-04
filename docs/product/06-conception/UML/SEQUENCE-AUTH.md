---
id: UML-SEQ-AUTH
titre: Diagramme de séquence — Authentification (login + MFA + refresh)
version: 1.0
date: 2026-05-29
référentiel: UML 2.5
owner: Lead Dev + RSSI
---

# 🔐 UML — Séquence Authentification

> Diagrammes de séquence détaillés pour les flux d'authentification critiques.

## 1. Login simple (sans MFA)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as App Angular
    participant API as AuthController
    participant Svc as AuthService
    participant Hash as HashService
    participant Jwt as JwtService
    participant Repo as UserRepository
    participant Redis
    participant Audit as AuditLogService

    User->>App: Saisit email + password
    App->>API: POST /api/v1/auth/login<br/>{ email, password }
    API->>Svc: login(dto)

    Svc->>Repo: findActiveByEmail(email)
    Repo-->>Svc: user OR null

    alt user trouvé et actif
        Svc->>Hash: compare(password, user.passwordHash)
        alt mot de passe correct
            Svc->>Svc: needsMfa(user) ?

            alt MFA non requise
                Svc->>Jwt: signAccess({sub, ecoleId, roles}, 1h)
                Svc->>Jwt: signRefresh({sub}, 7d)
                Jwt-->>Svc: {accessToken, refreshToken}
                Svc->>Redis: SET refresh:{userId}:{tokenHash} EX 604800
                Svc->>Audit: log(AUTH_LOGIN_SUCCESS, user, ip)
                Svc-->>API: {accessToken, refreshToken, user}
                API-->>App: 200 OK
                App->>App: stocke tokens (memory + secure storage)
                App-->>User: Redirection home
            end
        else mot de passe incorrect
            Svc->>Audit: log(AUTH_LOGIN_FAILURE, email, ip, reason=BAD_PASSWORD)
            Svc-->>API: throw UnauthorizedException
            API-->>App: 401 + message générique
            App-->>User: "Identifiants incorrects"
        end
    else utilisateur inconnu ou désactivé
        Svc->>Audit: log(AUTH_LOGIN_FAILURE, email, ip, reason=USER_NOT_FOUND_OR_INACTIVE)
        Svc-->>API: throw UnauthorizedException
        API-->>App: 401 + message générique
    end
```

## 2. Login avec MFA (rôles sensibles)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as App Angular
    participant API as AuthController
    participant Svc as AuthService
    participant Mfa as MfaService
    participant Jwt as JwtService
    participant Crypto as CryptoService
    participant Repo as UserRepository
    participant Redis

    User->>App: Login (email + password)
    App->>API: POST /api/v1/auth/login
    API->>Svc: login(dto)
    Svc->>Svc: (vérification password OK)
    Svc->>Svc: needsMfa(user) === true

    Svc->>Jwt: signMfaTempToken({sub}, 5min)
    Jwt-->>Svc: mfaToken
    Svc-->>API: {mfaRequired: true, mfaToken}
    API-->>App: 200 + mfaRequired flag
    App->>User: Demande code TOTP

    User->>User: Ouvre Google Authenticator<br/>Lit le code à 6 chiffres
    User->>App: Saisit code TOTP
    App->>API: POST /api/v1/auth/mfa/verify<br/>{mfaToken, totpCode}
    API->>Svc: verifyMfa(mfaToken, totpCode)

    Svc->>Jwt: verifyMfaToken(mfaToken)
    Jwt-->>Svc: userId
    Svc->>Repo: findById(userId)
    Repo-->>Svc: user (avec mfaSecret chiffré)
    Svc->>Crypto: decrypt(user.mfaSecret)
    Crypto-->>Svc: rawSecret
    Svc->>Mfa: verify(rawSecret, totpCode, window=1)

    alt Code valide
        Mfa-->>Svc: true
        Svc->>Jwt: signAccess + signRefresh (mfaVerified=true)
        Svc->>Redis: store refresh
        Svc-->>API: {accessToken, refreshToken, user}
        API-->>App: 200 OK
    else Code invalide
        Svc->>Redis: INCR mfa_attempts:{userId}
        Note over Svc: Si attempts >= 3 dans 5min<br/>→ lock + alert RSSI
        Svc-->>API: throw UnauthorizedException
        API-->>App: 401
    end
```

## 3. Refresh token

```mermaid
sequenceDiagram
    autonumber
    actor App as App Angular
    participant API as AuthController
    participant Svc as AuthService
    participant Jwt as JwtService
    participant Redis
    participant Repo as UserRepository

    Note over App: AccessToken expiré (1h)<br/>App intercepte erreur 401
    App->>API: POST /api/v1/auth/refresh<br/>{refreshToken}
    API->>Svc: refresh(token)

    Svc->>Jwt: verifyRefresh(token)
    alt Signature valide ET non expiré
        Jwt-->>Svc: { sub: userId }

        Svc->>Svc: hashToken(token)
        Svc->>Redis: EXISTS refresh:{userId}:{tokenHash}

        alt Token actif dans Redis
            Svc->>Repo: findById(userId)
            Repo-->>Svc: user
            alt user actif
                Svc->>Jwt: signAccess({sub, ecoleId, roles, mfaVerified}, 1h)
                Svc->>Jwt: signRefresh({sub}, 7d)  // rotation
                Svc->>Redis: DEL ancien refresh
                Svc->>Redis: SET nouveau refresh
                Svc-->>API: { accessToken, refreshToken }
                API-->>App: 200 OK
                App->>App: stocke nouveaux tokens
            else user désactivé
                Svc->>Redis: DEL refresh
                Svc-->>API: throw UnauthorizedException
                API-->>App: 401
            end
        else Token absent (révoqué)
            Svc-->>API: throw UnauthorizedException
            API-->>App: 401
        end
    else Signature invalide ou expiré
        Svc-->>API: throw UnauthorizedException
        API-->>App: 401
        App->>App: clear tokens
        App->>User: Redirection login
    end
```

## 4. Activation MFA (1ère fois)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as App Angular
    participant API as AuthController
    participant Svc as AuthService
    participant Mfa as MfaService
    participant Crypto as CryptoService
    participant Repo as UserRepository

    User->>App: Va dans paramètres > Sécurité<br/>Active MFA
    App->>API: POST /api/v1/auth/mfa/setup<br/>(Authorization: Bearer access)
    API->>Svc: setupMfa(userId)

    Svc->>Mfa: generateSecret()
    Mfa-->>Svc: rawSecret (base32)

    Svc->>Crypto: encrypt(rawSecret)
    Crypto-->>Svc: encryptedSecret

    Svc->>Repo: updateUser(userId, {mfaSecretTemp: encryptedSecret})
    Note over Svc: mfaEnabled reste false<br/>jusqu'à confirmation 1er code

    Svc->>Mfa: generateOtpAuthUrl(user.email, rawSecret, "Donisô")
    Mfa-->>Svc: otpauth://totp/...

    Svc-->>API: { qrCodeUrl, secret (1 fois) }
    API-->>App: 200 + QR code

    App->>User: Affiche QR code à scanner
    User->>User: Scanne avec Google Authenticator<br/>Récupère le code à 6 chiffres
    User->>App: Saisit code de confirmation

    App->>API: POST /api/v1/auth/mfa/confirm<br/>{ code }
    API->>Svc: confirmMfa(userId, code)

    Svc->>Repo: findById(userId)
    Repo-->>Svc: user (avec mfaSecretTemp)
    Svc->>Crypto: decrypt(user.mfaSecretTemp)
    Svc->>Mfa: verify(rawSecret, code)

    alt Code valide
        Svc->>Repo: updateUser(userId, {mfaEnabled: true, mfaSecret: encryptedSecret, mfaSecretTemp: null})
        Svc->>Audit: log(MFA_ENABLED, userId)
        Svc-->>API: { success: true }
        API-->>App: 200
    else Code invalide
        Svc-->>API: throw BadRequestException
        API-->>App: 400
    end
```

## 5. Logout (révocation refresh)

```mermaid
sequenceDiagram
    autonumber
    actor App
    participant API as AuthController
    participant Svc as AuthService
    participant Redis
    participant Audit

    App->>API: POST /api/v1/auth/logout<br/>(Authorization: Bearer access)<br/>{refreshToken}
    API->>Svc: logout(userId, refreshToken)

    Svc->>Svc: hashToken(refreshToken)
    Svc->>Redis: DEL refresh:{userId}:{tokenHash}
    Svc->>Audit: log(AUTH_LOGOUT, userId)

    Svc-->>API: { success: true }
    API-->>App: 200 + Clear-Site-Data header

    App->>App: clear tokens (memory + storage)
    App->>App: clear caches
```

## 6. Récupération mot de passe

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App
    participant API as AuthController
    participant Svc as AuthService
    participant Mail as EmailService
    participant SMS as SmsService
    participant Repo as UserRepository
    participant Redis

    User->>App: "Mot de passe oublié"
    User->>App: Saisit email (ou téléphone)
    App->>API: POST /api/v1/auth/forgot-password<br/>{ email }
    API->>Svc: forgotPassword(email)

    Svc->>Repo: findActiveByEmail(email)
    alt User trouvé
        Repo-->>Svc: user
        Svc->>Svc: generateResetToken (random 64 chars)
        Svc->>Redis: SET reset:{tokenHash} userId EX 1800 (30 min)
        Svc->>Mail: sendResetEmail(user.email, resetLink + token)
        Svc->>SMS: sendResetSms(user.phone, code court alternatif)
    else User non trouvé
        Note over Svc: Pas de feedback (anti-énumération)
    end

    Svc-->>API: { message: "Si email correspond, lien envoyé" }
    API-->>App: 200 (toujours)

    User->>User: Reçoit email avec lien
    User->>App: Clique lien (avec token)
    App->>API: POST /api/v1/auth/reset-password<br/>{ token, newPassword }
    API->>Svc: resetPassword(token, newPassword)

    Svc->>Redis: GET reset:{tokenHash}
    alt Token valide
        Redis-->>Svc: userId
        Svc->>Svc: validate password strength
        Svc->>Hash: hash(newPassword, cost=12)
        Svc->>Repo: updatePassword(userId, hash)
        Svc->>Redis: DEL reset:{tokenHash}
        Svc->>Redis: DEL all refresh:{userId}:* (force re-login)
        Svc->>Audit: log(PASSWORD_RESET, userId)
        Svc->>Mail: sendPasswordChangedNotification(user.email)
        Svc-->>API: { success: true }
        API-->>App: 200
    else Token invalide ou expiré
        Svc-->>API: throw BadRequestException
        API-->>App: 400
    end
```

## 7. Compteur tentatives login (anti brute-force)

```mermaid
sequenceDiagram
    autonumber
    actor Attacker
    participant API as AuthController
    participant Guard as RateLimitGuard
    participant Redis
    participant Svc as AuthService

    Attacker->>API: POST /auth/login (tentative #1)
    API->>Guard: check
    Guard->>Redis: INCR login_attempts:{ip}
    Guard->>Redis: EXPIRE login_attempts:{ip} 900 (15 min)
    Redis-->>Guard: 1
    Guard-->>API: OK (< 5)
    API->>Svc: login()
    Note over Svc: échec
    Svc-->>API: 401

    Attacker->>API: ... tentatives 2, 3, 4 ...
    API->>Guard: check
    Redis-->>Guard: 4
    Guard-->>API: OK

    Attacker->>API: tentative #5
    API->>Guard: check
    Redis-->>Guard: 5
    Guard-->>API: OK (dernière)

    Attacker->>API: tentative #6
    API->>Guard: check
    Redis-->>Guard: 6
    Guard-->>API: throw TooManyRequestsException
    API-->>Attacker: 429 Too Many Requests + Retry-After: 900
    Note over Guard: Log alerte sécurité<br/>Alerte RSSI si IP répétée
```

## 8. Notes de sécurité

- **Messages génériques** : ne pas révéler si email existe (anti-énumération).
- **Audit log systématique** : tous événements auth (succès et échecs).
- **Pas de rappel auto** mot de passe (pas envoyé en clair).
- **Reset token** TTL court (30 min) + révocation après usage.
- **Bcrypt cost 12** : ajustable selon CPU (~250 ms hash).
- **Rotation refresh** : à chaque refresh, ancien révoqué.
- **MFA TOTP RFC 6238** : fenêtre ±1 (30s avant/après).
- **Liaison MFA** : confirmer code valide AVANT activation (anti-lockout).

## 9. Liens

- [C4 COMPONENT-SECURITE](../C4/COMPONENT-SECURITE.md)
- [ADR-003 Auth JWT natif](../adr/ADR-003-auth-jwt-native.md)
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
- [CAS_DE_TESTS §2 AUTH](../../08-qualite-tests/CAS_DE_TESTS.md)
- [EF-AUTH](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
