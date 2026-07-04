---
id: PMP-001
titre: Plan de management du projet (PMP)
version: 1.0
date: 2026-05-27
statut: DRAFT
référence: PMBOK 7e édition
---

# 🧭 Plan de management du projet (PMP)

> Document de référence opérationnelle. Décrit **comment** le projet est piloté (organisation, méthodes, outils, contrôles).

## 1. Organisation

### 1.1 Structure projet

```mermaid
graph TD
  S[Sponsor MENET-FP] --> COP[COPIL — Comité de pilotage]
  COP --> CDP[Chef de projet MIAGE]
  CDP --> SM[Scrum Master]
  CDP --> PO[Product Owner]
  SM --> EQ[Équipe de réalisation]
  PO --> EQ
  CDP --> RSSI[RSSI]
  CDP --> DPO[DPO ARTCI/RGPD]
  EQ --> DEV[Devs Backend NestJS]
  EQ --> FRT[Devs Frontend Angular]
  EQ --> QA[QA]
  EQ --> OPS[DevOps]
  EQ --> UX[UX/UI]
```

### 1.2 Comitologie

| Instance | Fréquence | Participants | Décisions |
|----------|-----------|--------------|-----------|
| **COPIL** | Mensuel | Sponsor, CdP, MOA, MOE, DISI | Orientations stratégiques, jalons, budget |
| **COPROJ** | Bi-hebdo | CdP, PO, SM, Lead Dev, RSSI | Avancement, risques, arbitrages techniques |
| **Sprint planning** | Bi-hebdo (lundi S1) | PO, SM, équipe | Engagement sprint |
| **Daily Scrum** | Quotidien (15 min) | SM, équipe | Synchronisation |
| **Sprint review** | Bi-hebdo (vendredi S2) | PO, SM, équipe, stakeholders | Démo, validation incréments |
| **Sprint rétrospective** | Bi-hebdo (vendredi S2) | SM, équipe | Amélioration continue |
| **Revue MOA** | Mensuel | CdP, PO, représentants utilisateurs (directions écoles, parents pilotes) | Validation expression de besoin |

## 2. Méthodologie

### 2.1 Cadre hybride **PMP + Scrum + cycle en V**

- **Macro (PMP/PRINCE2)** : phases, jalons, gates de validation entre phases (initialisation, conception, réalisation, recette, déploiement, exploitation).
- **Micro (Scrum)** : sprints de 2 semaines, backlog produit, cérémonies.
- **Qualité (cycle en V)** : tests unitaires ↔ exigences détaillées, tests d'intégration ↔ conception, recette ↔ expression de besoin.

### 2.2 Définition de l'avancement

- **Sprint en cours** : burn-down chart + vélocité.
- **Releases** : burn-up chart sur l'année scolaire.
- **EVM** (Earned Value Management) : SPI / CPI calculés mensuellement pour reporting COPIL.

## 3. Gestion du périmètre

- Toute évolution du périmètre → **demande de changement (CR)** soumise au COPROJ.
- CR analysé : impact (charge, délai, coût, risque) → décision COPIL si > seuil (ex : 5 j-h ou 500 k FCFA).
- Tracking : fichier [CHANGE_REQUESTS.md](CHANGE_REQUESTS.md) (à créer à la première CR).

## 4. Gestion du calendrier

### 4.1 Phasage macro

| Phase | Début | Fin | Livrables clés |
|-------|-------|-----|----------------|
| Initialisation | 2026-03-20 | 2026-03-31 | Charte, équipe constituée |
| Cadrage MOA | 2026-04-01 | 2026-04-30 | CdC, exigences, personas |
| Conception | 2026-04-15 | 2026-05-31 | Architecture C4, ADR, MCD |
| Réalisation MVP | 2026-03-21 | 2026-06-30 | MVP 10 modules (déjà livré) |
| Pilote école | 2026-05-25 | 2026-07-31 | La Coccinelle Montessori |
| Réalisation V1 | 2026-06-01 | 2027-06-30 | Modules Évaluations, Bulletins, DREN, SIGE |
| Recette / UAT | 2027-04-01 | 2027-07-31 | PV recette signés |
| Déploiement national | 2027-08-01 | 2027-09-30 | 1 000 écoles |
| Exploitation / TMA | 2027-10-01 | Continu | SLO 99.5%, support N1/N2/N3 |

### 4.2 Outil de planification

- **Niveau macro** : `docs/product/05-roadmap/ROADMAP_2026.md` (markdown) + diagramme Gantt mermaid.
- **Niveau sprint** : Jira (à intégrer) — backlog Epics/Stories.
- **Niveau quotidien** : tableau Kanban Jira.

## 5. Gestion des coûts

- Budget prévisionnel : à valider COPIL.
- Suivi : tableur mensuel + reporting EVM en COPIL.
- Postes : RH, hébergement, licences, formation, communication.

## 6. Gestion de la qualité

- Référentiel : ISO 25010 (qualité logicielle), ISO 27001 (sécurité), RGPD/ARTCI.
- Plan qualité détaillé : [PLAN_QUALITE.md](PLAN_QUALITE.md).
- Indicateurs : couverture tests ≥ 85%, 0 vuln critique, SLO disponibilité 99.5%.

## 7. Gestion des risques

- Voir [REGISTRE_RISQUES.md](REGISTRE_RISQUES.md).
- Revue : à chaque COPROJ (bi-hebdo).
- Plan de mitigation systématique pour tout risque criticité 🔴.

## 8. Gestion des ressources humaines

- Équipe initiale : CdP + 2 backend + 2 frontend + 1 QA + 1 DevOps + 1 UX.
- Plan de montée en charge corrélé au phasage (cf. §4.1).
- Matrice de compétences : [RACI.md](RACI.md).

## 9. Gestion des communications

- Voir [PLAN_COMMUNICATION.md](PLAN_COMMUNICATION.md).
- Canaux : email (officiel), Slack/Teams (opérationnel), Jira (suivi), wiki (référence).

## 10. Gestion des achats et fournisseurs

- Hébergement souverain CI : à contractualiser (appel d'offres).
- Passerelles SMS opérateurs CI : Orange / MTN / Moov.
- Passerelles Mobile Money : Wave / Orange Money / MTN Money.

## 11. Gestion des parties prenantes

- Voir [STAKEHOLDERS.md](STAKEHOLDERS.md) + matrice influence/intérêt.
- Plan d'engagement : communications adaptées par segment.

## 12. Clôture du projet

- Critères : tous les jalons validés, recette signée, transfert TMA effectif.
- Livrables de clôture : bilan projet, capitalisation, REX, archivage documentaire.
