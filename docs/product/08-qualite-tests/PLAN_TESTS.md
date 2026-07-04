---
id: QA-PLAN
titre: Plan de tests Donisô (version produit)
version: 1.0
date: 2026-05-28
référentiel: IEEE 829 (adapté)
owner: QA Lead
statut: APPROVED
---

# 📋 Plan de tests

## 1. Identification

| Champ | Valeur |
|-------|--------|
| Produit | Doniso ENT |
| Version cible | R1.0 (jalons R0.9 → R2.0 voir [ROADMAP](../05-roadmap/ROADMAP_2026.md)) |
| Auteur | QA Lead |
| Validation | PO + Lead Dev |

## 2. Périmètre

### Inclus
- 17 modules fonctionnels F1-F17 du [Cahier des charges](../02-expression-besoin/CAHIER_DES_CHARGES.md)
- 8 épics du backlog (TB, SIGE, PR, JV, CN, IA, SEC, MOB)
- Toutes les NFR critiques (perf, sécu, multi-tenant, dispo, accessibilité)
- 11 rôles RBAC

### Exclu (version courante)
- Tests de pénétration externe (prévu R1.0 par tiers)
- Audit ARTCI formel (prévu 2026-10)
- Tests de charge > 5 000 RPS (post-pilote)

## 3. Approche

Voir [STRATEGIE_TESTS](STRATEGIE_TESTS.md) pour la stratégie générale.

## 4. Critères d'entrée / sortie

### Critères d'entrée campagne
- [x] DoR respectée pour toutes les stories du périmètre
- [x] Build dev déployé en environnement de recette
- [x] Données de test seedées
- [x] Cas de tests rédigés et validés

### Critères de sortie campagne
- [ ] 100% cas de tests P1 passés
- [ ] ≥ 95% cas de tests P2 passés
- [ ] 0 bug bloquant (P1) ouvert
- [ ] ≤ 5 bugs majeurs (P2) ouverts avec plan de correction
- [ ] PV de recette signé par PO + Sponsor

## 5. Cas de tests — Synthèse par module

| Module | Réf CdC | Cas de tests | Owner test | Statut |
|--------|---------|--------------|-----------|--------|
| Multi-tenant | F1, F17 | TC-MT-01 à TC-MT-25 | QA + Sécu | 🟢 Done |
| Authentification & RBAC | F2 | TC-AUTH-01 à TC-AUTH-40 | QA | 🟡 En cours |
| Présences | F4 | TC-PR-01 à TC-PR-18 | QA | 🟢 Done |
| Carnet de compétences | F5 | TC-CN-01 à TC-CN-15 | QA | ⚪ À faire |
| Journal de vie | F6 | TC-JV-01 à TC-JV-10 | QA | ⚪ À faire |
| Messagerie | F7 | TC-MSG-01 à TC-MSG-12 | QA | 🟡 En cours |
| Agenda | F8 | TC-AG-01 à TC-AG-08 | QA | 🟡 En cours |
| Tableau de bord national | F11 | TC-TB-01 à TC-TB-20 | QA | ⚪ À faire |
| API SIGE | F12 | TC-SIGE-01 à TC-SIGE-22 | QA + Sécu | ⚪ À faire |
| Mobile PWA | F15 | TC-MOB-01 à TC-MOB-15 | QA mobile | 🟡 En cours |
| IA / Alertes | F16 | TC-IA-01 à TC-IA-10 | QA + Data | ⚪ À faire |

Catalogue détaillé : [CAS_DE_TESTS.md](CAS_DE_TESTS.md).

## 6. Planning

| Phase | Période | Livrable |
|-------|---------|---------|
| Préparation | 2026-06-01 → 06-15 | Cas de tests rédigés, données seedées |
| Exécution interne | 2026-06-15 → 07-15 | Rapport de tests, bugs ouverts |
| Recette PO | 2026-07-15 → 07-30 | PV recette PO |
| Recette pilote | 2026-09-01 → 10-31 | PV recette utilisateur (école pilote) |
| Audit conformité | 2026-10-01 → 10-31 | Rapport conformité ARTCI |

## 7. Ressources

| Profil | Charge | Période |
|--------|--------|---------|
| QA Lead | 100% | Toute la phase |
| QA junior | 100% × 2 | Exécution |
| Sécu (audit) | 0.5 ETP | Cross-tenant + RBAC |
| UAT métier (école pilote) | 5 utilisateurs | 2 semaines |

## 8. Risques & mitigation

| Risque | P | I | Mitigation |
|--------|---|---|-----------|
| Données pilote non anonymisées en recette | 3 | 5 | Script anonymisation validé DPO avant import |
| QA junior indisponible | 2 | 3 | Cross-formation interne |
| API SIGE non livrée à temps | 4 | 4 | Stub côté Donisô, contrat OpenAPI gelé tôt |
| Charge réseau école pilote insuffisante | 3 | 4 | Test mode hors-ligne renforcé |

## 9. Reporting

- **Tableau de bord QA** : mis à jour quotidiennement par QA Lead
- **Rapport hebdo** : envoyé au PO + Sponsor
- **PV de recette** : à chaque jalon

Voir [METRIQUES_QUALITE.md](METRIQUES_QUALITE.md).

## 10. Validation

| Rôle | Nom | Signature | Date |
|------|-----|----------|------|
| QA Lead | … | …, | … |
| Product Owner | I. Coulibaly | …, | … |
| Lead Dev | … | …, | … |
| Sponsor | … | …, | … |
