---
id: QA-METRIQUES
titre: Métriques qualité produit & tests
version: 1.0
date: 2026-05-28
référentiel: ISO 25010
fréquence: hebdomadaire (QA Lead → PO + Sponsor)
---

# 📊 Métriques qualité

## 1. Indicateurs produit (qualité perçue — ISO 25010)

| Dimension ISO 25010 | KPI | Cible | Source |
|---------------------|-----|-------|--------|
| **Functional suitability** | Bugs P1+P2 ouverts | < 5 | Jira |
| **Performance efficiency** | Latence p95 API | < 500ms | Grafana |
| **Compatibility** | Navigateurs supportés | Chrome/FF/Safari/Edge 2 last | Manuel |
| **Usability (SUS score)** | SUS ≥ 70 | ≥ 70 | Enquête pilote |
| **Reliability** | Uptime 30j | ≥ 99,5% | Uptime monitor |
| **Security** | CVE critiques ouvertes | 0 | Snyk + Dependabot |
| **Maintainability** | Dette SQALE | < 5j | SonarQube |
| **Portability** | PWA score Lighthouse | ≥ 90 | Lighthouse CI |

## 2. Indicateurs tests (qualité du processus)

| KPI | Cible | Fréquence | Source |
|-----|-------|-----------|--------|
| Couverture back | ≥ 80% | À chaque PR | Jest + Codecov |
| Couverture front | ≥ 70% | À chaque PR | Karma + Codecov |
| Tests E2E pass rate | 100% sur main | À chaque push main | Cypress |
| Tests flaky | < 2% | Mensuel | Cypress Dashboard |
| Durée CI | < 30 min | À chaque push | GitHub Actions |
| MTTR test failure | < 1j | — | Jira |

## 3. Indicateurs livraison

| KPI | Cible | Fréquence |
|-----|-------|-----------|
| Vélocité moyenne | stable ±15% | Mensuel |
| Predictability (livré/engagé) | ≥ 85% | Mensuel |
| Lead time PR → merge | < 24h | Hebdo |
| Lead time idea → prod | < 6 sprints | Trimestriel |
| Deployment frequency | ≥ 1/semaine | Hebdo |
| Change failure rate | < 15% | Mensuel |
| MTTR incident production | < 4h | Incident |

## 4. Indicateurs bugs

### 4.1 Taux d'évasion (escape rate)

```
Escape rate = (bugs trouvés en prod) / (bugs trouvés en prod + bugs trouvés en recette)
```

**Cible : < 10%** (90% des bugs détectés AVANT la production).

### 4.2 Taux de réouverture

```
Reopen rate = bugs réouverts / bugs fermés
```

**Cible : < 5%**.

### 4.3 Distribution par sévérité

| Sévérité | Distribution cible | Délai résolution cible |
|---------|-------------------|----------------------|
| P1 Critique | < 5% | < 1j |
| P2 Majeur | < 25% | < 1 sprint |
| P3 Mineur | ~ 70% | < 3 sprints |

## 5. Indicateurs DORA (DevOps Research & Assessment)

| KPI DORA | Cible Elite | Constaté Donisô |
|---------|-------------|----------------|
| Deployment frequency | > 1/jour | … |
| Lead time for changes | < 1 jour | … |
| Change failure rate | < 5% | … |
| Time to restore service | < 1h | … |

**Note** : étant en phase pré-production, Donisô vise actuellement le niveau **High** (1/semaine, < 1 semaine, < 15%, < 4h) avec progression vers **Elite** post-pilote.

## 6. Indicateurs satisfaction utilisateur

| KPI | Cible | Mesure |
|-----|-------|--------|
| NPS pilote | ≥ +30 | Enquête trimestrielle |
| SUS (System Usability Scale) | ≥ 70 | Enquête semestrielle |
| Taux d'adoption (utilisateurs actifs / inscrits) | ≥ 70% | Analytics |
| Tickets support / utilisateur / mois | < 0,1 | Helpdesk |
| Délai 1er support | < 1 jour ouvré | Helpdesk |

## 7. Dashboard de pilotage

Tous les KPI ci-dessus sont consolidés dans :
- **Dashboard Grafana** : `grafana.doniso/d/quality-overview` (temps réel)
- **Tableau Notion** : reporting hebdo PO → COPIL
- Voir [DASHBOARD_PILOTAGE](../09-kpi-pilotage/DASHBOARD_PILOTAGE.md)

## 8. Seuils d'alerte

| Indicateur | Seuil warning | Seuil critique | Action |
|-----------|---------------|---------------|--------|
| Uptime 7j | < 99,8% | < 99% | Investigation immédiate |
| p95 latence | > 800ms | > 1500ms | OPS alerte |
| Couverture | < 75% | < 65% | PR blocage |
| Bugs P1 ouverts | ≥ 1 | ≥ 3 | War room |
| Tests flaky | > 5% | > 10% | QA priorité 1 |

## 9. Revue mensuelle qualité

Réunion mensuelle (1h) :
- Participants : PO, QA Lead, Lead Dev, SM
- Revue des KPI ci-dessus
- Identification des dérives
- Décision d'actions (max 3)
- PV envoyé au Sponsor

## Liens

- [STRATEGIE_TESTS](STRATEGIE_TESTS.md)
- [PLAN_QUALITE](../00-pilotage-projet/PLAN_QUALITE.md)
- [DASHBOARD_PILOTAGE](../09-kpi-pilotage/DASHBOARD_PILOTAGE.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
