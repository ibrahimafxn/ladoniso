---
id: CHARTE-001
titre: Charte de projet — Doniso ENT
version: 1.0
date: 2026-05-27
auteur: Ibrahima Coulibaly (Chef de projet)
statut: DRAFT
validé_par: À définir (sponsor MENET-FP)
---

# 📜 Charte de projet — Doniso ENT

> Document fondateur autorisant officiellement le projet. À valider par le sponsor avant lancement.

## 1. Identification

| Champ | Valeur |
|-------|--------|
| **Nom du projet** | Doniso ENT (Espace Numérique de Travail) |
| **Code projet** | DONISO-2026 |
| **Sponsor** | MENET-FP (Ministère de l'Éducation Nationale et de l'Enseignement Technique de la Formation Professionnelle) |
| **Maître d'ouvrage (MOA)** | ADAMA Systems |
| **Maître d'œuvre (MOE)** | ADAMA Systems |
| **Chef de projet** | Ibrahima Coulibaly (MIAGE) |
| **Date de démarrage** | 2026-03-20 |
| **Date cible de mise en production nationale** | 2027-09-01 (rentrée scolaire) |
| **Budget prévisionnel** | À définir |

## 2. Contexte

La Côte d'Ivoire compte plus de 4 millions d'élèves répartis sur 16 000+ établissements. Le ministère (MENET-FP) a engagé une stratégie de digitalisation du système éducatif avec :
- la modernisation du SIGE (Système d'Information de Gestion de l'Éducation),
- la lutte contre l'absentéisme et le décrochage scolaire,
- l'amélioration du suivi pédagogique,
- l'industrialisation de la remontée statistique (DREN → MENET).

**Donisô** se positionne comme la plateforme ENT nationale, multi-tenant, conforme ARTCI/RGPD et alignée sur le référentiel pédagogique MENA-CI.

## 3. Objectifs SMART

| # | Objectif | Mesure | Échéance |
|---|----------|--------|----------|
| O1 | Déployer Donisô dans 100 écoles pilotes (préscolaire/primaire/secondaire) | 100 établissements actifs | 2026-09-01 |
| O2 | Atteindre 80% de complétion mensuelle des appels électroniques sur les écoles pilotes | Taux de saisie présences | 2026-12-31 |
| O3 | Intégration SIGE opérationnelle (export normalisé, sync établissements) | API SIGE certifiée DISI | 2027-03-31 |
| O4 | Conformité ARTCI obtenue (déclaration validée, registre Art. 30) | Récépissé ARTCI | 2026-09-30 |
| O5 | Déploiement national sur 1 000 écoles | 1 000 établissements actifs | 2027-09-01 |

## 4. Périmètre

### 4.1 Inclus (in scope)

- Plateforme web responsive (mobile-first PWA) — parents, enseignants, direction, DREN, ministère.
- Multi-tenant strict (cloisonnement par école).
- RBAC : ADMIN, DIRECTEUR, ENSEIGNANT, ATSEM, PARENT, ELEVE, DREN, DGPE, DPS, DISI, MINISTRE.
- Modules : élèves, présences, acquis, évaluations, bulletins, santé/PAI, messagerie, agenda, frais scolaires, journal de vie, RGPD.
- Conformité ARTCI / loi 2013-450 / RGPD.
- Interopérabilité SIGE (export JSON/CSV/API).
- Hébergement souverain (Côte d'Ivoire).

### 4.2 Exclu (out of scope) — V1

- Apps mobiles natives (iOS/Android stores) → V2.
- Mode 100% hors-ligne → V2.
- Intégration paiement Mobile Money production (Wave/Orange/MTN) → V2 (sandbox V1).
- ENT du supérieur (universités) → non couvert.

## 5. Parties prenantes (synthèse — détail dans [STAKEHOLDERS.md](STAKEHOLDERS.md))

| Partie prenante | Rôle | Influence | Intérêt |
|-----------------|------|-----------|---------|
| MENET-FP (Ministre, DGPE, DPS) | Sponsor / autorité | 🔴 Élevée | 🔴 Élevé |
| DISI (Direction Informatique) | Validation technique, interop SIGE | 🔴 Élevée | 🟠 Moyen |
| DREN / IEPP | Pilotage régional / circonscription | 🟠 Moyenne | 🔴 Élevé |
| Directions d'écoles | Utilisateurs clés | 🟠 Moyenne | 🔴 Élevé |
| Enseignants | Utilisateurs quotidiens | 🟢 Faible | 🔴 Élevé |
| Parents | Utilisateurs finaux | 🟢 Faible | 🔴 Élevé |
| ARTCI | Conformité données personnelles | 🔴 Élevée | 🟢 Faible |

## 6. Livrables clés

| # | Livrable | Échéance | Validateur |
|---|----------|----------|------------|
| L1 | MVP fonctionnel (10 modules backend + frontend) | ✅ 2026-03-21 | CdP |
| L2 | Audit sécurité multi-tenant + RGPD | ✅ 2026-05-17 | RSSI |
| L3 | Déploiement pilote 1 école (La Coccinelle Montessori) | ✅ 2026-05-25 | Direction école |
| L4 | Module évaluations & bulletins DECO-MENA | 2026-07-31 | DGPE |
| L5 | Vue consolidée DREN/IEPP | 2026-10-31 | DREN test |
| L6 | API interopérabilité SIGE | 2027-03-31 | DISI |
| L7 | Déploiement national 1 000 écoles | 2027-09-01 | Sponsor |

## 7. Contraintes

- **Légales** : ARTCI (loi 2013-450), RGPD européen (transposition CI), hébergement souverain obligatoire.
- **Techniques** : interopérabilité SIGE, capacité 4M+ élèves, multi-tenant strict.
- **Budgétaires** : à définir.
- **Calendaires** : aligné sur l'année scolaire (rentrée septembre).
- **Pédagogiques** : référentiel MENA-CI imposé.

## 8. Hypothèses

- Disponibilité d'un sponsor MENET-FP identifié et engagé.
- Accès à un environnement de test SIGE pour intégration.
- Connectivité internet stable dans les écoles cibles (à valider commune par commune).
- Budget formation des enseignants disponible.

## 9. Risques majeurs (synthèse — détail dans [REGISTRE_RISQUES.md](REGISTRE_RISQUES.md))

| # | Risque | Probabilité | Impact | Criticité |
|---|--------|-------------|--------|-----------|
| R1 | Non-validation ARTCI | Moyenne | Critique | 🔴 |
| R2 | Faible connectivité écoles rurales | Élevée | Élevé | 🔴 |
| R3 | Résistance au changement des enseignants | Élevée | Moyen | 🟠 |
| R4 | Spécification SIGE incomplète côté DISI | Moyenne | Élevé | 🟠 |
| R5 | Indisponibilité hébergeur souverain CI | Faible | Critique | 🟠 |

## 10. Critères de succès

- ✅ 100 écoles pilotes actives à fin 2026.
- ✅ Score SUS (System Usability Scale) > 75 sur le panel parent + enseignant.
- ✅ Taux d'incident sécurité critique = 0.
- ✅ Conformité ARTCI obtenue.
- ✅ NPS > 30 sur le panel direction d'école.

## 11. Validation

| Rôle | Nom | Signature | Date |
|------|-----|-----------|------|
| Chef de projet | Ibrahima Coulibaly | _________ | __________ |
| Sponsor (MENET-FP) | À désigner | _________ | __________ |
| RSSI | À désigner | _________ | __________ |
| DPO | À désigner | _________ | __________ |
