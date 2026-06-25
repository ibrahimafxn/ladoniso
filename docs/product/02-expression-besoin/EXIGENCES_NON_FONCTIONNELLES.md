---
id: NFR-001
titre: Exigences non fonctionnelles (NFR)
version: 1.0
date: 2026-05-27
référentiel: ISO 25010
---

# 🛡️ Exigences non fonctionnelles (NFR)

> Classées par dimension ISO 25010. Référencées par les user stories du backlog.

## 1. Performance

| ID | Exigence | Cible | Mesure |
|----|----------|-------|--------|
| NFR-PERF-01 | Latence API p95 | < 500 ms | Métriques Prometheus |
| NFR-PERF-02 | Time-to-interactive mobile | < 3 s sur Android 8 | Lighthouse |
| NFR-PERF-03 | Time-to-first-byte | < 200 ms | Synthetic monitoring |
| NFR-PERF-04 | Chargement dashboard ministère | < 5 s | Tests E2E |
| NFR-PERF-05 | Saisie bulk présences (60 élèves) | < 2 s | UX tests |
| NFR-PERF-06 | Export PDF bulletin | < 5 s | E2E |
| NFR-PERF-07 | Sync offline → online (100 actions) | < 30 s | Tests terrain |

## 2. Sécurité (ISO 27001 / OWASP / RGPD)

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-SEC-01 | Chiffrement données au repos (sensibles) | AES-256-GCM |
| NFR-SEC-02 | Chiffrement données en transit | TLS 1.2-1.3 |
| NFR-SEC-03 | Hashing mot de passe | bcrypt 12+ rounds |
| NFR-SEC-04 | RBAC granulaire | 11 rôles, audit cross-tenant 100% |
| NFR-SEC-05 | MFA obligatoire | DIRECTEUR, ADMIN, ENSEIGNANT |
| NFR-SEC-06 | Audit log immuable | TTL 12 mois, accès lecture seule |
| NFR-SEC-07 | Tests d'intrusion | Annuel (pentest externe) |
| NFR-SEC-08 | Conformité ARTCI / RGPD | AIPD, registre Art.30, opt-in |
| NFR-SEC-09 | OWASP Top 10 | 0 vulnérabilité critique |
| NFR-SEC-10 | Rate limiting login | 5 req/min/IP |

## 3. Disponibilité & fiabilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-DISP-01 | SLO disponibilité production | 99.5% mensuel |
| NFR-DISP-02 | RPO (Recovery Point Objective) | ≤ 1 heure |
| NFR-DISP-03 | RTO (Recovery Time Objective) | ≤ 4 heures |
| NFR-DISP-04 | Backups quotidiens | Conservés 30 jours min |
| NFR-DISP-05 | Monitoring temps réel | Prometheus + alertes |
| NFR-DISP-06 | Plan de reprise (PRA) | Documenté et testé |

## 4. Scalabilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-SCAL-01 | Capacité base | 4M+ élèves |
| NFR-SCAL-02 | Établissements | 16 000+ |
| NFR-SCAL-03 | Utilisateurs concurrents | 50 000+ |
| NFR-SCAL-04 | Charge requêtes / seconde | 5 000 RPS pic |
| NFR-SCAL-05 | Sharding MongoDB | Préparé V2 |

## 5. Maintenabilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-MAINT-01 | Couverture tests backend | ≥ 85% stmts |
| NFR-MAINT-02 | Couverture tests frontend | ≥ 80% stmts |
| NFR-MAINT-03 | Documentation API | OpenAPI 3.1 |
| NFR-MAINT-04 | ADR pour décisions structurantes | Obligatoire |
| NFR-MAINT-05 | Score Sonar | Note A |

## 6. Compatibilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-COMP-01 | Navigateurs supportés | Chrome/Firefox/Safari/Edge (2 dernières versions majeures) |
| NFR-COMP-02 | Mobile (PWA) | Android 8+ / iOS 14+ |
| NFR-COMP-03 | Connectivité minimale | 2G EDGE fonctionnel en lecture |
| NFR-COMP-04 | Mode hors-ligne | Saisie présences (cf. US-MOB-03) |

## 7. Ergonomie / Accessibilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-UX-01 | Mobile-first | Toutes les vues utilisateurs |
| NFR-UX-02 | Accessibilité | WCAG 2.2 AA |
| NFR-UX-03 | Langues | FR (V1) ; dioula, baoulé, anglais (V2) |
| NFR-UX-04 | Score Lighthouse PWA | ≥ 85 |
| NFR-UX-05 | Score SUS (utilisabilité) | ≥ 75 |
| NFR-UX-06 | Onboarding nouveau parent | ≤ 2 min |

## 8. Conformité légale

| ID | Exigence | Référence |
|----|----------|-----------|
| NFR-LEG-01 | Loi 2013-450 (CI — données perso) | ARTCI |
| NFR-LEG-02 | RGPD (transposition CI) | Art. 15-21, 30, 33, 35 |
| NFR-LEG-03 | Hébergement souverain CI | Décret applicable |
| NFR-LEG-04 | Format DECO bulletins | Modèle officiel MENA-CI |
| NFR-LEG-05 | Référentiel pédagogique | MENA-CI |
| NFR-LEG-06 | Format SIGE | Schéma DISI v2.x |

## 9. Observabilité

| ID | Exigence | Cible |
|----|----------|-------|
| NFR-OBS-01 | Logs structurés | JSON, niveau, requestId |
| NFR-OBS-02 | Métriques | Prometheus (http, business, custom) |
| NFR-OBS-03 | Traces distribuées | OpenTelemetry (V2) |
| NFR-OBS-04 | Dashboards | Grafana |
| NFR-OBS-05 | Alertes | PagerDuty / équivalent local |
