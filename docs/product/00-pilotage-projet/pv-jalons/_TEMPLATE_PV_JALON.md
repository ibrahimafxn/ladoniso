---
id: PV-JALON-TEMPLATE
titre: Template — PV de revue de jalon (gate)
version: 1.0
date: 2026-05-29
référentiels: [PMBOK, PRINCE2]
owner: CdP + Sponsor
usage: instancier en `PV-M<XX>-YYYY-MM-DD.md` à chaque revue de jalon
---

# 📋 PV de revue de jalon — M`XX` `<titre>` — `YYYY-MM-DD`

> Instancier ce template à chaque revue de jalon en COPIL. Renommer en `PV-M<XX>-YYYY-MM-DD.md`.

## 1. Identification

| Champ | Valeur |
|-------|--------|
| **Jalon** | M`XX` — `<titre>` |
| **Date prévue** | `YYYY-MM-DD` |
| **Date réelle** | `YYYY-MM-DD` |
| **Délai** | `+/- X jours` (à date prévue) |
| **Instance** | COPIL Donisô |
| **Lieu** | Présentiel / Visio |
| **Référence** | PV-M`XX`-`YYYY-MM-DD` |

## 2. Participants COPIL

| Rôle | Nom | Présent |
|------|-----|:-------:|
| Sponsor | … | ⚪ |
| CdP | I. Coulibaly | ⚪ |
| PO | I. Coulibaly | ⚪ |
| Lead Dev | … | ⚪ |
| RSSI | … | ⚪ |
| DPO | … | ⚪ |
| OPS Lead | … | ⚪ |
| Représentant MENET-FP | … | ⚪ |
| Représentant DREN (selon jalon) | … | ⚪ |
| Représentant école pilote (selon jalon) | … | ⚪ |
| Auditeur tiers (si recette officielle) | … | ⚪ |

## 3. Rappel du jalon

### 3.1 Objectif
> [Objectif principal du jalon, cf. [JALONS_LIVRABLES](../../05-roadmap/JALONS_LIVRABLES.md)]

### 3.2 Critères de passage prévus
- [ ] Critère 1 (cf. JALONS_LIVRABLES)
- [ ] Critère 2
- [ ] …

### 3.3 Livrables attendus
- Livrable 1 (référence document)
- Livrable 2
- …

## 4. État des critères de passage

| # | Critère | Statut | Évidence / référence |
|---|---------|:------:|----------------------|
| 1 | … | ✅ / ⚠️ / ❌ | [lien document / PV] |
| 2 | … | ✅ / ⚠️ / ❌ | … |
| 3 | … | … | … |
| … | … | … | … |

**Synthèse** : `N/total` critères validés (`%`).

## 5. Livrables présentés

| Livrable | Auteur | Statut | Lien |
|----------|--------|:------:|------|
| Livrable 1 | … | DRAFT / REVIEW / APPROVED | [lien] |
| Livrable 2 | … | … | [lien] |

## 6. Synthèse des KPI à la date du jalon

| KPI | Cible | Mesuré | Statut |
|-----|-------|--------|:------:|
| CPI (EVM) | ≥ 0,95 | … | … |
| SPI (EVM) | ≥ 0,90 | … | … |
| Bugs P1 ouverts | 0 | … | … |
| Couverture tests back | ≥ 80% | … | … |
| Vélocité moyenne (3 sprints) | stable ±15% | … | … |
| Uptime 30j | ≥ 99,5% | … | … |
| `<autres KPI selon jalon>` | … | … | … |

Référence : [KPI_PROJET](../../09-kpi-pilotage/KPI_PROJET.md), [DASHBOARD_PILOTAGE](../../09-kpi-pilotage/DASHBOARD_PILOTAGE.md).

## 7. Risques actifs

| Risque | P × I | Évolution depuis dernier COPIL | Action |
|--------|:-----:|------------------------------|--------|
| R-`NNN` … | … | ↑ / ↓ / → | … |

Référence : [REGISTRE_RISQUES](../REGISTRE_RISQUES.md).

## 8. Décisions soumises au COPIL

### 8.1 Décision : Passage du jalon

> ☐ ✅ **GO** — jalon validé, on passe à la phase suivante
> ☐ ⚠️ **CONDITIONNEL** — passage avec conditions / réserves (cf. §9)
> ☐ ❌ **NO-GO** — jalon non validé, plan de remédiation requis (cf. §10)

### 8.2 Autres décisions soumises
| # | Décision | Vote | Référence registre |
|---|---------|:----:|---------------------|
| D-`NNN` | … | Accordée / Rejetée / Reportée | [REGISTRE_DECISIONS](../REGISTRE_DECISIONS.md) |

## 9. Conditions / réserves (si CONDITIONNEL)

| # | Condition | Owner | Échéance levée | Statut |
|---|-----------|-------|---------------|--------|
| C1 | … | … | YYYY-MM-DD | ⚪ |
| C2 | … | … | YYYY-MM-DD | ⚪ |

**Date prévue de levée** : `YYYY-MM-DD`
**Mécanisme de validation** : revue COPIL ad-hoc / décision Sponsor seul / autre

## 10. Plan de remédiation (si NO-GO)

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| R1 | … | … | YYYY-MM-DD | ⚪ |
| R2 | … | … | YYYY-MM-DD | ⚪ |

**Date prévue de re-revue** : `YYYY-MM-DD`

## 11. Décisions stratégiques (hors passage jalon)

| # | Décision | Owner | Échéance |
|---|---------|-------|----------|
| … | … | … | … |

Les décisions structurantes sont reportées dans [REGISTRE_DECISIONS](../REGISTRE_DECISIONS.md).

## 12. Actions de sortie

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| A1 | … | … | YYYY-MM-DD | ⚪ |
| A2 | … | … | YYYY-MM-DD | ⚪ |
| A3 | … | … | YYYY-MM-DD | ⚪ |

## 13. Communication post-COPIL

- [ ] Communication équipe (Slack + email)
- [ ] Communication parties prenantes (selon [PLAN_COMMUNICATION](../PLAN_COMMUNICATION.md))
- [ ] Communication publique (si jalon visible — média, communiqué)
- [ ] Mise à jour [JALONS_LIVRABLES](../../05-roadmap/JALONS_LIVRABLES.md) (statut)
- [ ] Mise à jour roadmap publique (si modification)

## 14. Prochain jalon

- **Référence** : M`XX+1` — `<titre>`
- **Date cible** : `YYYY-MM-DD`
- **Critères principaux** : voir [JALONS_LIVRABLES](../../05-roadmap/JALONS_LIVRABLES.md)

## 15. Signatures

| Rôle | Nom | Avis | Date | Signature |
|------|-----|------|------|----------|
| Sponsor | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| CdP / PO | I. Coulibaly | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| Représentant MENET-FP | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| RSSI (si jalon sécu / ARTCI) | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| Auditeur tiers (si applicable) | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |

---

## Annexes

- Slides de présentation
- Démos enregistrées (le cas échéant)
- Rapports d'audit (le cas échéant)

## Liens

- [JALONS_LIVRABLES](../../05-roadmap/JALONS_LIVRABLES.md)
- [PLAN_MANAGEMENT_PROJET](../PLAN_MANAGEMENT_PROJET.md)
- [REGISTRE_DECISIONS](../REGISTRE_DECISIONS.md)
- [REGISTRE_RISQUES](../REGISTRE_RISQUES.md)
- [KPI_PROJET](../../09-kpi-pilotage/KPI_PROJET.md)
- [DASHBOARD_PILOTAGE](../../09-kpi-pilotage/DASHBOARD_PILOTAGE.md)
