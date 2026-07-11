---
id: EPIC-SEC
titre: Sécurité & ARTCI
priorité: Critique
statut: En cours
owner: RSSI + DPO
date_creation: 2026-05-27
date_cible: 2026-09-30
stories_count: 7
points_total: 55
---

# 🟪 [EPIC-SEC] Sécurité & ARTCI

## Description

Mise en conformité réglementaire (ARTCI loi 2013-450 + RGPD) et durcissement sécurité (chiffrement, RBAC, gestion fine des autorisations). Pré-requis légal pour la mise en production nationale.

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md) (consentement)
- [PERSONA-08 DISI](../../03-personas-parcours/personas/PERSONA-08-disi.md) (audit)
- Administrateurs Doniso

## Objectifs métier

- Obtenir la récépissé ARTCI avant déploiement national.
- Zéro fuite de données personnelles.
- 100% des données médicales/sensibles chiffrées au repos.
- RBAC validé par audit externe.

## Critères de succès (KPI)

| KPI                                      | Cible                 | Mesure           |
| ---------------------------------------- | --------------------- | ---------------- |
| Conformité ARTCI                         | ✅ Validée            | Récépissé ARTCI  |
| Vulnérabilités critiques en prod         | 0                     | Pentest annuel   |
| Couverture chiffrement données sensibles | 100%                  | Audit RSSI       |
| Taux consentement image recueilli        | 100% sur publications | Audit DPO        |
| Temps de réponse à demande RGPD          | < 30j                 | Logs RGPD module |

## Stories

| ID                                                                                  | Titre                                              | Priorité    | Points | Statut                          |
| ----------------------------------------------------------------------------------- | -------------------------------------------------- | ----------- | ------ | ------------------------------- |
| [US-SEC-01](../user-stories/US-SEC-01-consentement-image.md)                        | Consentement image                                 | 🔴 Critique | 8      | En recette                      |
| [US-SEC-02](../user-stories/US-SEC-02-gestion-roles.md)                             | Gestion des rôles                                  | 🔴 Haute    | 8      | En recette                      |
| [US-SEC-03](../user-stories/US-SEC-03-chiffrement-donnees.md)                       | Chiffrement données                                | 🔴 Critique | 13     | ✅ Fait partiel (Santé AES-256) |
| [US-SEC-04](../user-stories/US-SEC-04-portail-droits-personnes.md)                  | Portail des droits des personnes (DSAR)            | 🔴 Critique | 8      | En recette                      |
| [US-SEC-05](../user-stories/US-SEC-05-registre-ia-transparence.md)                  | Registre IA & transparence algorithmique           | 🔴 Haute    | 5      | En recette                      |
| [US-SEC-06](../user-stories/US-SEC-06-residence-souverainete-donnees.md)            | Résidence & souveraineté des données               | 🔴 Haute    | 5      | En recette                      |
| [US-SEC-07](../user-stories/US-SEC-07-acceptation-politiques-premiere-connexion.md) | Acceptation des politiques à la première connexion | 🔴 Critique | 8      | En cours                        |

## Dépendances

- **Externes** : validation ARTCI (R-001), DPO désigné, audit externe.
- **Internes** : tous les modules touchant à des données personnelles.

## Risques

- R-001 (non-validation ARTCI) — critique 🔴.
- R-006 (fuite données PAI) — élevé.
- R-007 (cross-tenant) — élevé, déjà mitigé.

## Notes

Sprint Sécurité 2026-05-16 a livré SEC-01 à SEC-12 (TenantGuard, audit cross-tenant, blocklist Redis, throttling). Reste : US-SEC-01 (consentement image dynamique avec workflow complet) et finalisation chiffrement étendu.

Réconciliation 2026-06-25 : RBAC, MFA rôles sensibles, blocklist, rate limiting, consentements, RGPD, logs et chiffrement sensible sont présents. L'épic reste en cours jusqu'à validation ARTCI, portail DSAR complet, audit immuable et chiffrement bout-à-bout des flux sensibles.
