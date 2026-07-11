---
id: EPIC-PR
titre: Présences numériques
priorité: Critique
statut: En cours
owner: PO Doniso
date_creation: 2026-05-27
date_cible: 2026-12-31
stories_count: 4
points_total: 31
---

# 🟧 [EPIC-PR] Présences numériques

## Description

Modernisation de l'appel scolaire en remplaçant les cahiers papier par un appel numérique (QR code, manuel) avec alertes parents instantanées. Lutte contre l'absentéisme et conformité avec le pilier MENET-FP « lutte contre le décrochage ».

## Personas impactés

- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-04 ATSEM](../../03-personas-parcours/personas/PERSONA-04-atsem.md)

## Objectifs métier

- Réduire le temps moyen de l'appel de 5 min → 1 min.
- Notification parents en moins de 60 s en cas d'absence.
- Atteindre 80% de taux de complétion de l'appel quotidien.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Temps moyen de l'appel | < 90 s | Logs UI |
| Latence alerte parent | < 60 s | Métriques notifications |
| Taux complétion appel matin | ≥ 80% | Stats présences |
| % enseignants utilisant le QR | ≥ 50% | Logs usage |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-PR-01](../user-stories/US-PR-01-appel-qr-code.md) | Appel QR Code | 🔴 Haute | 8 | En cours |
| [US-PR-02](../user-stories/US-PR-02-appel-manuel.md) | Appel manuel | 🔴 Haute | 5 | ✅ Fait (Sprint 3) |
| [US-PR-03](../user-stories/US-PR-03-alertes-parents.md) | Alertes parents | 🔴 Critique | 13 | En cours |
| [US-PR-04](../user-stories/US-PR-04-surveillant-pointage-entree.md) | Surveillant entrée : pointage rapide | 🔴 Haute | 5 | En cours |

## Dépendances

- **Internes** : module Présences existant (S3-01 déjà livré), canal notifications.
- **Externes** : passerelles SMS opérateurs CI (Orange/MTN/Moov) pour US-PR-03.

## Risques

- R-002 (faible connectivité) — alertes SMS plutôt que push si offline.
- R-014 (consentement parents pour notifications) à valider.

## Notes

US-PR-02 déjà livrée (référence : commit Sprint 3 — `S3-01 Saisie présences/absences`).
Aligné sur V2-31 du backlog stratégique V2.

Réconciliation 2026-06-25 : appel manuel livré, socle QR/pointage et alertes présents. Les alertes restent en cours tant que push/SMS, consentement et mesure de latence ne sont pas validés en bout-en-bout.
