---
id: C4-CONTAINER
titre: Diagramme C4 — Niveau 2 (Conteneurs)
version: 1.0
date: 2026-05-29
référentiel: C4 Model (Simon Brown)
owner: Lead Dev + Architecte
---

# 📦 C4 Niveau 2 — Conteneurs Donisô

> Vue conteneur : applications, bases de données, services qui composent Donisô.
> Pour la vue contexte (acteurs + systèmes externes), voir [CONTEXTE](CONTEXTE.md).

## 1. Diagramme complet

```mermaid
C4Container
    title Diagramme de conteneurs — Donisô

    Person(parent, "Parent", "Mobile / web")
    Person(staff, "Enseignant / Directeur / ATSEM", "Mobile / web")
    Person(autorities, "IEPP / DREN / Ministère", "Web")
    Person(sigeClient, "Système SIGE / DPS", "Machine-to-machine")

    Container_Boundary(doniso, "Donisô") {
        Container(web, "Web App", "Angular SSR + PWA", "UI desktop / tablette / mobile")
        Container(capacitor, "Mobile Native (R1.5+)", "Capacitor + Angular", "Wrapper natif Android/iOS")

        Container(api, "API Publique", "NestJS + Node.js LTS", "Toutes routes métier + TenantGuard + RBAC")
        Container(sigeapi, "API SIGE", "NestJS module dédié", "Auth machine, OpenAPI v1")
        Container(workers, "Jobs / Workers", "NestJS Bull + Redis", "Notifs, alertes, exports, backups, ML calls")
        Container(ml, "Service ML (R1.5+)", "Python FastAPI", "Détection anomalies, prédictions")
        Container(swagger, "Doc API publique", "Swagger UI", "doc.doniso.ci/api/sige/v1/docs")

        ContainerDb(mongo, "Base de données", "MongoDB Replica Set 3 nœuds", "Données métier multi-tenant")
        ContainerDb(redis, "Cache & queues", "Redis cluster", "Sessions, queues Bull, cache")
        ContainerDb(minio, "Stockage objets", "MinIO cluster S3-compatible", "Photos, PDF, backups")

        Container(prometheus, "Métriques", "Prometheus", "Time-series métriques")
        Container(loki, "Logs", "Loki", "Logs structurés")
        Container(tempo, "Traces", "Tempo", "Traces distribuées OTel")
        Container(grafana, "Dashboards", "Grafana", "Visualisation observabilité")
        Container(vault, "Secrets (R1.5+)", "Vault / KMS", "Gestion clés et secrets")
    }

    System_Ext(sms, "SMS Gateways", "Orange/MTN/Moov CI")
    System_Ext(push, "Push providers", "FCM / APNs")
    System_Ext(money, "Mobile Money", "Wave / Orange / MTN (R1.5+)")
    System_Ext(email, "Email transactionnel", "SMTP CI")

    Rel(parent, web, "Utilise (PWA)", "HTTPS")
    Rel(parent, capacitor, "Utilise (app native)", "HTTPS")
    Rel(staff, web, "Utilise", "HTTPS")
    Rel(staff, capacitor, "Utilise", "HTTPS")
    Rel(autorities, web, "Utilise (dashboards)", "HTTPS")
    Rel(sigeClient, swagger, "Consulte doc", "HTTPS")
    Rel(sigeClient, sigeapi, "Consomme API", "REST + OAuth2")

    Rel(web, api, "REST + JWT", "HTTPS/2")
    Rel(capacitor, api, "REST + JWT", "HTTPS/2")
    Rel(sigeapi, api, "Réutilise services internes", "DI NestJS")

    Rel(api, mongo, "CRUD + agrégations", "Mongoose")
    Rel(api, redis, "Sessions + cache + queue producer", "ioredis")
    Rel(api, minio, "Upload/get objets + URLs signées", "S3 SDK")
    Rel(api, vault, "Lecture secrets", "Vault SDK")

    Rel(workers, redis, "Consomme queues", "Bull")
    Rel(workers, mongo, "Lecture/écriture", "Mongoose")
    Rel(workers, sms, "Envoie SMS", "REST")
    Rel(workers, push, "Envoie push", "FCM/APNs API")
    Rel(workers, email, "Envoie emails", "SMTP")
    Rel(workers, ml, "Demande prédictions", "REST")
    Rel(workers, minio, "Génère exports PDF", "S3 SDK")

    Rel(api, money, "Initie + webhooks paiement", "REST")

    Rel_R(api, prometheus, "Métriques", "OTLP")
    Rel_R(api, loki, "Logs", "Push")
    Rel_R(api, tempo, "Traces", "OTLP")
    Rel(grafana, prometheus, "Lit", "PromQL")
    Rel(grafana, loki, "Lit", "LogQL")
    Rel(grafana, tempo, "Lit", "TraceQL")
```

## 2. Description par conteneur

### 2.1 Frontends

#### Web App (Angular SSR + PWA)
- **Stack** : Angular 17+, TypeScript, Angular Universal (SSR), Service Worker (Workbox)
- **Rôle** : UI principale pour tous les acteurs
- **Caractéristiques** :
  - PWA installable
  - Offline-first (cf. [ADR-006](../adr/ADR-006-strategie-offline-first.md))
  - SSR pour pages publiques (SEO)
  - i18n FR-CI (R2.0+ : dioula, baoulé en audio)
- **Déploiement** : conteneur Docker, scale horizontal possible

#### Mobile Native (Capacitor — R1.5+)
- **Stack** : Capacitor + même codebase Angular
- **Rôle** : app Android (R1.5) puis iOS (R2.0)
- **Caractéristiques** : plugins natifs (FCM/APNs, caméra, biométrie)
- **Réf** : [ADR-005](../adr/ADR-005-mobile-wrapper-capacitor.md)

### 2.2 Backends

#### API Publique (NestJS)
- **Stack** : NestJS, Node.js LTS, Mongoose, Passport
- **Rôle** : toutes les routes métier
- **Caractéristiques** :
  - 100% routes school-scope passent par `TenantGuard`
  - RBAC 11 rôles via `RbacGuard`
  - Validation DTO (class-validator)
  - Versioning API par URI (`/api/v1/...`)
- **Réf** : [ADR-002](../adr/ADR-002-nestjs-angular-stack.md)

#### API SIGE (NestJS module dédié)
- **Rôle** : interopérabilité ministère (DPS, DECO)
- **Caractéristiques** :
  - Versioning URI (`/api/sige/v1/...`)
  - Auth OAuth2 machine-to-machine
  - Rate-limiting par clé API
  - OpenAPI 3.0 figé par version
- **Réf** : [ADR-008](../adr/ADR-008-versionning-api-sige.md), [INTEGRATIONS §3](../INTEGRATIONS.md)

#### Jobs / Workers (NestJS Bull)
- **Rôle** : traitement asynchrone
- **Files dédiées** :
  - `notifications` (push, SMS, email)
  - `exports` (PDF bulletins, CSV SIGE)
  - `backups` (snapshots quotidiens)
  - `ml-calls` (appels service ML)
  - `sync-offline` (resync data offline)
- **Caractéristiques** : retry exponentiel, dead-letter queue

#### Service ML (R1.5+)
- **Stack** : Python 3.11 + FastAPI + scikit-learn
- **Rôle** : prédictions, détection anomalies
- **Caractéristiques** :
  - HTTP REST (async-friendly)
  - Cache features Redis
  - Humain dans la boucle obligatoire
- **Réf** : [ADR-007](../adr/ADR-007-service-ml-separe.md)

### 2.3 Stockage

#### MongoDB (Replica Set 3 nœuds)
- **Rôle** : données métier multi-tenant
- **Caractéristiques** :
  - `ecoleId` indexé partout
  - Sharding préparé (post-1000 écoles)
  - Backups quotidiens + tests restore trimestriels
- **Réf** : [ADR-001](../adr/ADR-001-mongodb-multitenant.md), [MODELE_DONNEES](../MODELE_DONNEES.md)

#### Redis cluster
- **Rôle** : sessions, queues, cache lecture
- **Caractéristiques** : HA cluster, persistance AOF

#### MinIO cluster (S3-compatible)
- **Rôle** : stockage objets (photos, PDF, backups)
- **Caractéristiques** : chiffrement SSE-S3, lifecycle policies
- **Réf** : [ADR-004](../adr/ADR-004-stockage-minio-r2.md)

#### Vault (R1.5+)
- **Rôle** : gestion centralisée secrets
- **Caractéristiques** : rotation, audit
- **Réf** : ADR-009 (à rédiger)

### 2.4 Observabilité (stack Grafana)

- **Prometheus** : métriques (CPU, mémoire, business KPI)
- **Loki** : logs structurés JSON
- **Tempo** : traces distribuées (OpenTelemetry)
- **Grafana** : dashboards consolidés (cf. [DASHBOARD_PILOTAGE](../../09-kpi-pilotage/DASHBOARD_PILOTAGE.md))

## 3. Communication inter-conteneurs

| Source → Cible | Protocole | Pattern | Sécurité |
|---------------|-----------|---------|----------|
| Web/Mobile → API | HTTPS REST | request/response | JWT Bearer |
| API → MongoDB | Mongoose | CRUD | TLS + auth user/role |
| API → Redis | ioredis | TCP | TLS + auth password |
| API → MinIO | S3 SDK | HTTPS | Access key/secret |
| API → Vault | Vault SDK | HTTPS | Token + AppRole |
| API → Workers | Redis Bull | producer/consumer | Auth Redis |
| Workers → SMS/Push/Email | REST | request/response | OAuth2 / API key |
| Workers → ML | HTTP REST | request/response (timeout 5s) | mTLS interne |
| SIGE Client → API SIGE | REST | OAuth2 client_credentials | TLS + OAuth2 |

## 4. Déploiement

```mermaid
flowchart TB
    subgraph Public[Public/Internet]
        U[Utilisateurs]
    end

    subgraph Edge[Edge layer]
        WAF[WAF/CDN<br/>Cloudflare CI ou local]
        LB[Reverse proxy<br/>Traefik HTTPS]
    end

    subgraph App[Application layer]
        WebN[Web Angular SSR<br/>× 2 instances]
        ApiN[API NestJS<br/>× N instances]
        WorkerN[Workers Bull<br/>× M instances]
        ML[Service ML<br/>Python]
    end

    subgraph Data[Data layer]
        Mongo[(MongoDB<br/>RS 3 nœuds)]
        Redis[(Redis<br/>cluster)]
        MinIO[(MinIO<br/>cluster)]
        Vault[Vault]
    end

    subgraph Obs[Observabilité]
        Prom[Prometheus]
        Loki[Loki]
        Tempo[Tempo]
        Graf[Grafana]
    end

    U --> WAF --> LB
    LB --> WebN
    LB --> ApiN
    ApiN --> Mongo
    ApiN --> Redis
    ApiN --> MinIO
    ApiN --> Vault
    ApiN -.-> WorkerN
    WorkerN --> Mongo
    WorkerN --> Redis
    WorkerN --> ML
    Graf --> Prom
    Graf --> Loki
    Graf --> Tempo
```

## 5. Caractéristiques transverses

| Caractéristique | Implémentation |
|----------------|----------------|
| **Multi-tenant** | `ecoleId` partout + TenantGuard |
| **Sécurité** | TLS 1.3, JWT + MFA, RBAC, audit logs |
| **Performance** | Cache Redis, index Mongo, CDN local |
| **Disponibilité** | Replica MongoDB, Redis cluster, MinIO cluster, site DR |
| **Observabilité** | OpenTelemetry partout |
| **Sauvegarde** | Quotidienne chiffrée, tests trimestriels |

## 6. Liens

- [CONTEXTE](CONTEXTE.md) — niveau 1
- [COMPONENT-PRESENCES](COMPONENT-PRESENCES.md) — niveau 3
- [COMPONENT-SECURITE](COMPONENT-SECURITE.md) — niveau 3
- [ARCHITECTURE détaillée](../ARCHITECTURE.md)
- [INTEGRATIONS](../INTEGRATIONS.md)
- [ADRs](../adr/INDEX.md)
