---
id: RACI-001
titre: Matrice RACI — Projet Doniso
version: 1.0
date: 2026-05-27
statut: DRAFT
---

# 🧩 Matrice RACI — Projet Doniso

> **R** = Responsible (réalise) — **A** = Accountable (rend des comptes, 1 seul) — **C** = Consulted (consulté) — **I** = Informed (informé)

## 1. Légende des rôles

| Code | Rôle |
|------|------|
| SPO | Sponsor MENET-FP |
| CDP | Chef de projet MIAGE |
| PO  | Product Owner |
| SM  | Scrum Master |
| LD  | Lead Dev |
| BE  | Devs Backend |
| FE  | Devs Frontend |
| QA  | Quality Assurance |
| OPS | DevOps / Exploitation |
| UX  | UX/UI Designer |
| RSSI| Responsable Sécurité SI |
| DPO | Délégué Protection des Données |
| DISI| Direction Informatique MENET |
| DREN| Direction Régionale Éducation |

## 2. Macro-activités projet

| Activité | SPO | CDP | PO | SM | LD | BE | FE | QA | OPS | UX | RSSI | DPO | DISI |
|----------|-----|-----|-----|----|----|----|----|-----|-----|----|------|-----|------|
| Définition vision produit | A | C | R | I | I | I | I | I | I | C | C | C | C |
| Charte projet | A | R | C | I | I | I | I | I | I | I | C | C | C |
| Cadrage budgétaire | A | R | C | I | I | I | I | I | I | I | C | C | I |
| Recrutement équipe | I | A,R | C | C | C | I | I | I | I | I | I | I | I |
| Plan management projet | I | A,R | C | C | I | I | I | I | I | I | C | C | I |
| Roadmap produit | I | A | R | C | C | I | I | I | I | C | I | I | C |
| Backlog produit (epics, stories) | I | C | A,R | C | C | I | I | I | I | C | I | I | C |
| Priorisation backlog | I | C | A,R | C | C | I | I | I | I | I | I | I | I |
| Définition exigences NFR | I | C | C | I | A,R | C | C | C | C | C | C | C | C |
| Architecture technique (C4) | I | I | C | I | A,R | C | C | C | C | I | C | I | C |
| ADR (décisions d'architecture) | I | I | C | I | A,R | C | C | I | C | I | C | I | C |
| Conception détaillée | I | I | C | I | A | R | R | C | C | C | C | C | I |
| Développement backend | I | I | C | I | A | R | I | I | C | I | C | C | I |
| Développement frontend | I | I | C | I | A | I | R | I | I | C | I | I | I |
| Plan de tests | I | I | C | I | C | C | C | A,R | C | I | C | C | I |
| Tests unitaires | I | I | I | I | A | R | R | C | I | I | I | I | I |
| Tests d'intégration | I | I | C | I | C | C | C | A,R | C | I | I | I | I |
| Recette fonctionnelle (UAT) | C | A | R | I | C | C | C | C | I | C | C | C | C |
| Audit sécurité | I | I | C | I | C | C | C | C | C | I | A,R | C | I |
| Conformité ARTCI / RGPD | I | C | C | I | C | C | C | I | I | I | C | A,R | I |
| Déploiement préproduction | I | I | C | I | C | C | C | C | A,R | I | C | I | I |
| Déploiement production | A | C | C | I | C | I | I | C | R | I | C | C | C |
| Plan de reprise activité (PRA) | I | C | I | I | C | I | I | I | A,R | I | C | I | I |
| Intégration SIGE | I | C | C | I | A | R | I | C | C | I | C | I | C,R |
| Plan de formation utilisateurs | A | R | C | I | I | I | I | I | I | C | I | I | C |
| Communication aux écoles pilotes | A | R | C | I | I | I | I | I | I | C | I | I | I |
| Reporting COPIL | A | R | C | I | I | I | I | I | I | I | I | I | I |

## 3. Activités Scrum

| Cérémonie | SPO | CDP | PO | SM | Équipe |
|-----------|-----|-----|-----|----|---------|
| Sprint planning | I | I | A,R | R | R |
| Daily Scrum | I | I | C | A,R | R |
| Sprint review | I | I | A,R | R | R |
| Sprint rétrospective | I | I | C | A,R | R |
| Raffinement backlog | I | I | A,R | C | C |

## 4. Régles d'application

- **Un seul A par ligne** (principe RACI strict).
- Toute zone grise → arbitrage CdP en COPROJ.
- Mise à jour : à chaque évolution d'organisation, au minimum tous les 6 mois.
