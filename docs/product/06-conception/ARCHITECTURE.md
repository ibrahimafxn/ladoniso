---
id: ARCHITECTURE
titre: Architecture logicielle Donisô
version: 1.0
date: 2026-05-28
référentiels: [C4 Model, Clean Architecture, DDD light]
owner: Lead Dev + Architecte
statut: REVIEW
---

# 🏗️ Architecture Donisô

## 1. Vue Contexte (C4 niveau 1)

```mermaid
C4Context
    title Diagramme de contexte — Donisô

    Person(parent, "Parent", "Suit ses enfants, reçoit les alertes")
    Person(enseignant, "Enseignant", "Saisit présences, publie carnet/JV")
    Person(directeur, "Directeur", "Pilote l'école, valide publications")
    Person(atsem, "ATSEM", "Saisit observations maternelle")
    Person(eleve, "Élève (>13 ans)", "Consulte ses données")
    Person(iepp, "IEPP / DREN", "Pilote sa circonscription/région")
    Person(ministere, "Cabinet / DGPE / DPS", "Pilotage national")

    System(doniso, "Donisô", "ENT scolaire multi-tenant CI")

    System_Ext(sige, "SIGE / DPS", "Système national MENET")
    System_Ext(deco, "DECO", "Examens & bulletins officiels")
    System_Ext(sms, "Opérateurs SMS", "Orange / MTN / Moov")
    System_Ext(push, "Push services", "FCM / APNs")
    System_Ext(money, "Mobile Money", "Wave / Orange / MTN")

    Rel(parent, doniso, "Utilise (mobile/web)")
    Rel(enseignant, doniso, "Utilise (mobile/web)")
    Rel(directeur, doniso, "Utilise (web)")
    Rel(atsem, doniso, "Utilise (mobile)")
    Rel(eleve, doniso, "Utilise (web)")
    Rel(iepp, doniso, "Utilise (web)")
    Rel(ministere, doniso, "Utilise (web)")

    Rel(doniso, sige, "Exporte / API")
    Rel(doniso, deco, "Format bulletins")
    Rel(doniso, sms, "Envoie SMS")
    Rel(doniso, push, "Envoie push")
    Rel(doniso, money, "Paiements")
```

## 2. Vue Conteneurs (C4 niveau 2)

```mermaid
C4Container
    title Diagramme de conteneurs — Donisô

    Person(user, "Utilisateur", "Parent / Ens. / Dir.")

    Container_Boundary(b, "Donisô") {
        Container(web, "Web App", "Angular SSR", "UI desktop / tablette / mobile")
        Container(mobile, "Mobile PWA", "Angular + Service Worker", "App installable + offline")
        Container(capacitor, "Mobile Native (Capacitor)", "iOS / Android", "Wrapper natif (R2.0)")
        Container(api, "API REST", "NestJS", "Toutes routes métier + TenantGuard")
        Container(sigeapi, "API SIGE", "NestJS module séparé", "Auth machine, versionné v1")
        Container(jobs, "Jobs / Crons", "NestJS Bull", "Notifs, alertes, exports, backups")
        Container(ml, "Service ML", "Python / FastAPI (R1.5)", "Détection anomalies")
        ContainerDb(mongo, "MongoDB", "Réplique 3 nœuds", "Données métier multi-tenant")
        ContainerDb(redis, "Redis", "Cluster", "Sessions, queues, cache")
        ContainerDb(minio, "MinIO", "Cluster S3", "Pièces jointes, photos, bulletins PDF")
    }

    System_Ext(sige, "SIGE")
    System_Ext(sms, "SMS Gateway")
    System_Ext(fcm, "FCM/APNs")
    System_Ext(money, "Mobile Money")

    Rel(user, web, "HTTPS")
    Rel(user, mobile, "HTTPS / PWA")
    Rel(user, capacitor, "Native")
    Rel(web, api, "REST + JWT")
    Rel(mobile, api, "REST + JWT")
    Rel(capacitor, api, "REST + JWT")
    Rel(api, mongo, "Mongoose")
    Rel(api, redis, "ioredis")
    Rel(api, minio, "S3 SDK")
    Rel(api, jobs, "Bull queues")
    Rel(jobs, sms, "API")
    Rel(jobs, fcm, "API")
    Rel(api, money, "Webhooks")
    Rel(sigeapi, sige, "REST / API")
    Rel(api, ml, "HTTP (R1.5)")
```

## 3. Vue Composants (C4 niveau 3) — Module Présences

```mermaid
C4Component
    title Composants — Module Présences

    Container_Boundary(api, "API NestJS") {
        Component(ctrl, "PresencesController", "Routes REST")
        Component(svc, "PresencesService", "Logique métier")
        Component(qrSvc, "QrService", "Génération + validation QR")
        Component(alertSvc, "AlerteService", "Alertes parents")
        Component(notifSvc, "NotificationService", "Push + SMS")
        Component(guard, "TenantGuard", "Vérif ecoleId")
        Component(rbac, "RbacGuard", "Vérif rôle")
        ComponentDb(repo, "PresenceRepository", "Mongoose")
    }

    Rel(ctrl, guard, "uses")
    Rel(ctrl, rbac, "uses")
    Rel(ctrl, svc, "delegates")
    Rel(svc, qrSvc, "uses")
    Rel(svc, alertSvc, "uses")
    Rel(alertSvc, notifSvc, "calls")
    Rel(svc, repo, "uses")
```

## 4. Couches & responsabilités (Clean Architecture light)

```
┌──────────────────────────────────────────────────┐
│                  ADAPTERS                        │
│  Controllers (NestJS) — REST + WebSocket         │
│  Cron / Bull workers                             │
│  Repositories (Mongoose)                         │
│  External clients (SMS, FCM, MinIO)              │
└──────────────────────────────────────────────────┘
                       ↑
┌──────────────────────────────────────────────────┐
│              APPLICATION / USE CASES             │
│  Services (orchestration)                        │
│  Sagas (workflows complexes)                     │
└──────────────────────────────────────────────────┘
                       ↑
┌──────────────────────────────────────────────────┐
│                    DOMAIN                        │
│  Entities (Élève, Présence, Bulletin…)           │
│  Value objects (NiveauSection, AnneeScol…)       │
│  Domain services (validation, calculs)           │
└──────────────────────────────────────────────────┘
```

> ⚠️ Approche **light** : pas de DDD strict avec aggregate roots stricts, mais respect des dépendances unidirectionnelles (couches externes connaissent les internes, pas l'inverse).

## 5. Patterns appliqués

| Pattern | Application | Justification |
|---------|------------|--------------|
| **Repository** | Mongoose abstrait via repos NestJS | Testabilité, swap possible |
| **Guard/Decorator** | TenantGuard, RbacGuard | Sécurité transverse uniforme |
| **Strategy** | Notifications (push vs SMS vs email) | Canal pluggable |
| **Saga** | Workflows multi-étapes (consentement → publication) | Compensation possible |
| **CQRS light** | Read models pour dashboards (denormalized) | Perf tableau de bord national |
| **Event-driven** | Bull queues pour async (notifs, exports) | Résilience |
| **Idempotency keys** | Imports CSV, paiements | Pas de double traitement |

## 6. Multi-tenant — détail

Voir [ADR-001](adr/ADR-001-mongodb-multitenant.md).

```typescript
// Pattern d'isolation systématique
@Schema()
class ToutDocument {
  @Prop({ type: Types.ObjectId, ref: 'Ecole', required: true, index: true })
  ecoleId: Types.ObjectId; // toujours présent
}

// Guard appliqué à toutes les routes
@UseGuards(JwtAuthGuard, TenantGuard, RbacGuard)
@Controller('eleves')
class ElevesController { ... }

// Service qui force le filtre
class PresenceService {
  findAll(ecoleId: ObjectId) {
    return this.repo.find({ ecoleId }); // jamais sans filtre
  }
}
```

## 7. Authentification & autorisation

- **JWT** : access token 1h, refresh token 7j (rotation).
- **MFA** : TOTP (RFC 6238) pour rôles sensibles.
- **RBAC** : 11 rôles + permissions granulaires.
- **Audit log** : table dédiée pour actions sensibles.

Détail : voir [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md).

## 8. Stockage

### 8.1 MongoDB
- Collections principales : `ecoles`, `users`, `eleves`, `classes`, `presences`, `journalsVie`, `messages`, `bulletins`, `consentements`, `auditLogs`.
- Index composés : `{ecoleId: 1, ...autres}` partout.
- Replica set 3 nœuds (haute dispo).
- Sharding préparé sur `ecoleId` (post-1000 écoles).

### 8.2 MinIO (S3-like)
- Buckets : `photos-jv`, `bulletins-pdf`, `documents`, `backups`.
- Chiffrement SSE-S3 / KMS.
- Lifecycle : archivage 5 ans puis suppression.

### 8.3 Redis
- Sessions JWT (refresh tokens).
- Cache lectures dashboards.
- Queues Bull (notifications, exports).

## 9. Observabilité

| Catégorie | Outil | Cible |
|----------|-------|------|
| Metrics | Prometheus | tous services |
| Logs | Loki | tous services (structurés JSON) |
| Traces | Tempo / Jaeger | endpoints publics |
| Dashboards | Grafana | SLO + business |
| Alerting | Grafana Alerting | seuils critiques |
| Uptime ext. | UptimeRobot | endpoints publics |

## 10. CI/CD

```
git push → GitHub Actions
  ↓
  - Lint + Sonar
  - Tests unitaires
  - Tests intégration (MongoMemoryServer)
  - Tests E2E (cross-tenant matrix bloquant)
  - Build images Docker
  - Push registry
  ↓
  Deploy auto sur staging
  ↓
  Tests smoke sur staging
  ↓
  Deploy manuel sur prod (validation PO)
```

## 11. Sécurité applicative

- Helmet (NestJS middleware)
- CSP strict
- Rate-limit (par IP + token)
- Validation DTO (class-validator)
- Sanitization inputs
- Audit code (Sonar)

## 12. Évolutivité

| Phase | Volume cible | Stratégie |
|-------|--------------|----------|
| **R1.0** | 1 école pilote, 500 utilisateurs | Single replica set |
| **R1.5** | 10 écoles, 5 000 utilisateurs | + Redis cluster |
| **R2.0** | 100 écoles, 50 000 utilisateurs | + cluster API multi-instances |
| **R3.0+** | 16 000 écoles, ~5M utilisateurs | + sharding MongoDB par `ecoleId` |

## 13. Risques architecturaux & mitigations

| Risque | Mitigation |
|--------|-----------|
| Cross-tenant leak | TenantGuard 100% + matrice E2E + revue obligatoire |
| Perf dashboards nationaux | Read models denormalized + cache Redis |
| Saturation file SMS | Bull priority + circuit breaker |
| Indisponibilité MongoDB | Replica set + backup + restore testé |
| Coût stockage photos | Compression + archivage cold + politique consentement |

## 14. ADRs

Voir [adr/INDEX](adr/INDEX.md).

## Liens

- [ADR-001 — MongoDB multi-tenant](adr/ADR-001-mongodb-multitenant.md)
- [MODELE_DONNEES](MODELE_DONNEES.md)
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
