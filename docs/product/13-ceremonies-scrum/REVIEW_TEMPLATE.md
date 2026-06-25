---
id: CER-REVIEW-TEMPLATE
titre: Template Sprint Review (Démo)
version: 1.0
date: 2026-05-28
type: cérémonie
durée_max: 2h (sprint 2 semaines) / 4h (sprint 4 semaines)
participants: [PO, SM, Équipe Dev, QA, Stakeholders métier, Sponsor (optionnel)]
---

# 🎬 Sprint Review — Sprint N

## 1. Méta

| Champ | Valeur |
|-------|--------|
| **Sprint** | S-NN |
| **Période** | YYYY-MM-DD → YYYY-MM-DD |
| **Animateur** | PO |
| **Participants** | … (liste) |
| **Stakeholders externes** | … (DREN, DGPE, direction école pilote…) |

## 2. Rappel de l'objectif de sprint

> **Sprint Goal initial** :
> _« … »_

**Atteint** : ✅ Oui / ⚠️ Partiel / ❌ Non — Justification : …

## 3. Démonstration

> Présentée par les développeurs eux-mêmes, en environnement de recette (pas de slides — produit réel).

| US | Démo par | Statut | Feedback stakeholder | Notes |
|----|---------|--------|---------------------|-------|
| US-XX-01 | BE-01 + FE-01 | ✅ Fait | « Très bien, ajouter export PDF » | Backlog item créé |
| US-XX-02 | … | ⚠️ Partiel | « Manque X » | Reporté sprint suivant |
| US-XX-03 | … | ❌ Non livré | — | Replanifié + analyse retro |

## 4. Métriques de sprint

| Indicateur | Valeur | Cible | Tendance |
|-----------|--------|-------|----------|
| Vélocité réalisée | … pts | … pts engagés | ↑ / ↓ / → |
| Stories terminées | … / … | 100% engagement | … |
| Bugs ouverts en sprint | … | < 5 | … |
| Bugs résolus en sprint | … | ≥ ouverts | … |
| Couverture tests | …% | ≥ 80% (back) | … |
| Lead time moyen | … j | < 5 j | … |
| Dette technique (TODO) | … | stable | … |

## 5. Évolution du produit (release notes)

### ✨ Nouveautés (user-facing)
- US-XX-01 : Les parents peuvent désormais consulter le carnet de compétences en PDF.
- …

### 🔧 Améliorations
- …

### 🐛 Corrections
- …

### ⚙️ Technique (non user-facing)
- ADR-002 acceptée
- Refonte index Mongo (perf -40% p95)

## 6. Évolution du backlog produit

| Type | Items |
|------|-------|
| Stories ajoutées | …, …, … |
| Stories retirées | …, …, … |
| Priorités modifiées | …, …, … |
| Découpages | …, …, … |

## 7. Retours stakeholders (verbatim)

> « Citer fidèlement les retours métier — utile pour ajustements roadmap »

- DREN : « … »
- Directeur école pilote : « … »
- DGPE : « … »

## 8. Décisions prises

| Décision | Raison | Impact backlog | Owner |
|----------|--------|---------------|-------|
| Prioriser US-XX-04 | Pression DGPE | Avancée 2 sprints | PO |
| Abandonner US-YY-02 | Pas de valeur prouvée | Retirée du backlog | PO |

## 9. Prochain sprint (avant-goût)

> Présenté brièvement par le PO en fin de séance.

- Objectif pressenti : …
- Top 3 stories candidates : …, …, …

## 10. Communications externes post-review

- [ ] Mise à jour roadmap publique
- [ ] Note d'information envoyée aux directeurs d'école pilote
- [ ] Mise à jour `CHANGELOG.md` produit

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| YYYY-MM-DD | Sprint Review S-NN | PO |
