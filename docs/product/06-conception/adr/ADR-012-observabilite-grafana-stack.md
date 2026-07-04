---
id: ADR-012
titre: Stack d'observabilité Grafana (Prometheus / Loki / Tempo) self-hosted CI
date: 2026-05-29
statut: Accepted
décideurs: [OPS Lead, Lead Dev, RSSI]
consultés: [CdP]
informés: [Équipe]
---

# ADR-012 — Observabilité Grafana stack

## Contexte

Donisô doit garantir un SLO 99,5% en R1.0 et croître à 99,9% à R3.0. Cela nécessite une **observabilité complète** :
- **Métriques** (CPU, RAM, RPS, latence, KPI business)
- **Logs** (structurés, centralisés)
- **Traces** (distributed tracing)
- **Alerting** (PagerDuty-like ou Slack/email)

Contraintes :
- **Souveraineté CI** (logs contenant potentiellement des données utilisateur)
- **Coût maîtrisé**
- **Open-source** privilégié (transparence, communauté)
- **Stack homogène** pour limiter complexité opérationnelle

## Options envisagées

### Option 1 : Grafana stack (Prometheus + Loki + Tempo + Grafana + Alertmanager)
- ✅ Open-source, mature
- ✅ Stack homogène (UI Grafana unique)
- ✅ Self-host CI
- ✅ Compatible OpenTelemetry
- ✅ Communauté très active
- ❌ Service à opérer
- ❌ Stockage long-terme à dimensionner

### Option 2 : ELK stack (Elasticsearch + Logstash + Kibana)
- ✅ Mature
- ✅ Recherche puissante
- ❌ Ressources matérielles élevées (JVM)
- ❌ Licence Elastic devenue restrictive
- ❌ Moins bien intégré pour métriques + traces

### Option 3 : Datadog / New Relic / cloud APM
- ✅ Managé, riche fonctionnellement
- ❌ ⚠️ **Données hors CI** (logs contiennent PII potentielles)
- ❌ Coût élevé à l'échelle
- ❌ Lock-in fournisseur

### Option 4 : Stack hybride (Prometheus + autre logs)
- Pas de gain par rapport à Option 1
- Complexité opérationnelle

## Décision

> **Option 1 retenue** : **Grafana stack self-hosted en Côte d'Ivoire** — Prometheus (metrics) + Loki (logs) + Tempo (traces) + Grafana (UI) + Alertmanager (alerting), avec OpenTelemetry comme protocole d'instrumentation.

## Justification

- **Souveraineté** : critère bloquant — exclut Datadog/New Relic.
- **Open-source** : transparence + auditabilité conformité ARTCI.
- **Homogénéité** : 1 UI (Grafana) couvre les 3 piliers d'observabilité.
- **OpenTelemetry** : standard de l'industrie, indépendant de la stack — facilite migration future si besoin.
- **Coût maîtrisé** : self-host = coût matériel + opération seulement.
- **Communauté** : ressources, plugins, dashboards prêts à l'emploi.

## Architecture cible

```mermaid
flowchart LR
    subgraph Apps[Apps Donisô]
        Api[API NestJS<br/>+ OTel SDK]
        Workers[Workers Bull<br/>+ OTel SDK]
        Web[Web Angular<br/>+ OTel browser]
        ML[Service ML<br/>+ OTel Python]
    end

    subgraph Collector[OTel Collector]
        OTC[OTel Collector<br/>HTTP/gRPC]
    end

    subgraph Storage[Storage layer]
        Prom[(Prometheus<br/>metrics)]
        Loki[(Loki<br/>logs)]
        Tempo[(Tempo<br/>traces)]
    end

    subgraph Visual[Visualisation]
        Graf[Grafana]
        AM[Alertmanager]
    end

    subgraph Notif[Notification channels]
        Slack[Slack #ops-incidents]
        Email[Email astreinte]
        OnCall[OnCall app/SMS]
    end

    Api --> OTC
    Workers --> OTC
    Web --> OTC
    ML --> OTC

    OTC --> Prom
    OTC --> Loki
    OTC --> Tempo

    Graf --> Prom
    Graf --> Loki
    Graf --> Tempo

    Prom --> AM
    Graf --> AM
    AM --> Slack
    AM --> Email
    AM --> OnCall
```

## Composants détaillés

### 4.1 OpenTelemetry SDK
- **NestJS** : `@opentelemetry/sdk-node` + auto-instrumentation HTTP/Mongo/Redis
- **Angular** : `@opentelemetry/sdk-trace-web` (R2.0)
- **Python** : `opentelemetry-instrumentation`
- Export OTLP vers OTel Collector

### 4.2 OTel Collector
- Centralise tous les signaux
- Filtre les données sensibles (PII)
- Transforme et route vers Prometheus / Loki / Tempo
- 1 instance par environnement (staging, prod)

### 4.3 Prometheus
- Métriques applicatives + infrastructure (node_exporter)
- Rétention : 30 jours
- Long-terme (1 an) : Thanos ou VictoriaMetrics (R2.0+)

### 4.4 Loki
- Logs structurés JSON
- Retention 30 jours hot + S3 cold 1 an (via MinIO)
- Labels stricts (pas d'explosion cardinalité)

### 4.5 Tempo
- Traces distribuées
- Retention 7 jours
- Sampling adaptatif (100% erreurs, 10% baseline)

### 4.6 Grafana
- Dashboards (cf. [DASHBOARD_PILOTAGE](../../09-kpi-pilotage/DASHBOARD_PILOTAGE.md))
- Provisionning as code (JSON dans Git)
- Annotations (releases, incidents)

### 4.7 Alertmanager
- Routing par sévérité (P1 → OnCall, P2 → Slack)
- Grouping intelligent (un seul ping par incident, pas par alerte)
- Silence pendant maintenance planifiée

## Dashboards prévus

| Dashboard | Audience | Source |
|-----------|----------|--------|
| Overview SLO | OPS + équipe | Prometheus + Loki |
| API performance | Équipe Dev | Prometheus + Tempo |
| MongoDB performance | OPS + DBA | mongodb_exporter |
| Redis & Bull queues | OPS + Dev | redis_exporter + custom |
| MinIO storage | OPS | minio metrics |
| Mobile clients (Cap + PWA) | UX + Dev | Custom + OTel web |
| Business KPI | PO + Sponsor | Custom (cf. KPI_PRODUIT) |
| Security events | RSSI | Loki (auth events) |
| Conformity / RGPD | DPO | Custom |

## Conformité et sécurité

### 5.1 Pas de PII dans télémétrie
- IDs utilisateurs hashés (HMAC) — voir [TAG_PLAN](../../09-kpi-pilotage/TAG_PLAN.md)
- Pas de contenu de messages dans logs
- Filtres OTel Collector pour nettoyer headers sensibles

### 5.2 Access control
- Grafana : SSO interne + RBAC par dashboard
- Loki/Prom/Tempo : accès limité à OPS + équipe
- Audit log Grafana

### 5.3 Hébergement
- 100% en CI (souveraineté)
- Backups quotidiens chiffrés
- Site DR pour observabilité (R2.0)

## Politique d'alerting

| Sévérité | Canal | Action |
|----------|-------|--------|
| P1 Critique | OnCall (SMS + appel) | Page on-call 24/7 |
| P2 Majeur | Slack + email | Réponse ouvré 1h |
| P3 Mineur | Slack | Réponse ouvré 24h |
| P4 Info | Digest email quotidien | Revue hebdo |

### Aucune alerte sans runbook
Chaque alerte Prometheus DOIT avoir :
- Description claire
- Lien vers section RUNBOOK applicable
- Owner (équipe responsable)
- Impact business documenté

## Conséquences

### Positives
- Visibilité totale sur le système
- Détection précoce des problèmes (avant utilisateurs)
- Diagnostic rapide (logs + traces corrélés)
- Conformité ARTCI démontrable (audit logs)
- Pas de dépendance fournisseur étranger

### Négatives / Trade-offs acceptés
- Stack à opérer (compétences à monter)
- Stockage à dimensionner (croissance logs)
- Coût matériel (cluster de plusieurs noeuds)
- Maintenance des dashboards (vivants, à mettre à jour)

## Plan de mitigation

- **Runbooks** systématiques pour chaque alerte (cf. [RUNBOOK](../../11-deploiement-exploitation/RUNBOOK.md))
- **Sampling traces** adaptatif pour ne pas exploser le stockage
- **Cardinality control** Prometheus (label whitelisting)
- **Backup** Grafana provisioning dans Git
- **Tests d'alerting** trimestriels (simulation d'incidents)

## Métriques de succès

- MTTD (Mean Time To Detect) : < 5 min sur incidents P1
- MTTR (Mean Time To Resolve) : < 4h sur P1
- % alertes actionables (vs faux positifs) : ≥ 80%
- Couverture instrumentation : 100% endpoints publics
- 0 incident sécu sur la stack observabilité elle-même

## Évolution prévisible

- **R1.5** : Thanos ou VictoriaMetrics pour métriques long-terme
- **R2.0** : Site DR pour observabilité
- **R2.5+** : SLO automation (Pyrra ou similaire)
- **R3.0+** : MLOps observability si besoin pour service ML

## Liens

- [KPI_TECHNIQUE](../../09-kpi-pilotage/KPI_TECHNIQUE.md)
- [DASHBOARD_PILOTAGE](../../09-kpi-pilotage/DASHBOARD_PILOTAGE.md)
- [RUNBOOK](../../11-deploiement-exploitation/RUNBOOK.md)
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
- [METRIQUES_QUALITE](../../08-qualite-tests/METRIQUES_QUALITE.md)
- [TAG_PLAN](../../09-kpi-pilotage/TAG_PLAN.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-29 | Création + Accepted | OPS + Lead Dev + RSSI |
