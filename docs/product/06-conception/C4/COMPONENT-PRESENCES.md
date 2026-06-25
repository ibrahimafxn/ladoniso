---
id: C4-COMP-PRESENCES
titre: Diagramme C4 — Niveau 3 (Composants) — Module Présences
version: 1.0
date: 2026-05-29
référentiel: C4 Model (Simon Brown)
owner: Lead Dev
---

# 🧩 C4 Niveau 3 — Module Présences

> Vue composants du module Présences (F4) — boîte noire détaillée à l'intérieur de l'API NestJS.

## 1. Diagramme

```mermaid
C4Component
    title Composants — Module Présences (NestJS)

    Container_Boundary(api, "API NestJS") {
        Component(ctrl, "PresencesController", "NestJS Controller", "Routes REST /presences")
        Component(svc, "PresencesService", "NestJS Service", "Logique métier appel et suivi")
        Component(qrSvc, "QrService", "NestJS Service", "Génération + validation QR avec TTL")
        Component(alertSvc, "AlerteService", "NestJS Service", "Détection retards/absences + déclenchement notifs")
        Component(notifSvc, "NotificationService", "NestJS Service", "Orchestration push + SMS + email")
        Component(tenantGuard, "TenantGuard", "NestJS Guard", "Vérification ecoleId token vs ressource")
        Component(rbacGuard, "RbacGuard", "NestJS Guard", "Vérification rôle + permission")
        Component(jwtGuard, "JwtAuthGuard", "NestJS Guard", "Validation JWT + refresh")
        Component(presenceRepo, "PresenceRepository", "Mongoose Model", "Accès collection presences")
        Component(consentRepo, "ConsentRepository", "Mongoose Model", "Lecture consentements parents")
        Component(auditSvc, "AuditLogService", "NestJS Service", "Trace actions sensibles")
        Component(dto, "PresenceDto", "class-validator", "DTOs validés en entrée")
    }

    Container_Boundary(workers, "Workers (Bull queues)") {
        Component(alertWorker, "AlerteAbsenceWorker", "Bull processor", "Job batch matin déclenchant les alertes")
        Component(notifWorker, "NotificationWorker", "Bull processor", "Envoi effectif push/SMS")
    }

    ContainerDb(mongo, "MongoDB")
    Container_Ext(fcm, "FCM", "Push Android")
    Container_Ext(sms, "SMS Gateway", "Orange/MTN/Moov")

    Rel(ctrl, jwtGuard, "uses")
    Rel(ctrl, tenantGuard, "uses")
    Rel(ctrl, rbacGuard, "uses")
    Rel(ctrl, dto, "validates input")
    Rel(ctrl, svc, "delegates")
    Rel(svc, qrSvc, "validates QR")
    Rel(svc, alertSvc, "triggers alerts")
    Rel(svc, presenceRepo, "CRUD")
    Rel(svc, auditSvc, "logs sensitive ops")
    Rel(alertSvc, consentRepo, "checks opt-in")
    Rel(alertSvc, notifSvc, "fires")
    Rel(notifSvc, notifWorker, "queues")
    Rel(notifWorker, fcm, "push", "REST")
    Rel(notifWorker, sms, "SMS", "REST")
    Rel(alertWorker, svc, "scans absences")
    Rel(presenceRepo, mongo, "read/write")
    Rel(consentRepo, mongo, "read")
```

## 2. Routes exposées

| Method | Route | Description | Guards |
|--------|-------|-------------|--------|
| `POST` | `/api/v1/presences` | Saisir 1 appel (manuel ou QR) | Jwt + Tenant + Rbac(ENSEIGNANT, DIRECTEUR) |
| `POST` | `/api/v1/presences/qr/scan` | Scanner QR élève | Jwt + Tenant + Rbac(ENSEIGNANT) |
| `POST` | `/api/v1/presences/session/validate` | Valider l'appel d'une classe | Jwt + Tenant + Rbac(ENSEIGNANT) |
| `GET` | `/api/v1/presences?classeId=&date=` | Lister présences | Jwt + Tenant + Rbac(ENSEIGNANT, DIRECTEUR, PARENT) |
| `GET` | `/api/v1/presences/eleve/:eleveId` | Historique élève | Jwt + Tenant + Rbac(PARENT propre enfant, DIRECTEUR, IEPP, DREN) |
| `POST` | `/api/v1/presences/justify/:presenceId` | Justifier absence | Jwt + Tenant + Rbac(PARENT) |
| `GET` | `/api/v1/presences/eleve/:eleveId/qr` | Générer QR élève (24h TTL) | Jwt + Tenant + Rbac(DIRECTEUR, ENSEIGNANT) |

## 3. Responsabilités des composants

### 3.1 PresencesController
- Routage HTTP
- Application des Guards
- Validation DTO
- Délégation à PresencesService
- **Ne contient pas de logique métier**

### 3.2 PresencesService
- Orchestration métier
- Application des règles de gestion (cf. [REGLES_DE_GESTION §RG-PRES](../../02-expression-besoin/REGLES_DE_GESTION.md))
- Coordination avec QrService, AlerteService, AuditLogService

### 3.3 QrService
- Génération QR Code avec TTL 24h (rotation quotidienne anti-fraude)
- Validation : signature, expiration, école d'appartenance
- Génère QR signé HMAC : payload `{ eleveId, ecoleId, validUntil, version }`

### 3.4 AlerteService
- Détection retards : tous les élèves attendus non pointés à H+30min
- Détection absences : élèves non pointés à fin journée
- Lecture consentement parent (opt-in/opt-out par canal)
- Déclenchement asynchrone via NotificationService

### 3.5 NotificationService
- Sélection canal selon préférences parent (push > SMS > email)
- Fallback automatique SMS si push échec après 5 min
- Délégation aux workers Bull

### 3.6 Guards transverses
- `JwtAuthGuard` : validation token + extraction `user.ecoleId, user.roles`
- `TenantGuard` : si paramètres/body/query contiennent `ecoleId`, vérifier `=== user.ecoleId`
- `RbacGuard` : vérifier `user.roles.some(r => requiredRoles.includes(r))`

## 4. Modèle de données (extrait)

```typescript
@Schema({ timestamps: true })
class Presence {
  @Prop({ type: ObjectId, ref: 'Ecole', required: true, index: true })
  ecoleId: ObjectId;

  @Prop({ type: ObjectId, ref: 'Eleve', required: true, index: true })
  eleveId: ObjectId;

  @Prop({ type: ObjectId, ref: 'Classe', required: true, index: true })
  classeId: ObjectId;

  @Prop({ type: Date, required: true, index: true })
  date: Date;

  @Prop({ enum: ['M', 'AM'], required: true })
  demiJournee: 'M' | 'AM';

  @Prop({ enum: ['P', 'A', 'R', 'J'], required: true })
  statut: 'P' | 'A' | 'R' | 'J';

  @Prop({ enum: ['QR', 'MANUEL', 'JUSTIFIE_PARENT'], required: true })
  source: 'QR' | 'MANUEL' | 'JUSTIFIE_PARENT';

  @Prop({ type: ObjectId, ref: 'User' })
  enseignantId?: ObjectId;

  @Prop({ type: String })
  commentaire?: string;
}

// Index composé
schema.index({ ecoleId: 1, classeId: 1, date: -1 });
schema.index({ ecoleId: 1, eleveId: 1, date: -1 });
```

## 5. Patterns appliqués

| Pattern | Application |
|---------|-------------|
| Repository | `PresenceRepository` abstrait Mongoose |
| Guard chain | `JwtAuthGuard` → `TenantGuard` → `RbacGuard` |
| Service-Repository | `PresencesService` → `PresenceRepository` |
| Async event | Alerte → Bull queue → Worker |
| Idempotency | Scan QR : `{eleveId, date, demiJournee}` unique → upsert |
| Validation | DTO + class-validator avant entrée Controller |
| Audit | Toute mutation sensible → AuditLogService |

## 6. Performances

| Métrique | Cible |
|----------|-------|
| Latence p95 GET présences classe | < 200ms |
| Latence p95 POST scan QR | < 300ms |
| Throughput scan QR | 100 req/s/instance |
| Job alerte matin (école 500 élèves) | < 30s |

### Optimisations
- Index composés sur `{ecoleId, classeId, date}`
- Cache Redis pour QR codes (lecture rapide)
- Batch update présences (validation classe)
- Pas de lecture cross-collection synchrone dans le hot path

## 7. Sécurité

- 100% routes protégées par les 3 guards
- QR code signé HMAC (anti-forgery)
- QR rotation 24h (anti-replay sur jours antérieurs)
- Audit log pour : modifs présences post-validation, justifications parents
- TenantGuard vérifie aussi que `eleveId` appartient à `ecoleId`

## 8. Tests

| Type | Couverture |
|------|-----------|
| Unitaires | Service + Guards + QR | 90%+ |
| Intégration | Controller + Mongo Memory Server | 80% |
| E2E | scenarios UJ-02 (appel matinal) | 100% happy paths |
| Cross-tenant | Matrice systématique | 100% (bloquant CI) |
| Load | k6 100 RPS scan | OK |

Voir [CAS_DE_TESTS §3 PR](../../08-qualite-tests/CAS_DE_TESTS.md).

## 9. Liens

- [CONTEXTE](CONTEXTE.md)
- [CONTAINER](CONTAINER.md)
- [UML/SEQUENCE-PRESENCE](../UML/SEQUENCE-PRESENCE.md)
- [EPIC-PR](../../04-backlog/epics/EPIC-PR-presences-numeriques.md)
- [US-PR-01/02/03](../../04-backlog/user-stories/)
- [UJ-02 Appel matinal](../../03-personas-parcours/parcours/UJ-02-enseignant-appel-matinal.md)
- [UJ-01 Alerte parent](../../03-personas-parcours/parcours/UJ-01-parent-alerte-absence.md)
- [REGLES_DE_GESTION §RG-PRES](../../02-expression-besoin/REGLES_DE_GESTION.md)
