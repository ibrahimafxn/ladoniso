---
id: RELEASE_PLAN
titre: Plan de releases Donisô
version: 1.0
date: 2026-05-28
horizon: 2026-2028
référentiel: SemVer + cycle Scrum
owner: PO + CdP
---

# 🚢 Release Plan Donisô

> Détail des releases (R0.9 → R3.0) avec contenu fonctionnel, dépendances, équipe, dates.
> Complémentaire de la [ROADMAP_2026](ROADMAP_2026.md) (vue macro) et du [PLAN_SPRINTS_V2_MINISTERIEL](PLAN_SPRINTS_V2_MINISTERIEL.md) (exécution 8 semaines).

## Vue d'ensemble

| Release | Code name | Date cible | Périmètre | Audience |
|---------|----------|-----------|-----------|----------|
| R0.9 | **Stab** | 2026-08-15 | Pré-prod stabilisée | Équipe + COPIL |
| R1.0 | **Pilote** | 2026-09-04 | Lancement école Yamoussoukro | Pilote |
| R1.1 | **Patch** | 2026-11-15 | Bug fixes + ajustements pilote | Pilote |
| R1.5 | **Extension** | 2027-Q1 | 3 écoles supplémentaires + Capacitor + ML léger | Pilote étendu |
| R2.0 | **DREN** | 2027-Q3 | Extension 10 DREN + API SIGE live | DREN volontaires |
| R2.5 | **Nation** | 2028-Q1 | Déploiement multi-écoles structuré | Multi-DREN |
| R3.0 | **National** | 2028-Q4 | Déploiement national | National |

---

## R0.9 — Pré-production stabilisée (2026-08-15)

### Objectifs
- Application déployable en environnement de production souverain.
- Toutes les fonctions R1.0 implémentées et testées.
- Sécurité auditée (1er audit interne).
- Recette interne PO complète.

### Périmètre fonctionnel
- ✅ Multi-tenant socle (TenantGuard, RBAC 11 rôles)
- ✅ Authentification + MFA
- ✅ Présences QR + manuel
- ✅ Carnet de compétences (PEC + primaire)
- ✅ Journal de vie + consentement image
- ✅ Messagerie
- ✅ Agenda
- ✅ Notifications push + SMS
- ✅ Tableau de bord direction
- ✅ Mobile PWA + offline

### Périmètre technique
- Infrastructure souveraine CI déployée
- Backups quotidiens fonctionnels
- Monitoring SLO opérationnel
- CI/CD pipeline en place

### Critères de sortie R0.9
- [ ] 100% cas tests P1 passés
- [ ] ≥ 95% cas tests P2 passés
- [ ] 0 bug P1 ouvert
- [ ] Audit sécu interne validé
- [ ] PV recette PO signé
- [ ] PRA testé (bascule DR)

### Charge équipe
- 5 ETP × 4 mois (mai-août 2026)
- ~80 points livrés au total (vélocité cumulée)

---

## R1.0 — Lancement pilote école Yamoussoukro (2026-09-04)

### Objectifs
- Mise en production réelle sur 1 école pilote.
- Validation valeur métier en condition réelle.
- Mesure d'impact (KPI métier).

### Périmètre supplémentaire vs R0.9
- Configuration tenant école pilote (seeds réels)
- Formation utilisateurs complète (cf. [PLAN_FORMATION](../12-conduite-changement/PLAN_FORMATION.md))
- Helpdesk opérationnel
- Référent école formé

### Critères de sortie R1.0
- [ ] Récépissé ARTCI obtenu
- [ ] AIPD-001/004 validées (T-008 reporté R1.5)
- [ ] Communication utilisateurs effectuée
- [ ] Hyper-care 2 semaines planifié
- [ ] Astreinte 24/7 en place
- [ ] PV recette pilote signé école pilote
- [ ] Bon pour Production signé Sponsor

### KPI cibles à J+90
| KPI | Cible |
|-----|-------|
| Adoption parents | ≥ 70% |
| Adoption enseignants | ≥ 95% saisie quotidienne |
| SUS | ≥ 70 |
| Incidents sécu critiques | 0 |
| Uptime | ≥ 99,5% |

---

## R1.1 — Patch pilote (2026-11-15)

### Objectifs
- Correction bugs détectés en production pilote.
- Ajustements UX basés sur retours utilisateurs.
- Renforcements identifiés en hyper-care.

### Contenu attendu (ajusté selon retours)
- Bug fixes P1/P2 du pilote
- Ajustements UX prioritaires (basés sur SUS et entretiens)
- Renforcement performance si nécessaire
- Ajustements documentation

### Critères de sortie
- [ ] Bugs P1 du pilote tous résolus
- [ ] ≥ 80% bugs P2 du pilote résolus
- [ ] Note SUS améliorée (+5 pts vs R1.0)
- [ ] Validation directeur école pilote

---

## R1.5 — Extension 3 écoles + Capacitor + ML léger (2027-Q1)

### Objectifs
- Étendre à 3 écoles supplémentaires (DREN Yamoussoukro + 2 hors région).
- Lancer app mobile native (Android d'abord) via Capacitor.
- Activer 1ère IA (détection absences anormales).
- Module bulletins DECO finalisé.

### Périmètre fonctionnel ajouté
- ✅ App Android native (Capacitor — cf. [ADR-005](../06-conception/adr/ADR-005-mobile-wrapper-capacitor.md))
- ✅ Détection absences anormales (US-IA-01)
- ✅ Module bulletins DECO complet (F10)
- ✅ Cantine complète (F9 — pointage + paiement Mobile Money)
- ✅ Paiements Mobile Money (Wave, Orange, MTN)
- ✅ Données santé PAI (T-008) si conditions remplies (cf. [AIPD-008](../10-conformite/templates/aipd-AIPD-008-sante-pai.md))

### Périmètre technique
- Service ML séparé Python/FastAPI (cf. [ADR-007](../06-conception/adr/ADR-007-service-ml-separe.md))
- Cluster API multi-instances (scaling)
- Redis cluster prod
- Monitoring renforcé

### Critères de sortie
- [ ] 4 écoles totales en production
- [ ] App Android publiée sur Play Store
- [ ] Bulletins DECO validés par DECO
- [ ] AIPD-008 validée (santé) si activé
- [ ] Tests intrusion externe annuels OK

---

## R2.0 — Extension 10 DREN + API SIGE live (2027-Q3)

### Objectifs
- Élargir à 10 DREN volontaires.
- Mettre en service l'API SIGE en production (interopérabilité MENET).
- App iOS publiée (Capacitor).
- Dark mode.

### Périmètre fonctionnel ajouté
- ✅ API SIGE v1 en production (cf. [US-SIGE-02](../04-backlog/user-stories/US-SIGE-02-api-sige.md), [ADR-008](../06-conception/adr/ADR-008-versionning-api-sige.md))
- ✅ App iOS Capacitor (Apple Store)
- ✅ Dark mode (cf. [DESIGN_SYSTEM](../07-design-ux/DESIGN_SYSTEM.md) §7)
- ✅ Mode lecture simple (a11y)
- ✅ Audio i18n langues vernaculaires (dioula, baoulé) — pour messages clés
- ✅ Détection décrochage scolaire (US-IA-02)

### Périmètre technique
- Sharding MongoDB préparé (cf. [ADR-001](../06-conception/adr/ADR-001-mongodb-multitenant.md))
- CDN local CI si fournisseur disponible
- Scaling horizontal API testé sous charge nationale

### Critères de sortie
- [ ] 10 DREN en production
- [ ] API SIGE consommée par ≥ 1 système DPS officiel
- [ ] App iOS publiée App Store
- [ ] Validation MENET-FP extension
- [ ] Load testing 5000 RPS OK

---

## R2.5 — Multi-écoles structuré (2028-Q1)

### Objectifs
- Industrialiser le déploiement (procédure auto-onboarding école).
- Préparer le passage à l'échelle nationale.
- Optimiser les coûts.

### Périmètre fonctionnel ajouté
- ✅ Auto-onboarding école (parcours direction guidé)
- ✅ Marketplace de modules (école active des fonctionnalités à la carte)
- ✅ Dashboard finance école (suivi paiements)
- ✅ Communauté inter-écoles (partage bonnes pratiques)
- ✅ Suggestions pédagogiques IA aux enseignants (avec garde-fous)

### Périmètre technique
- Sharding MongoDB actif (1000+ écoles)
- Infrastructure multi-régionale CI
- Pipeline déploiement écoles automatisé

### Critères de sortie
- [ ] 50+ écoles en production
- [ ] Procédure d'onboarding école < 1 semaine
- [ ] Coût marginal par école maîtrisé

---

## R3.0 — Déploiement national (2028-Q4)

### Objectifs
- Étendre à plusieurs centaines voire milliers d'écoles.
- Devenir le standard ENT national CI.
- Préparer la SaaSification éventuelle (extension Afrique de l'Ouest).

### Périmètre fonctionnel ajouté
- ✅ Politique éducative nationale (cabinet ministériel)
- ✅ Reporting public (portail data)
- ✅ Comparaisons internationales (à terme)
- ✅ LLM local pour assistance enseignants (avec cadre)
- ✅ Plateforme partenaires (intégrateurs CI)

### Périmètre technique
- Infrastructure nationale haute dispo
- Multi-DC actif/actif
- Souveraineté renforcée

### Critères de sortie
- [ ] 500+ écoles en production
- [ ] ≥ 1 M élèves actifs hebdomadaires
- [ ] Validation officielle MENET-FP comme ENT national
- [ ] Reconnaissance ARTCI exemplaire conformité

---

## Politique de release

### Cadence
- **Releases majeures** : R1.x, R2.x, R3.x — calendaires.
- **Releases mineures** : R1.0.x — selon besoin (hotfix bugs P1/P2).
- **Patches sécurité** : hors cycle, < 48h pour CVE critique.

### Versionning
- SemVer strict (MAJOR.MINOR.PATCH).
- Tag git sur chaque release.
- Changelog tenu (CHANGELOG.md à créer racine projet).

### Communication
- **J-30** : annonce release majeure aux utilisateurs.
- **J-15** : note de version draft envoyée Sponsor.
- **J-7** : communication détaillée + planning maintenance.
- **J+0** : déploiement (cf. [PLAN_DEPLOIEMENT](../11-deploiement-exploitation/PLAN_DEPLOIEMENT.md)).
- **J+7** : retour utilisateurs collecté.

### Stratégie de bascule
- Blue/green pour minimiser downtime (cf. PLAN_DEPLOIEMENT §2.2).
- Rollback < 5 min en cas d'incident.
- Hyper-care post-déploiement (durée selon release).

## Liens

- [ROADMAP_2026](ROADMAP_2026.md)
- [PLAN_SPRINTS_V2_MINISTERIEL](PLAN_SPRINTS_V2_MINISTERIEL.md)
- [PLAN_DEPLOIEMENT](../11-deploiement-exploitation/PLAN_DEPLOIEMENT.md)
- [PLAN_DEPLOIEMENT_PILOTE](../12-conduite-changement/PLAN_DEPLOIEMENT_PILOTE.md)
- [Backlog INDEX](../04-backlog/INDEX.md)
