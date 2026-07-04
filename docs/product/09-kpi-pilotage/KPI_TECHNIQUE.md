---
id: KPI-TECHNIQUE
titre: KPI techniques Donisô
version: 1.0
date: 2026-05-28
référentiels: [SRE Google, DORA]
fréquence: temps réel + revue mensuelle
---

# ⚙️ KPI techniques (SRE)

## 1. SLO (Service Level Objectives)

| Service | SLI | SLO | Window |
|---------|-----|-----|--------|
| **API publique** | Disponibilité | 99,5% | 30 jours |
| **API publique** | Latence p95 | < 500ms | 7 jours |
| **API publique** | Taux d'erreur 5xx | < 0,5% | 7 jours |
| **Front PWA** | Time to Interactive | < 3s (3G) | Lighthouse CI |
| **Notifications push** | Délai livraison | < 5s p95 | 24h |
| **Job batch nuit** | Succès | ≥ 99% | 30 jours |
| **Backups** | Succès | 100% | 30 jours |

## 2. Error budget

Avec SLO 99,5% sur 30 jours :
- **Error budget** = 0,5% × 30j × 24h × 60min = **216 min/mois** d'indisponibilité tolérée.
- Politique : si error budget consommé > 50% sur 2 mois consécutifs → pause des features, focus stabilité.

## 3. KPI ressources

| KPI | Seuil warning | Seuil critique |
|-----|---------------|---------------|
| CPU instance API | > 70% sustained 10min | > 85% sustained 5min |
| RAM instance API | > 75% | > 90% |
| Disque MongoDB | > 70% | > 85% |
| Connexions MongoDB / pool | > 80% | > 95% |
| Latence MongoDB p95 | > 100ms | > 250ms |

## 4. KPI sécurité

| KPI | Cible | Source |
|-----|-------|--------|
| CVE critiques ouvertes | 0 | Snyk + Dependabot |
| CVE majeures ouvertes | < 5 | Snyk |
| Score Sonar Security Hotspots | A | Sonar |
| Tentatives login échouées / minute (suspect) | < seuil rate-limit | WAF logs |
| Incidents sécu / trimestre | 0 | Incident log |

## 5. KPI build / déploiement

| KPI | Cible |
|-----|-------|
| Durée build complet | < 5 min |
| Durée tests unitaires | < 3 min |
| Durée tests E2E | < 10 min |
| Durée CI totale | < 30 min |
| Taux succès builds main | ≥ 95% |
| Durée rollback | < 5 min |

## 6. KPI mobile

| KPI | Cible |
|-----|-------|
| Bundle size initial | < 250 KB gzip |
| Lighthouse mobile perf | ≥ 80 |
| Lighthouse mobile A11Y | ≥ 90 |
| Cold start mobile | < 3s |
| Crash-free sessions (Capacitor) | ≥ 99,5% |

## 7. KPI base de données

| KPI | Cible | Action |
|-----|-------|--------|
| Queries lentes (> 100ms) | < 1% | Index audit |
| Index coverage | ≥ 95% | Audit mensuel |
| Croissance disque / mois | suivi | Sharding préparé > 50 GB |
| Réplication lag | < 1s | Alerte automatique |

## 8. KPI observabilité (méta-KPI)

| KPI | Cible |
|-----|-------|
| Couverture instrumentation OpenTelemetry | 100% endpoints publics |
| Couverture logs structurés | 100% services |
| % alertes actionables (vs faux positifs) | ≥ 80% |
| MTTD (Mean Time To Detect) | < 5 min |
| MTTR (Mean Time To Resolve) | < 4h |

## 9. Outillage observabilité

| Catégorie | Outil retenu |
|----------|-------------|
| Metrics | Prometheus + Grafana |
| Logs | Loki + Grafana |
| Traces | Tempo + Grafana (ou Jaeger) |
| APM | OpenTelemetry SDK NestJS + Angular |
| Alerting | Grafana Alerting + PagerDuty (équivalent OSS) |
| Uptime externe | UptimeRobot ou équivalent |

## 10. Politique d'alerting

- **P1 Critique** (SLO violé, prod down) : page on-call 24/7
- **P2 Majeur** (dégradation, seuil critique) : Slack + email
- **P3 Mineur** (warning) : email digest quotidien
- Aucune alerte sans runbook associé (cf. [RUNBOOK](../11-deploiement-exploitation/RUNBOOK.md))

## Liens

- [KPI_PRODUIT](KPI_PRODUIT.md)
- [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md)
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
- [RUNBOOK](../11-deploiement-exploitation/RUNBOOK.md)
