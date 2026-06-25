---
id: JALONS_LIVRABLES
titre: Jalons & livrables Donisô
version: 1.0
date: 2026-05-29
horizon: 2026-2028
owner: PO + CdP
référentiel: PMBOK (jalons) + Scrum (incréments)
---

# 🎯 Jalons & livrables Donisô

> Vue jalons (gates) avec critères de passage et livrables associés. Complémentaire de [ROADMAP_2026](ROADMAP_2026.md), [RELEASE_PLAN](RELEASE_PLAN.md) et [PLAN_SPRINTS_V2_MINISTERIEL](PLAN_SPRINTS_V2_MINISTERIEL.md).

## Légende statut jalon
- ⚪ **À venir**
- 🟡 **En cours**
- 🟢 **Atteint**
- 🔴 **En retard / à risque**

## Vue d'ensemble — chronologie

```mermaid
gantt
    title Jalons macro 2026-2028
    dateFormat YYYY-MM-DD
    section R1.0
    M0 Charte signée          :milestone, m0, 2026-03-15, 0d
    M1 Architecture validée   :milestone, m1, 2026-05-15, 0d
    M2 Pré-prod stable (R0.9) :milestone, m2, 2026-08-15, 0d
    M3 Récépissé ARTCI        :milestone, m3, 2026-10-31, 0d
    M4 Pilote en prod (R1.0)  :milestone, m4, 2026-09-04, 0d
    M5 Bilan pilote J+90      :milestone, m5, 2026-12-04, 0d
    section R1.5 / R2.0
    M6 GO R1.5                :milestone, m6, 2026-12-15, 0d
    M7 R1.5 en prod           :milestone, m7, 2027-03-31, 0d
    M8 R2.0 (10 DREN)         :milestone, m8, 2027-09-30, 0d
    section R3.0
    M9 R2.5 industrialisée    :milestone, m9, 2028-03-31, 0d
    M10 R3.0 national         :milestone, m10, 2028-12-31, 0d
```

---

## M0 — Charte projet signée (2026-03-15) 🟢

### Critères
- [x] Charte projet rédigée et validée
- [x] Sponsor identifié
- [x] Vision produit + OKR définis
- [x] Périmètre projet documenté

### Livrables
- [Charte projet](../00-pilotage-projet/CHARTE_PROJET.md)
- [Vision produit](../01-vision-strategie/VISION_PRODUIT.md)
- [OKR 2026](../01-vision-strategie/OKR_2026.md)
- [Plan de management projet](../00-pilotage-projet/PLAN_MANAGEMENT_PROJET.md)

### Décideur
Sponsor (validation formelle)

---

## M1 — Architecture validée (2026-05-15) 🟢

### Critères
- [x] Stack technique arrêtée
- [x] ADRs structurants rédigés (ADR-001 à 008)
- [x] Modèle de données documenté
- [x] PRA / PCA défini
- [x] Stratégie de tests définie

### Livrables
- [ARCHITECTURE](../06-conception/ARCHITECTURE.md)
- [MODELE_DONNEES](../06-conception/MODELE_DONNEES.md)
- [ADR-001 à ADR-008](../06-conception/adr/INDEX.md)
- [STRATEGIE_TESTS](../08-qualite-tests/STRATEGIE_TESTS.md)
- [PRA_PCA](../11-deploiement-exploitation/PRA_PCA.md)

### Décideur
Lead Dev + CdP + RSSI

---

## M2 — Pré-production stable R0.9 (2026-08-15) ⚪

### Critères de passage
- [ ] R0.9 déployée en environnement souverain CI
- [ ] 100% cas de tests P1 passés
- [ ] ≥ 95% cas de tests P2 passés
- [ ] 0 bug P1 ouvert
- [ ] Audit sécu interne validé
- [ ] PV recette PO signé
- [ ] PRA testé (bascule DR)
- [ ] Documentation utilisateur disponible

### Livrables
- Build R0.9 déployé en pré-prod
- [PV recette PO](../08-qualite-tests/RECETTE_FONCTIONNELLE.md)
- Rapport audit sécu interne
- Rapport test PRA partiel
- Manuels utilisateurs (4 publics)
- Vidéos tutoriels

### Décideur
PO + RSSI + Sponsor

---

## M3 — Récépissé ARTCI (2026-10-31) ⚪

### Critères de passage
- [ ] DPO désigné formellement
- [ ] AIPD-001/004/008 rédigées et validées
- [ ] Registre des traitements complet
- [ ] PSSI validée
- [ ] Mesures de sécurité implémentées et vérifiées
- [ ] Mentions légales / charte données publiées
- [ ] Procédure incident documentée
- [ ] Dossier ARTCI déposé (J-90)
- [ ] Récépissé ARTCI reçu

### Livrables
- [Dossier ARTCI complet](../10-conformite/ARTCI.md)
- [AIPD-001/004/008](../10-conformite/templates/)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
- [Templates incidents (ARTCI + RGPD)](../10-conformite/templates/)
- [CGU + Charte données] (à produire)
- Récépissé officiel ARTCI

### Décideur
DPO + Sponsor + ARTCI (validation externe)

### Risques
- R-001 ARTCI : récépissé retardé → bloquant R1.0
- Mitigation : dépôt anticipé J-90, suivi hebdo DPO

---

## M4 — Pilote en production R1.0 (2026-09-04) ⚪

> ⚠️ Note : R1.0 est positionné **avant** M3 dans la chronologie. **R1.0 démarre en mode pré-pilote restreint** (école pilote interne, équipe + COPIL + direction école) **sans communication publique** tant que M3 n'est pas atteint. Lancement public conditionné à M3.

### Critères de passage (pré-pilote interne)
- [ ] M2 (R0.9) atteint
- [ ] Configuration tenant école pilote effective
- [ ] Formation directeur + enseignants effectuée
- [ ] Hyper-care 2 semaines planifiée
- [ ] Astreinte 24/7 opérationnelle
- [ ] Bon pour Production interne signé Sponsor
- [ ] Données pilote anonymisées en pré-prod

### Critères de passage (lancement public — conditionnés à M3)
- [ ] M3 (récépissé ARTCI) atteint
- [ ] Communication parents effectuée (cf. [PLAN_COMMUNICATION_UTILISATEURS](../12-conduite-changement/PLAN_COMMUNICATION_UTILISATEURS.md))
- [ ] PV recette pilote signé direction école
- [ ] Référent école formé et opérationnel

### Livrables
- Production R1.0 sur école Yamoussoukro
- [PV recette pilote](../08-qualite-tests/RECETTE_FONCTIONNELLE.md) signé
- Rapport hyper-care J+14
- Communication officielle (presse + parents)

### Décideur
Sponsor + Directeur école pilote + ARTCI (consultation)

---

## M5 — Bilan pilote J+90 (2026-12-04) ⚪

### Critères de passage (GO/NO-GO R1.5)
- [ ] Adoption parents ≥ 70% (KPI cf. [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md))
- [ ] Adoption enseignants ≥ 95% saisie quotidienne
- [ ] SUS ≥ 70
- [ ] 0 incident sécu critique
- [ ] Uptime ≥ 99,5% sur 90 jours
- [ ] Validation officielle MENET-FP

### Livrables
- Rapport quantitatif bilan pilote
- Rapport qualitatif (verbatim, entretiens directeur, focus groups)
- Liste des ajustements prioritaires R1.1
- Communiqué public bilan
- Décision GO/NO-GO R1.5 (signée Sponsor)

### Décideur
COPIL (Sponsor + MENET + DREN + Directeur école)

### Décisions possibles
- ✅ GO R1.5 (cible)
- ⚠️ CONDITIONNEL R1.5 (si KPI 50-70%) → renforcer pilote 3 mois supplémentaires
- ❌ NO-GO R1.5 (si KPI < 50% ou incident critique) → refondre avant extension

---

## M6 — GO R1.5 — extension 3 écoles (2026-12-15) ⚪

### Critères
- [ ] M5 atteint avec décision GO
- [ ] 3 écoles cibles identifiées + directeurs engagés
- [ ] Plan d'extension détaillé validé
- [ ] Budget validé Sponsor
- [ ] Équipe ajustée si besoin (renforts)

### Livrables
- Plan d'extension R1.5 (3 écoles)
- Contrats / engagements directeurs écoles
- Budget validé

### Décideur
Sponsor + MENET-FP

---

## M7 — R1.5 en production (2027-03-31) ⚪

### Critères de passage
- [ ] 4 écoles totales en production (pilote + 3)
- [ ] App Android publiée Play Store
- [ ] Bulletins DECO validés DECO
- [ ] AIPD-008 validée si T-008 (santé PAI) activé
- [ ] Tests intrusion externe annuels OK
- [ ] Service ML séparé déployé (US-IA-01)
- [ ] Paiements Mobile Money opérationnels

### Livrables
- 4 environnements écoles en production
- App Android Play Store (validation Google)
- [AIPD-008](../10-conformite/templates/aipd-AIPD-008-sante-pai.md) validée + récépissé ARTCI mis à jour
- Rapport tests intrusion (tiers)
- Bulletins DECO opérationnels

### Décideur
DECO (validation bulletins) + Sponsor + DPO (T-008)

---

## M8 — R2.0 — 10 DREN + API SIGE live (2027-09-30) ⚪

### Critères de passage
- [ ] 10 DREN engagées et déployées
- [ ] API SIGE consommée par ≥ 1 système DPS officiel
- [ ] App iOS publiée App Store
- [ ] Load testing 5000 RPS validé
- [ ] Audit ARTCI annuel passé
- [ ] Conformité confirmée par audit tiers

### Livrables
- 10 DREN en production
- API SIGE v1 documentée + OpenAPI 3.0 publiée
- Convention d'usage signée avec DPS
- App iOS App Store
- Rapport audit annuel ARTCI

### Décideur
MENET-FP + DPS + DECO + ARTCI

---

## M9 — R2.5 industrialisée (2028-03-31) ⚪

### Critères de passage
- [ ] 50+ écoles en production
- [ ] Procédure auto-onboarding école < 1 semaine
- [ ] Coût marginal par école maîtrisé
- [ ] Sharding MongoDB actif
- [ ] Infrastructure multi-régionale CI

### Livrables
- Console auto-onboarding école
- Marketplace de modules
- Dashboard finance école
- Rapport industrialisation

### Décideur
Sponsor + MENET-FP

---

## M10 — R3.0 national (2028-12-31) ⚪

### Critères de passage
- [ ] 500+ écoles en production
- [ ] ≥ 1 M élèves actifs hebdomadaires
- [ ] Validation officielle MENET-FP comme ENT national
- [ ] Multi-DC actif/actif déployé
- [ ] Plateforme partenaires (intégrateurs CI) ouverte

### Livrables
- ENT national reconnu MENET-FP
- Infrastructure nationale
- Programme partenaires actif
- Rapport annuel public (premier)
- Étude d'impact tiers (universitaire)

### Décideur
Conseil des Ministres / Présidence (officialisation politique)

---

## Synthèse des livrables par jalon

| Jalon | Livrables clés | Décideur |
|-------|---------------|----------|
| M0 | Charte + Vision + OKR | Sponsor |
| M1 | Architecture + ADRs + Modèle données | Lead Dev + CdP |
| M2 | R0.9 + PV recette PO + Audit sécu | PO + RSSI |
| M3 | Récépissé ARTCI + AIPD | DPO + ARTCI |
| M4 | R1.0 pilote en prod | Sponsor + École |
| M5 | Bilan pilote + Décision GO/NO-GO R1.5 | COPIL |
| M6 | Plan extension R1.5 validé | Sponsor + MENET |
| M7 | R1.5 + 4 écoles + App Android | DECO + Sponsor |
| M8 | R2.0 + 10 DREN + API SIGE live | MENET + DPS + DECO |
| M9 | R2.5 industrialisée 50+ écoles | Sponsor + MENET |
| M10 | R3.0 national 500+ écoles | Présidence |

## Gouvernance des jalons

- Revue jalon en COPIL le mois précédant la date cible.
- Décision formelle GO / NO-GO / CONDITIONNEL.
- PV de jalon archivé (`pv-jalons/M-XX-YYYY-MM-DD.md` à créer).
- Communication post-jalon (cf. [PLAN_COMMUNICATION](../00-pilotage-projet/PLAN_COMMUNICATION.md)).

## Liens

- [ROADMAP_2026](ROADMAP_2026.md)
- [RELEASE_PLAN](RELEASE_PLAN.md)
- [PLAN_SPRINTS_V2_MINISTERIEL](PLAN_SPRINTS_V2_MINISTERIEL.md)
- [DEPENDENCY_MAP](DEPENDENCY_MAP.md)
- [Backlog INDEX](../04-backlog/INDEX.md)
- [REGISTRE_DECISIONS](../00-pilotage-projet/REGISTRE_DECISIONS.md)
