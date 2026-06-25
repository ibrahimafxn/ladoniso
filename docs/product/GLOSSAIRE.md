---
id: GLOSSAIRE
titre: Glossaire métier et technique Doniso
version: 1.0
date: 2026-05-27
---

# 📖 Glossaire

## Acteurs institutionnels CI

| Sigle | Définition |
|-------|-----------|
| **MENET-FP** | Ministère de l'Éducation Nationale, de l'Enseignement Technique et de la Formation Professionnelle |
| **DGPE** | Direction Générale de la Pédagogie et de l'Évaluation |
| **DPS** | Direction de la Planification Statistique |
| **DISI** | Direction des Services Informatiques (MENET) |
| **DECO** | Direction des Examens et Concours |
| **DREN** | Direction Régionale de l'Éducation Nationale |
| **IEPP** | Inspection de l'Enseignement Primaire de Proximité (équivalent circonscription) |
| **SIGE** | Système d'Information de Gestion de l'Éducation |
| **ARTCI** | Autorité de Régulation des Télécommunications de Côte d'Ivoire (et données personnelles) |

## Niveaux scolaires CI

| Cycle | Niveaux |
|-------|---------|
| Préscolaire / Maternelle | TPS, PS, MS, GS |
| Primaire | CP1, CP2, CE1, CE2, CM1, CM2 |
| Collège | 6ème, 5ème, 4ème, 3ème |
| Lycée | 2nde, 1ère, Tle (Terminale) |

## Examens nationaux

| Examen | Niveau |
|--------|--------|
| **CEPE** | Certificat d'Études Primaires Élémentaires (fin CM2) |
| **BEPC** | Brevet d'Études du Premier Cycle (fin 3ème) |
| **BAC** | Baccalauréat (fin Terminale) |

## Acteurs école

| Sigle / Terme | Définition |
|---------------|-----------|
| **ATSEM** | Agent Territorial Spécialisé École Maternelle |
| **PAI** | Projet d'Accueil Individualisé (santé, allergies) |
| **Directeur** | Chef d'établissement |
| **Enseignant** | Instituteur (primaire) / Professeur (secondaire) |
| **CPE** | Conseiller Principal d'Éducation (secondaire) |

## Réglementaire

| Terme | Définition |
|-------|-----------|
| **RGPD** | Règlement Général sur la Protection des Données (UE, transposé CI) |
| **Loi 2013-450** | Loi ivoirienne de 2013 sur la protection des données personnelles |
| **AIPD** | Analyse d'Impact relative à la Protection des Données (équivalent PIA) |
| **DPO** | Délégué à la Protection des Données (Data Protection Officer) |
| **Récépissé ARTCI** | Document attestant la conformité du traitement |
| **Opt-in / Opt-out** | Consentement explicite (opt-in) ou retrait (opt-out) |

## Méthodologie projet

| Terme | Définition |
|-------|-----------|
| **MOA / MOE** | Maîtrise d'Ouvrage / Maîtrise d'Œuvre |
| **PMP** | Project Management Plan (PMBOK) |
| **RACI** | Responsible / Accountable / Consulted / Informed |
| **Cycle en V** | Méthodologie de développement (spec → conception → réa → tests → recette) |
| **EVM** | Earned Value Management (SPI / CPI) |
| **PRA / PCA** | Plan de Reprise d'Activité / Plan de Continuité d'Activité |
| **DEX** | Dossier d'Exploitation |
| **TMA** | Tierce Maintenance Applicative |

## Méthodologie Scrum / agile

| Terme | Définition |
|-------|-----------|
| **PO** | Product Owner |
| **SM** | Scrum Master |
| **CdP** | Chef de Projet |
| **Épic** | Grand ensemble fonctionnel (semaines/mois) |
| **Feature** | Ensemble cohérent (qq sprints) entre épic et story |
| **User Story** | Unité de valeur INVEST (≤ 1-2 sprints) |
| **INVEST** | Independent, Negotiable, Valuable, Estimable, Small, Testable |
| **DoR / DoD** | Definition of Ready / Definition of Done |
| **Gherkin** | Given / When / Then (BDD) |
| **Story Points** | Estimation relative (Fibonacci) |
| **Vélocité** | SP livrés par sprint |
| **Burn-down / Burn-up** | Courbes d'avancement |
| **COPIL / COPROJ** | Comité de Pilotage / Comité Projet |

## Technique

| Sigle | Définition |
|-------|-----------|
| **ENT** | Espace Numérique de Travail |
| **PWA** | Progressive Web App |
| **RBAC** | Role-Based Access Control |
| **TenantGuard** | Garde NestJS validant `ecoleId` |
| **MFA** | Multi-Factor Authentication |
| **JWT** | JSON Web Token |
| **TOTP** | Time-based One-Time Password |
| **AES-256-GCM** | Algorithme de chiffrement symétrique |
| **bcrypt** | Algorithme de hashing mots de passe |
| **ADR** | Architecture Decision Record |
| **NFR** | Non-Functional Requirement |
| **SLO / SLA** | Service Level Objective / Agreement |
| **MinIO** | Stockage objet compatible S3 |
| **FCM / APNs** | Firebase Cloud Messaging / Apple Push Notification service |

## Doniso interne

| Terme | Définition |
|-------|-----------|
| **Doniso / Donisô** | Nom du produit ENT (origine : variantes locales orthographiques) |
| **ecoleId** | ObjectId MongoDB identifiant un tenant (école) |
| **sourceDemo** | Marker permettant les seeds idempotents |
| **typeEtablissement** | Enum (prescolaire / maternelle / primaire / college / lycee / mixte) |
| **anneeScol** | Format "YYYY-YYYY+1" (ex : "2025-2026") |
| **NiveauSection** | Énumération des niveaux CI |
| **CycleScolaire** | Regroupement par cycle (PRESCOLAIRE / PRIMAIRE / COLLEGE / LYCEE) |
