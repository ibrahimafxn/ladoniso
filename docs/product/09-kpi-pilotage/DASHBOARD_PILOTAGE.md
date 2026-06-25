---
id: KPI-DASHBOARD
titre: Dashboard de pilotage Donisô (consolidé)
version: 1.0
date: 2026-05-28
audience: PO, CdP, Sponsor, COPIL
fréquence: live + revue mensuelle COPIL
---

# 🖥️ Dashboard de pilotage consolidé

## 1. Vue d'ensemble (1 page A4)

> Cette vue est destinée au COPIL mensuel. Elle agrège les KPI critiques en une page.

```
┌─────────────────────────────────────────────────────────────────┐
│                        DONISÔ — DASHBOARD                       │
│                          [mois en cours]                        │
├──────────────────┬─────────────────┬───────────────────────────┤
│  🎯 NSM          │  📊 Vélocité    │  ✅ Jalons R1.0           │
│  WAU élèves      │  pts livrés     │  X/6 livrés à date        │
│  X / Y (cible)   │  Z (engagés W)  │  Prochain : 2026-MM-DD    │
├──────────────────┼─────────────────┼───────────────────────────┤
│  💰 EVM          │  🐛 Bugs        │  ⚠️ Risques               │
│  CPI: 0,XX       │  P1: X (cible 0)│  Critiques (P×I≥16): X    │
│  SPI: 0,XX       │  P2: Y          │  Nouveaux ce mois: Z      │
├──────────────────┼─────────────────┼───────────────────────────┤
│  ⏱️ Uptime 30j   │  🔒 Sécu        │  📜 Conformité            │
│  X,X%            │  CVE crit: 0    │  ARTCI: ⏳ Y/8 actions    │
│  (SLO 99,5%)     │  Audit OK ✓     │  AIPD: ⏳ X%              │
├──────────────────┴─────────────────┴───────────────────────────┤
│  📈 Tendance vélocité (6 sprints)                              │
│  [graphique ASCII / Mermaid]                                    │
└─────────────────────────────────────────────────────────────────┘
```

## 2. Onglets détaillés

### 2.1 Onglet "Produit"
- NSM + dérivés (HEART, AARRR)
- KPI par module
- NPS / SUS dernière mesure
- Top retours utilisateurs (verbatim)
- → voir [KPI_PRODUIT](KPI_PRODUIT.md)

### 2.2 Onglet "Projet"
- EVM (PV, EV, AC, CPI, SPI)
- Avancement jalons R0.x
- Burn-up macro R1.0
- → voir [KPI_PROJET](KPI_PROJET.md)

### 2.3 Onglet "Qualité"
- Couverture tests
- Bugs ouverts par sévérité
- Escape rate
- DORA metrics
- → voir [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md)

### 2.4 Onglet "Technique / SRE"
- SLO en temps réel
- Error budget restant
- Alertes ouvertes
- Charge infra
- → voir [KPI_TECHNIQUE](KPI_TECHNIQUE.md)

### 2.5 Onglet "Métier / Impact"
- KPI éducatifs (étude d'impact)
- Adoption par DREN
- Comparaison écoles équipées vs témoins
- → voir [KPI_METIER](KPI_METIER.md)

### 2.6 Onglet "Risques & Conformité"
- Heatmap risques (P×I)
- Top 5 risques actifs
- Avancement plan ARTCI
- Avancement plan RGPD
- → voir [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md) + [ARTCI](../10-conformite/ARTCI.md)

## 3. Stack technique du dashboard

| Composant | Outil | Source |
|-----------|-------|--------|
| Métriques temps réel | Grafana | Prometheus + Loki + Tempo |
| KPI projet (EVM) | Notion ou Sheets | Saisie manuelle CdP |
| KPI produit | PostHog / Plausible | Analytics produit |
| KPI métier | Mongo aggregations + Mongo Charts | Données produit |
| KPI qualité | SonarCloud + Codecov + Jest | Pipelines |
| Reporting agrégé | Markdown auto-généré | Script `scripts/dashboard.ts` (à créer) |

## 4. URLs (à compléter)

| Vue | URL |
|-----|-----|
| Grafana ops | `grafana.doniso.internal/d/ops-overview` |
| Grafana qualité | `grafana.doniso.internal/d/quality` |
| PostHog produit | `posthog.doniso.internal/dashboard/produit` |
| Notion projet | `notion.so/doniso/pilotage-projet` |
| Dashboard public ministère | `donise.ci/data/public` (TBD) |

## 5. Calendrier de revue

| Cadence | Audience | Format | Durée |
|---------|---------|--------|-------|
| Live (24/7) | OPS, équipe | Grafana | — |
| Daily (équipe) | Équipe Dev | Daily Scrum | 15 min |
| Hebdo (PO) | PO + SM | Snapshot Notion | 30 min |
| Bi-mensuel (COPROJ) | Sponsor + équipe | Slides | 30 min |
| Mensuel (COPIL) | Direction + MENET | Dashboard 1 page | 1h |
| Trimestriel (Sponsor) | Sponsor seul | Rapport 5 pages | 1h |
| Trimestriel (public) | MENET-FP + DREN | Rapport public | — |

## 6. Versionning du dashboard

Toute modification structurelle du dashboard (ajout/retrait de KPI) :
- Discutée en COPIL
- Validée par PO
- Tracée dans l'historique ci-dessous

## Historique

| Date | Modif | Auteur |
|------|-------|--------|
| 2026-05-28 | Création | PO |

## Liens

- [KPI_PRODUIT](KPI_PRODUIT.md)
- [KPI_PROJET](KPI_PROJET.md)
- [KPI_TECHNIQUE](KPI_TECHNIQUE.md)
- [KPI_METIER](KPI_METIER.md)
- [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md)
