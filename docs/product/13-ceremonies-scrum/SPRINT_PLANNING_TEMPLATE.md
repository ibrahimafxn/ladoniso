---
id: CER-SP-TEMPLATE
titre: Template Sprint Planning
version: 1.0
date: 2026-05-28
type: cérémonie
durée_max: 4h (sprint 2 semaines) / 8h (sprint 4 semaines)
participants: [PO, SM, Équipe Dev, QA]
---

# 🏁 Sprint Planning — Sprint N

## 1. Méta

| Champ | Valeur |
|-------|--------|
| **Sprint** | S-NN |
| **Du** | YYYY-MM-DD |
| **Au** | YYYY-MM-DD |
| **Vélocité moyenne (3 derniers)** | … pts |
| **Capacité équipe (jours-hommes)** | … j×h |
| **Absences planifiées** | … |
| **Animateur** | Scrum Master |

## 2. Objectif de sprint (Sprint Goal)

> **Objectif (1 phrase orientée valeur)** :
> _« À la fin de ce sprint, [persona] pourra [bénéfice mesurable] »_

Critères de succès :
- [ ] …
- [ ] …
- [ ] …

## 3. Backlog priorisé — entrée

| Rang | ID | Titre | Pts | DoR ✓ | Persona | Risque |
|------|----|-------|-----|-------|---------|--------|
| 1 | US-XX-01 | … | 5 | ✅ | Parent | Faible |
| 2 | … | … | … | ✅ | … | … |

**Capacity check** : Σ pts engagés ≤ vélocité moyenne × 0.85 (marge incertitude).

## 4. Découpage tâches (Sprint Backlog)

### US-XX-01 — Titre
- [ ] T-01 : Modélisation Mongoose + index (BE) — 0.5j
- [ ] T-02 : Endpoint POST + DTO + TenantGuard (BE) — 1j
- [ ] T-03 : Tests unitaires controller + service (BE) — 0.5j
- [ ] T-04 : Composant Angular (FE) — 1j
- [ ] T-05 : Test E2E happy path + cross-tenant (QA) — 0.5j
- [ ] T-06 : Documentation Swagger + ADR si besoin — 0.25j

## 5. Risques & dépendances

| Risque | Impact | Mitigation |
|--------|--------|-----------|
| Dépendance API SIGE non disponible | Bloque US-SIGE-02 | Stub côté Doniso, sync hebdo |
| Congé QA dernière semaine | Recette compressée | Anticiper PR review J-3 |

## 6. Engagement de l'équipe

- [ ] **Vélocité engagée** : … pts
- [ ] **DoR respectée** pour toutes les stories
- [ ] **Risques identifiés** et tracés au registre
- [ ] **Sprint goal validé** par PO et équipe

## 7. Communication

- Daily : 09h30 (15 min)
- Mid-sprint review : J+5 (informelle)
- Sprint Review : voir [REVIEW_TEMPLATE.md](REVIEW_TEMPLATE.md)
- Sprint Retro : voir [RETRO_TEMPLATE.md](RETRO_TEMPLATE.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| YYYY-MM-DD | Création | … |
