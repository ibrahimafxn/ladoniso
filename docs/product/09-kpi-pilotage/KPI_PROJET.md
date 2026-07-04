---
id: KPI-PROJET
titre: KPI projet Donisô (pilotage CdP / PMBOK)
version: 1.0
date: 2026-05-28
référentiels: [PMBOK 7e, EVM, DORA]
fréquence: hebdo (CdP) + mensuel (COPIL) + trimestriel (Sponsor)
---

# 📐 KPI projet (vue CdP)

## 1. Pilotage coûts (Earned Value Management)

| Indicateur | Formule | Interprétation | Cible |
|-----------|---------|----------------|-------|
| **PV** Planned Value | Budget planifié à date | Référence | — |
| **EV** Earned Value | Valeur du travail réalisé | Avancement réel | — |
| **AC** Actual Cost | Coût réellement engagé | Conso budget | — |
| **CV** = EV − AC | Variance coût | > 0 = sous-budget | ≥ 0 |
| **SV** = EV − PV | Variance schedule | > 0 = en avance | ≥ 0 |
| **CPI** = EV / AC | Cost Performance Index | > 1 = bien | ≥ 0,95 |
| **SPI** = EV / PV | Schedule Performance Index | > 1 = bien | ≥ 0,90 |
| **EAC** = BAC / CPI | Estimate At Completion | Coût total prévu | ≤ BAC × 1,1 |
| **VAC** = BAC − EAC | Variance At Completion | > 0 = dans budget | ≥ 0 |

> BAC (Budget At Completion) = budget total projet. EAC mis à jour mensuellement.

## 2. Pilotage planning

| KPI | Cible | Source |
|-----|-------|--------|
| % jalons R0.x livrés à date | ≥ 90% | [ROADMAP](../05-roadmap/ROADMAP_2026.md) |
| Délai moyen retard jalon | < 2 semaines | Gantt |
| % livrables (L1-L7) à date | ≥ 90% | [CHARTE](../00-pilotage-projet/CHARTE_PROJET.md) |

## 3. Pilotage qualité (cf. ISO 25010)

Voir [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md) — synthèse :
- Bugs P1 ouverts : 0
- Escape rate : < 10%
- Couverture : back ≥ 80%, front ≥ 70%

## 4. Pilotage risques

| KPI | Cible |
|-----|-------|
| Nb risques actifs (P×I) | < 20 |
| Nb risques critiques (P×I ≥ 16) | < 3 |
| Délai moyen réponse risque critique | < 5 jours |
| % risques mitigés ce trimestre | ≥ 30% |

Voir [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md).

## 5. Pilotage équipe

| KPI | Cible | Mesure |
|-----|-------|--------|
| Vélocité moyenne (3 sprints) | stable ±15% | Jira |
| Predictability (livré/engagé) | ≥ 85% | Jira |
| Turnover équipe | < 10% / an | RH |
| Présence aux cérémonies | ≥ 95% | SM |
| ROTI moyen retro | ≥ 3,5/5 | Retro |
| Satisfaction équipe (eNPS) | ≥ +20 | Enquête trim. |

## 6. Pilotage DORA (DevOps)

| KPI | Cible | Niveau actuel |
|-----|-------|---------------|
| Deployment frequency | ≥ 1/semaine | High |
| Lead time for changes | < 1 semaine | High |
| Change failure rate | < 15% | High |
| Time to restore service | < 4h | High |

Voir [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md) §5.

## 7. Pilotage parties prenantes

| KPI | Cible |
|-----|-------|
| COPIL tenus selon planning | 100% |
| Délai diffusion PV COPIL | < 5j ouvré |
| % décisions COPIL exécutées dans le délai | ≥ 90% |
| Nb stakeholders en attente d'info | 0 (cf. plan comm) |

## 8. Pilotage conformité

| KPI | Cible | Échéance |
|-----|-------|---------|
| AIPD réalisée | 100% traitements à risque | 2026-09 |
| Récépissé ARTCI | obtenu | 2026-10-31 |
| Audit RSSI annuel | réalisé | 2026-12 |
| Politique sécurité validée | signée | 2026-08 |

## 9. Dashboard

Tableau de bord projet consolidé dans :
- Fichier Excel/Sheets PV/EV/AC mis à jour mensuel par CdP
- Dashboard Notion (vue stakeholders)
- Voir [DASHBOARD_PILOTAGE](DASHBOARD_PILOTAGE.md)

## 10. Reporting

| Destinataire | Fréquence | Format | Contenu |
|--------------|-----------|--------|---------|
| Équipe | Hebdo | Daily + board | Burn-down, bloqueurs |
| PO + SM | Hebdo | Email + dashboard | Vélocité, qualité |
| COPROJ | Bi-mensuel | Slides 10 min | Avancement, risques |
| COPIL | Mensuel | Slides 30 min | EVM, jalons, risques, décisions |
| Sponsor | Trimestriel | Rapport 5p | OKR, EVM macro, GO/NO-GO |
| Ministère / DREN | Trimestriel | Rapport public | KPI produit pilote |

## Liens

- [PLAN_MANAGEMENT_PROJET](../00-pilotage-projet/PLAN_MANAGEMENT_PROJET.md)
- [CHARTE_PROJET](../00-pilotage-projet/CHARTE_PROJET.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md)
- [ROADMAP_2026](../05-roadmap/ROADMAP_2026.md)
- [KPI_PRODUIT](KPI_PRODUIT.md)
- [METRIQUES_QUALITE](../08-qualite-tests/METRIQUES_QUALITE.md)
