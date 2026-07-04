---
id: RISK-001
titre: Registre des risques — Projet Doniso
version: 1.0
date: 2026-05-27
prochaine_revue: 2026-06-10 (COPROJ bi-hebdo)
---

# ⚠️ Registre des risques

> Mis à jour à chaque COPROJ (bi-hebdo). Toute fiche risque criticité 🔴 doit avoir un plan de mitigation actif.

## Légende

- **P** (Probabilité) : 1 = très faible, 2 = faible, 3 = moyenne, 4 = élevée, 5 = très élevée
- **I** (Impact) : 1 = négligeable, 2 = faible, 3 = moyen, 4 = élevé, 5 = critique
- **Criticité** = P × I → 🟢 (1-6) / 🟠 (7-14) / 🔴 (15-25)
- **Stratégie** : Éviter / Réduire / Transférer / Accepter

## Matrice des risques

| ID | Catégorie | Description | P | I | Crit. | Stratégie | Plan de mitigation | Owner | Échéance | Statut |
|----|-----------|-------------|---|---|-------|-----------|---------------------|-------|----------|--------|
| R-001 | Réglementaire | Non-validation ARTCI bloquant la mise en production nationale | 3 | 5 | 🔴 15 | Réduire | AIPD préalable, déclaration anticipée, RV ARTCI dès Q3 | DPO | 2026-09-30 | Ouvert |
| R-002 | Adoption | Faible connectivité internet écoles rurales | 4 | 4 | 🔴 16 | Réduire | Mode PWA avec cache, optimisation poids bundle, pilote en zone rurale validant l'usage | OPS | 2026-12-31 | Ouvert |
| R-003 | Humain | Résistance au changement des enseignants | 4 | 3 | 🟠 12 | Réduire | Plan formation, ambassadeurs internes, UX mobile native, accompagnement terrain | CDP | 2027-06-30 | Ouvert |
| R-004 | Technique | Spécifications interopérabilité SIGE incomplètes ou tardives | 3 | 4 | 🟠 12 | Réduire | Désigner un référent DISI, ateliers spec dès Q2, contrat de service écrit | LD | 2026-09-30 | Ouvert |
| R-005 | Infrastructure | Indisponibilité d'un hébergeur souverain conforme CI | 2 | 5 | 🟠 10 | Transférer | Appel d'offres dès Q2, contrat SLA 99.5%, plan B avec hébergeur français + accord ARTCI | OPS | 2026-12-31 | Ouvert |
| R-006 | Sécurité | Fuite de données médicales PAI (module Santé) | 2 | 5 | 🟠 10 | Réduire | Chiffrement AES-256, accès restreint, audit logs immuables, tests d'intrusion annuels | RSSI | Continu | En cours |
| R-007 | Multi-tenant | Cross-tenant leakage (école A voit données école B) | 2 | 5 | 🟠 10 | Réduire | TenantGuard sur 100% routes, matrice de tests cross-tenant E2E, revue de code obligatoire | LD | Continu | Mitigé |
| R-008 | Légal | Évolution loi 2013-450 (CI) durcissant l'hébergement | 2 | 4 | 🟠 8 | Accepter | Veille juridique trimestrielle, contact ARTCI maintenu | DPO | Continu | Surveillé |
| R-009 | Qualité | Régression sur module bulletins en période de remise (T1/T2/T3) | 3 | 4 | 🟠 12 | Réduire | Gel des releases bulletin J-15 → J+5, tests de non-régression renforcés, hot-fix prêts | QA | Continu | Ouvert |
| R-010 | Ressources | Départ d'une compétence clé (lead backend) | 2 | 4 | 🟠 8 | Réduire | Bus factor ≥ 2, documentation continue, pair programming, ADR | CDP | Continu | Surveillé |
| R-011 | Calendaire | Dérapage planning vs rentrée scolaire 2027 | 3 | 5 | 🔴 15 | Réduire | Buffer de 6 semaines avant rentrée, MVP fonctionnel déjà livré, scénario rentrée différée (jan 2028) | CDP | 2027-08-01 | Ouvert |
| R-012 | Données | Volumétrie SIGE supérieure aux estimations (>4M élèves) | 2 | 4 | 🟠 8 | Réduire | Tests de charge dès Q3, sharding MongoDB préparé, plan d'infrastructure élastique | OPS | 2027-03-31 | Ouvert |
| R-013 | Concurrence | Émergence d'un concurrent local soutenu politiquement | 2 | 3 | 🟢 6 | Accepter | Différentiation produit (IA, mobile-first, conformité avancée), partenariats institutionnels | SPO | Continu | Surveillé |
| R-014 | Conformité | Consentement parental image non recueilli avant publication photo | 3 | 4 | 🟠 12 | Réduire | Workflow de consentement opt-in par défaut, blocage publication si non recueilli, audit | DPO | 2026-06-30 | Ouvert |
| R-015 | Financier | Budget formation/déploiement insuffisant | 3 | 4 | 🟠 12 | Transférer | Recherche de financement bailleurs (Banque Mondiale, AFD, UNICEF), contractualisation MENET | SPO | 2026-12-31 | Ouvert |

## Historique des révisions

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-27 | Création initiale | CdP |

## Risques clôturés

_Aucun risque clôturé à ce jour._
