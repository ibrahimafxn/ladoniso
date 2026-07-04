---
id: FORMATION
titre: Plan de formation utilisateurs Donisô
version: 1.0
date: 2026-05-28
owner: PO + Responsable accompagnement
référentiels: [ADKAR, Kirkpatrick]
audience: Utilisateurs métier (parents, enseignants, direction, IEPP)
---

# 🎓 Plan de formation utilisateurs

## 1. Objectifs

- Donner à chaque persona les compétences pour utiliser Donisô au quotidien.
- Maximiser l'adoption (cible ≥ 70% utilisateurs actifs).
- Réduire le volume de tickets support N1.
- Identifier les ambassadeurs / référents.
- Faire vivre la communauté utilisateurs.

## 2. Modèle ADKAR appliqué

| Étape ADKAR | Application Donisô |
|------------|-------------------|
| **A**wareness | Comm pré-déploiement (J-30) — pourquoi Donisô |
| **D**esire | Webinaire d'information, démos vidéo (motivation) |
| **K**nowledge | Sessions de formation par persona |
| **A**bility | Exercices pratiques + onboarding produit |
| **R**einforcement | Suivi 3 mois post-formation + ambassadeurs |

## 3. Personas à former (cf. [03-personas-parcours](../03-personas-parcours/))

| Persona | Public | Format | Durée | Animateur |
|---------|--------|--------|-------|-----------|
| Directeur | Adama Ouattara | Présentiel + suivi | 4h + 2×1h | Formateur Donisô |
| Enseignant | Kouamé N'Dri | Présentiel + atelier | 3h | Formateur + directeur |
| ATSEM | Fatou Diabaté | Présentiel | 2h | Formateur |
| Parent | Aminata Koné | Court (15-30 min) | 30 min | Direction + tutoriels |
| Élève (>13 ans) | Yann Koffi | Présentiel léger | 1h | Enseignant principal |
| IEPP / DREN | Mamadou Bamba | Présentiel | 3h | Formateur Donisô + Sponsor |
| Cabinet ministère | DGPE / DPS | Démo + Q&R | 2h | PO + Sponsor |

## 4. Contenus de formation

### 4.1 Directeur (4h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Vue d'ensemble | 30 min | Pourquoi Donisô, valeur ajoutée, écosystème CI |
| 2. Pilotage école | 1h | Dashboard, KPI, alertes, drill-down |
| 3. Gestion comptes | 1h | Créer enseignants, valider parents, RBAC |
| 4. Workflow journal de vie | 30 min | Validation, modération |
| 5. Bulletins | 45 min | Création, validation, publication |
| 6. SIGE / DREN | 30 min | Remontées automatiques |
| 7. Sécu & conformité | 15 min | RGPD, droits, signalement |
| Suivi à J+30 | 1h | Q&R + retours d'expérience |
| Suivi à J+90 | 1h | Audit usage + ajustements |

### 4.2 Enseignant (3h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Premiers pas | 30 min | Login, MFA, profil |
| 2. Appel (présences) | 45 min | QR + manuel + mode offline + cas dérogation |
| 3. Carnet compétences | 45 min | Saisie, référentiel PEC/primaire |
| 4. Journal de vie | 30 min | Publication + consentement image (rappel critique) |
| 5. Messagerie | 15 min | Échange avec parents, modération |
| 6. Mobile / offline | 15 min | App, sync, hors-ligne |

### 4.3 ATSEM (2h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Premiers pas | 20 min | Login + profil |
| 2. Saisies maternelle | 1h | Repas, sieste, observations, santé (PAI) |
| 3. Mobile | 20 min | App, hors-ligne |
| 4. Communication direction | 20 min | Messagerie, alertes |

### 4.4 Parent (30 min — courte session)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Bienvenue | 5 min | Pourquoi, quoi attendre |
| 2. Installer l'app | 10 min | PWA ou app store, login première fois |
| 3. Notifications | 5 min | Opt-in/out, types |
| 4. Suivre son enfant | 5 min | Présences, carnet, journal |
| 5. Communiquer | 5 min | Messagerie, audio possible |

Alternative pour parents illettrés :
- **Audio + SMS** : message audio guidé
- **Formation directe au mobile money / smartphone** par la direction
- **Référent quartier** désigné (parent volontaire formé en amont)

### 4.5 Élève > 13 ans (1h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Mon compte | 15 min | Login, MFA, vie privée |
| 2. Mes données | 15 min | Présences, notes, compétences |
| 3. Communication | 15 min | Messages enseignants (cadre) |
| 4. Devoirs | 15 min | Consultation, rappels (R2.0) |

### 4.6 IEPP / DREN (3h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Vue d'ensemble nationale | 30 min | Architecture, multi-tenant, conformité |
| 2. Pilotage région / circonscription | 1h | Drill-down, KPI, comparaisons inter-écoles |
| 3. Détection anomalies | 30 min | Alertes IA, absences anormales, suivi |
| 4. Reporting officiel | 30 min | Exports DPS, statistiques annuelles |
| 5. Échanges avec écoles | 30 min | Messagerie multi-écoles, communication crise |

### 4.7 Cabinet ministère (2h)

| Module | Durée | Contenu |
|--------|-------|---------|
| 1. Démo dashboard ministre | 45 min | KPI temps réel, comparaisons régionales |
| 2. Souveraineté & sécurité | 30 min | Hébergement CI, ARTCI, audit logs |
| 3. Roadmap & extension | 30 min | Plan déploiement national |
| 4. Q&R stratégique | 15 min | Politique publique |

## 5. Supports de formation

| Format | Quantité | Usage |
|--------|---------|-------|
| Slides PDF | 7 (1 par persona) | Présentiel |
| Vidéos tutoriels courts | ~20 × 1-3 min | Site web + intégrées app |
| Guide papier illustré | 4 (Directeur, Enseignant, ATSEM, Parent) | Distribution école |
| Fiche réflexe (1 page) | 6 (1 par persona principal) | Affichage classe / sac |
| Audio messages | 5 langues à terme | Parents illettrés |
| FAQ web | continue | Self-service |
| Storybook démo | continue | Internes |
| Communauté en ligne | continue | Forum / WhatsApp groupe modéré |

## 6. Calendrier de formation pilote

### Pré-rentrée 2026-09 (école Yamoussoukro)

| Date | Public | Format |
|------|--------|--------|
| 2026-08-15 | Directeur école pilote | Formation 4h sur site |
| 2026-08-20 | Tous les enseignants pilote (~25) | Formation 3h × 2 sessions |
| 2026-08-22 | ATSEM | Formation 2h |
| 2026-08-25 | Réunion parents pilote | Webinaire 30 min + permanence |
| 2026-09-01 | Élèves 3ème, 4ème, 5ème, 6ème | Animation 1h en classe |
| 2026-09-05 | IEPP Yamoussoukro | Formation 3h |
| 2026-09-12 | Sponsor + cabinet | Démo officielle 2h |

### Suivi post-déploiement
- J+15 : visite directeur (informelle)
- J+30 : permanence sur site (1 journée)
- J+60 : retour d'expérience structuré
- J+90 : ajustements + plan continu

## 7. Méthodes pédagogiques

- **Démonstration** par formateur (modélisation)
- **Exercices pratiques** sur environnement de formation (données fictives)
- **Cas concrets** issus du quotidien (ex: "un enfant arrive en retard…")
- **Pair-coaching** entre enseignants
- **Référents** (1 par école : enseignant volontaire formé en profondeur)
- **Auto-formation** : tutoriels vidéo + sandbox produit

## 8. Évaluation (modèle Kirkpatrick)

| Niveau | Mesure | Cible |
|--------|--------|-------|
| **1. Réaction** | Satisfaction post-formation | ≥ 4/5 |
| **2. Apprentissage** | Quiz validation pratique | ≥ 80% |
| **3. Comportement** | Adoption produit après 30j | ≥ 70% |
| **4. Résultats** | Impact sur KPI métier (cf. KPI_METIER) | suivi pilote |

## 9. Référents & ambassadeurs

- 1 référent par école : enseignant volontaire formé en profondeur (8h)
- Mission : support N0, remontée besoins, communauté école
- Reconnaissance : attestation, mention dans bilan annuel
- Animation : réunion mensuelle référents (visio)

## 10. Communauté utilisateurs

- WhatsApp groupes par école (modérés par référent)
- Forum public (à terme) Q&R
- Bulletin d'info trimestriel (newsletter)
- Évènements annuels : "Journée Donisô" pour partage bonnes pratiques

## 11. Mesure de l'effort

| Public | Pers-jour formateur |
|--------|---------------------|
| Directeur (1) | 0,5 j |
| Enseignants (25) | 3 j |
| ATSEM (5) | 0,5 j |
| Parents (~400 familles) | 2 j (réunion + permanence) |
| Élèves (~60 grands) | 1 j |
| IEPP / DREN | 0,5 j |

Total pilote Yamoussoukro : **~7-8 jours formateur**.

## Liens

- [PLAN_COMMUNICATION_UTILISATEURS](PLAN_COMMUNICATION_UTILISATEURS.md)
- [PLAN_DEPLOIEMENT_PILOTE](PLAN_DEPLOIEMENT_PILOTE.md)
- [ACCOMPAGNEMENT_UTILISATEURS](ACCOMPAGNEMENT_UTILISATEURS.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md) — adoption
