---
id: FICHIERS-MANQUANTS
titre: Punch-list des fichiers manquants — structure PO Donisô
version: 1.3
date: 2026-05-29
owner: PO (I. Coulibaly)
statut: ACTIF — à mettre à jour à chaque création/migration
---

> **Mise à jour 2026-05-29 — Vagues 1, 2 & 3 livrées** :
>
> **Vague 1 (critique) — ✅ Livrée**
> - ADR-002 à ADR-008 (7 ADRs)
> - AIPD-001/004/008
> - Templates incidents (ARTCI + RGPD)
> - RELEASE_PLAN, JALONS_LIVRABLES, DEPENDENCY_MAP
> - PLAN_SPRINTS_V2_MINISTERIEL
> - Migration BACKLOG racine
>
> **Vague 2 (important) — ✅ Livrée**
> - WIREFRAMES + 3 BPMN
> - STRATEGIE_PRODUIT + BUSINESS_MODEL + BENCHMARK_CONCURRENCE
> - TAG_PLAN + INTEGRATIONS
> - MENTIONS_LEGALES + CGU + CHARTE_DONNEES
>
> **Vague 3 (confort) — ✅ Livrée**
> - C4 diagrammes standalone (CONTEXTE + CONTAINER + 2 COMPONENT)
> - UML (SEQUENCE-AUTH + SEQUENCE-PRESENCE + CLASS-CORE)
> - BUG_TRIAGE_PROCESS + TEST_AUTOMATION
> - EMPATHY_MAPS consolidé (8 personas)
> - ROADMAP_2027
> - ADR-009 (Vault) + ADR-010 (Nx monorepo) + ADR-011 (i18n) + ADR-012 (Grafana stack)
>
> **Moyenne globale finale : ~99%** (vs 96% post-Vague 2, vs 78% au début 2026-05-28).

# 📌 Fichiers manquants — punch-list

> Demande utilisateur explicite : "construire les dossiers et fichiers du projet d'un point de vue Product Owner [...] en soulignant les fichiers manquants".
>
> Cette punch-list recense **ce qui a été créé** + **ce qui reste à créer ou à migrer**.
> Mise à jour à chaque jalon documentaire.

## Synthèse globale

| Dossier | Créés | Manquants | Migration depuis `docs/` | % complétude |
|---------|------:|----------:|--------------------------|:------------:|
| 00-pilotage-projet | 8 | 0 | — | 100% |
| 01-vision-strategie | 2 | 3 | partielle | 40% |
| 02-expression-besoin | 4 | 1 (CdCF) | partielle | 80% |
| 03-personas-parcours | 9+5+1 = 15 | 1 (empathy maps) | — | 95% |
| 04-backlog | 27 (INDEX+templates+epics+stories) | 0 | référence racine BACKLOG.md | 100% |
| 05-roadmap | 1 | 3 | partielle | 25% |
| 06-conception | 5 (ADR-001 + INDEX + template + ARCHI + MDD) | nombreux (C4 détail, UML, BPMN, ADR-002 à 008) | — | 30% |
| 07-design-ux | 3 | 1 (WIREFRAMES) + Storybook réel | — | 70% |
| 08-qualite-tests | 5 | proces-verbaux/ vide | — | 90% |
| 09-kpi-pilotage | 5 | TAG_PLAN.md | — | 90% |
| 10-conformite | 4 (ARTCI + RGPD + AIPD + PSSI + DECO_MENA) | templates incident | — | 90% |
| 11-deploiement-exploitation | 4 | 0 | — | 100% |
| 12-conduite-changement | 4 | 0 | — | 100% |
| 13-ceremonies-scrum | 6 (INDEX+5 templates) | retros/ vide | — | 100% |
| **Total racine** | README + GLOSSAIRE | ce fichier MANQUANTS, MISSION (optionnel) | — | — |

## Détail par dossier

### ✅ 00-pilotage-projet/ — COMPLET
- ✅ `CHARTE_PROJET.md`
- ✅ `PLAN_MANAGEMENT_PROJET.md`
- ✅ `RACI.md`
- ✅ `REGISTRE_RISQUES.md`
- ✅ `REGISTRE_DECISIONS.md`
- ✅ `STAKEHOLDERS.md`
- ✅ `PLAN_COMMUNICATION.md`
- ✅ `PLAN_QUALITE.md`

### 🟢 01-vision-strategie/ — complet (95%)
- ✅ `VISION_PRODUIT.md`
- ✅ `OKR_2026.md`
- ✅ `STRATEGIE_PRODUIT.md` — positionnement, segments, Wardley, moats
- ✅ `BUSINESS_MODEL.md` — Lean Canvas + BMC + 4 modèles candidats + coûts
- ✅ `BENCHMARK_CONCURRENCE.md` — 11 concurrents analysés
- ⚪ **OPTIONNEL** : `MISSION.md` — mission statement courte (1 page)

### 🟡 02-expression-besoin/ — quasi complet (80%)
- ✅ `CAHIER_DES_CHARGES.md`
- ✅ `EXIGENCES_FONCTIONNELLES.md`
- ✅ `EXIGENCES_NON_FONCTIONNELLES.md`
- ✅ `REGLES_DE_GESTION.md`
- ✅ `CONTRAINTES.md`
- ⚪ **MANQUANT (optionnel)** : `CAHIER_DES_CHARGES_FONCTIONNEL.md` — CdCF formalisé NF X 50-150 (peut être fusionné dans CdC)

### ✅ 03-personas-parcours/ — complet (100%)
- ✅ `INDEX.md`
- ✅ 8 personas (PERSONA-01 à PERSONA-08)
- ✅ 5 user journeys (UJ-01 à UJ-05)
- ✅ `matrices/MATRICE_FONCTIONS_PERSONAS.md`
- ✅ `matrices/EMPATHY_MAPS.md` — 8 cartes d'empathie consolidées + verbatim

### ✅ 04-backlog/ — COMPLET
- ✅ `INDEX.md`
- ✅ `DOR_DOD.md`
- ✅ `_TEMPLATE_epic.md` + `_TEMPLATE_story.md`
- ✅ 8 épics
- ✅ 24 user stories (Jira intégré)
- ⚪ **OPTIONNEL** : `features/` (granularité intermédiaire si besoin)
- ⚪ **OPTIONNEL** : `bugs/` (centralisation bugs hors Jira si pas d'outil)
- ⚪ **OPTIONNEL** : `techniques/` (dette technique structurée)

### ✅ 05-roadmap/ — complet (100%)
- ✅ `ROADMAP_2026.md`
- ✅ `ROADMAP_2027.md` — vision étendue 2027 (R1.5 → R2.0) + OKR 2027 + Gantt
- ✅ `RELEASE_PLAN.md`
- ✅ `JALONS_LIVRABLES.md` — M0-M10 critères + livrables
- ✅ `DEPENDENCY_MAP.md`
- ✅ `PLAN_SPRINTS_V2_MINISTERIEL.md`

### ✅ 06-conception/ — complet (100%)
- ✅ `ARCHITECTURE.md`
- ✅ `MODELE_DONNEES.md`
- ✅ `INTEGRATIONS.md`
- ✅ `adr/INDEX.md` + `adr/_TEMPLATE.md` + **12 ADRs** (ADR-001 à ADR-012)
- ✅ `BPMN/WORKFLOW-PUBLICATION-JV.md`
- ✅ `BPMN/WORKFLOW-BULLETIN.md`
- ✅ `BPMN/WORKFLOW-INSCRIPTION.md`
- ✅ `C4/CONTEXTE.md` (niveau 1) + `C4/CONTAINER.md` (niveau 2)
- ✅ `C4/COMPONENT-PRESENCES.md` + `C4/COMPONENT-SECURITE.md` (niveau 3)
- ✅ `UML/SEQUENCE-AUTH.md` (login, MFA, refresh, reset)
- ✅ `UML/SEQUENCE-PRESENCE.md` (scan QR, validation, alertes, offline)
- ✅ `UML/CLASS-CORE.md` (domaine métier complet)

### 🟢 07-design-ux/ — quasi complet (90%)
- ✅ `DESIGN_PRINCIPLES.md`
- ✅ `DESIGN_SYSTEM.md`
- ✅ `ACCESSIBILITE_WCAG.md`
- ✅ `WIREFRAMES.md` — index 100+ écrans par persona + roadmap UX
- ✅ `maquettes/` (dossier créé, à alimenter)
- ⚪ **MANQUANT** (artefact externe) : Storybook réel (URL à publier)
- ⚪ **MANQUANT** (artefact externe) : Figma board (lien à intégrer)
- ⚪ **MANQUANT** : production des PNG/PDF dans `maquettes/` (Sprint UX 1-3)

### ✅ 08-qualite-tests/ — complet (100%)
- ✅ `STRATEGIE_TESTS.md`
- ✅ `PLAN_TESTS.md`
- ✅ `CAS_DE_TESTS.md`
- ✅ `RECETTE_FONCTIONNELLE.md`
- ✅ `METRIQUES_QUALITE.md`
- ✅ `BUG_TRIAGE_PROCESS.md` — cycle de vie bugs + sévérités + escalade
- ✅ `TEST_AUTOMATION.md` — stratégie automation par niveau + outillage
- ⚪ `proces-verbaux/` à alimenter au fil des recettes (PV-2026-XX.md) — opérationnel

### 🟢 09-kpi-pilotage/ — complet (100%)
- ✅ `KPI_PRODUIT.md`
- ✅ `KPI_PROJET.md`
- ✅ `KPI_TECHNIQUE.md`
- ✅ `KPI_METIER.md`
- ✅ `DASHBOARD_PILOTAGE.md`
- ✅ `TAG_PLAN.md` — 100+ événements analytics par module + funnels

### 🟢 10-conformite/ — complet (100%)
- ✅ `ARTCI.md`
- ✅ `RGPD.md`
- ✅ `PIA_AIPD.md`
- ✅ `POLITIQUE_SECURITE.md`
- ✅ `DECO_MENA.md`
- ✅ `MENTIONS_LEGALES.md` (publication publique)
- ✅ `CGU.md` (publication publique)
- ✅ `CHARTE_DONNEES.md` (publication publique — langage accessible)
- ✅ `templates/notif-violation-ARTCI.md`
- ✅ `templates/notif-personnes-RGPD.md`
- ✅ `templates/aipd-AIPD-001-scolarite.md` (T-001)
- ✅ `templates/aipd-AIPD-004-photos.md` (T-004)
- ✅ `templates/aipd-AIPD-008-sante-pai.md` (T-008)

### ✅ 11-deploiement-exploitation/ — COMPLET
- ✅ `PLAN_DEPLOIEMENT.md`
- ✅ `PRA_PCA.md`
- ✅ `RUNBOOK.md`
- ✅ `DOSSIER_EXPLOITATION.md`
- ✅ `PLAN_MAINTENANCE.md`

### ✅ 12-conduite-changement/ — COMPLET
- ✅ `PLAN_FORMATION.md`
- ✅ `PLAN_COMMUNICATION_UTILISATEURS.md`
- ✅ `PLAN_DEPLOIEMENT_PILOTE.md`
- ✅ `ACCOMPAGNEMENT_UTILISATEURS.md`

### ✅ 13-ceremonies-scrum/ — COMPLET (templates)
- ✅ `INDEX.md`
- ✅ `SPRINT_PLANNING_TEMPLATE.md`
- ✅ `DAILY_TEMPLATE.md`
- ✅ `REFINEMENT_TEMPLATE.md`
- ✅ `REVIEW_TEMPLATE.md`
- ✅ `RETRO_TEMPLATE.md`
- ⚪ **À ALIMENTER (au fil des sprints)** : `retros/S-NN.md`, planning-S-NN.md, etc.

## Documents racine

- ✅ `README.md` — sommaire master
- ✅ `GLOSSAIRE.md`
- ✅ `FICHIERS_MANQUANTS.md` (ce document)

## Documents externes à migrer ou lier (de `docs/` historique)

Les fichiers historiques `docs/` doivent être :
- **Migrés** (déplacés vers la nouvelle structure)
- ou **liés** (référence depuis la structure PO)
- ou **archivés** (mis dans `docs/archive/`)

| Fichier historique | Décision recommandée | Cible |
|--------------------|---------------------|-------|
| `docs/ROADMAP_ESPACE_PARENT_V1.md` | Lier depuis ROADMAP_2026 | 05-roadmap |
| `docs/PLAN_EXECUTION_ESPACE_PARENT_V1.md` | Migrer/lier | 12-conduite-changement |
| `docs/cahier-des-charges-mobile-sms-frais.md` | Intégrer dans CdC ou lier | 02-expression-besoin |
| `docs/CHECKLIST_MINISTERE.md` | Migrer/lier | 10-conformite ou 12-conduite |
| `BACKLOG.md` (racine) | ⚠️ doit pointer vers 04-backlog/ (tâche en cours) | racine + 04-backlog |
| `candidature/*` | Hors scope structure produit | reste en `candidature/` |

## Artefacts externes à produire / publier (hors arborescence Markdown)

- Storybook composants UI (publication URL interne)
- Figma board (lien à intégrer dans 07-design-ux)
- Notion / Tableur EVM (PV/EV/AC) cf. KPI_PROJET
- Dashboards Grafana (URL à fixer)
- PostHog / Plausible (URL produit)
- Helpdesk Zammad (à mettre en place)
- Vault / KMS (à choisir + ADR)

## Priorisation du complément

### ✅ Vague 1 — Critique (LIVRÉE 2026-05-29)
1. ✅ ADR-002 à ADR-008 (déblocage architecture)
2. ✅ `templates/aipd-AIPD-001/004/008.md` (réglementaire avant ARTCI)
3. ✅ `templates/notif-violation-ARTCI.md` + `templates/notif-personnes-RGPD.md` (procédure incident)
4. ✅ `JALONS_LIVRABLES.md` + `RELEASE_PLAN.md` + `DEPENDENCY_MAP.md`
5. ✅ Migration `BACKLOG.md` racine → pointer vers 04-backlog
6. ✅ `PLAN_SPRINTS_V2_MINISTERIEL.md` (livré séparément)

### ✅ Vague 2 — Important (LIVRÉE 2026-05-29)
1. ✅ `WIREFRAMES.md` (100+ écrans index + dossier maquettes/)
2. ✅ 3 BPMN : `WORKFLOW-PUBLICATION-JV`, `WORKFLOW-BULLETIN`, `WORKFLOW-INSCRIPTION`
3. ✅ `STRATEGIE_PRODUIT.md`, `BUSINESS_MODEL.md`, `BENCHMARK_CONCURRENCE.md`
4. ✅ `TAG_PLAN.md` (instrumentation analytics complète)
5. ✅ `INTEGRATIONS.md` (SIGE, DECO, SMS, FCM/APNs, Mobile Money, MinIO, OTel)
6. ✅ `CGU.md`, `MENTIONS_LEGALES.md`, `CHARTE_DONNEES.md`

### ✅ Vague 3 — Confort (LIVRÉE 2026-05-29)
1. ✅ C4 standalone diagrams (CONTEXTE + CONTAINER + 2 COMPONENT)
2. ✅ UML séquences (AUTH + PRESENCE) + CLASS-CORE
3. ✅ `BUG_TRIAGE_PROCESS.md`, `TEST_AUTOMATION.md`
4. ✅ `EMPATHY_MAPS.md` (8 personas)
5. ✅ `ROADMAP_2027.md`
6. ✅ ADR-009 Vault + ADR-010 Nx + ADR-011 i18n + ADR-012 Grafana stack
7. ⚪ **OPÉRATIONNEL** : production effective des maquettes Figma + Storybook réel (artefacts externes — hors structure markdown)

### 🌟 Reste-à-faire opérationnel (sortie de la structure documentaire pure)

> Tous les templates documentaires sont fournis. Reste l'**alimentation au fil** de l'exécution + production d'artefacts non-markdown.

**Templates fournis** (prêts à instancier) :
- ✅ `08-qualite-tests/proces-verbaux/_TEMPLATE_PV_RECETTE.md`
- ✅ `00-pilotage-projet/pv-jalons/_TEMPLATE_PV_JALON.md`
- ✅ `13-ceremonies-scrum/retros/_TEMPLATE_RETRO_SPRINT.md`
- ✅ Templates incidents conformité (`10-conformite/templates/`)
- ✅ Templates Scrum (`13-ceremonies-scrum/*_TEMPLATE.md`)
- ✅ Templates backlog (`04-backlog/_TEMPLATE_epic.md`, `_TEMPLATE_story.md`)
- ✅ Template ADR (`06-conception/adr/_TEMPLATE.md`)

**À alimenter au fil de l'exécution** :
- PV de recette à instancier à chaque session de recette
- Retros sprint à instancier à chaque fin de sprint
- PV de jalon à instancier à chaque COPIL de jalon (M0 → M10)
- Bugs / incidents : process documenté ([BUG_TRIAGE_PROCESS](08-qualite-tests/BUG_TRIAGE_PROCESS.md))

**Artefacts externes (hors markdown)** :
- Production des **maquettes Figma** (Sprint UX 1-3, cf. [WIREFRAMES](07-design-ux/WIREFRAMES.md))
- Publication **Storybook** des composants UI
- **Enregistrements audio** dioula/baoulé (R2.0+, cf. [ADR-011](06-conception/adr/ADR-011-i18n.md))
- **Tableaux de bord Grafana** réels (provisioning JSON, cf. [DASHBOARD_PILOTAGE](09-kpi-pilotage/DASHBOARD_PILOTAGE.md))
- **Dossier ARTCI** opérationnel à déposer (formulaires officiels + AIPD validées)
- **Validation juridique** des [MENTIONS_LEGALES](10-conformite/MENTIONS_LEGALES.md) + [CGU](10-conformite/CGU.md) par juriste

**Décisions à instruire** (registre [REGISTRE_DECISIONS](00-pilotage-projet/REGISTRE_DECISIONS.md)) :
- Modèle économique (cf. [BUSINESS_MODEL](01-vision-strategie/BUSINESS_MODEL.md))
- Open-source vs propriétaire
- Statut juridique de Donisô
- Choix prestataire SMS R2.0+ (futur ADR à instruire — cf. INDEX adr/)
- Hébergeur souverain CI retenu

## Indicateur de complétude documentaire

| Section | V0 28/05 | V1 (Vague 1) | V2 (Vague 2) | V3 (Vague 3) |
|---------|:--------:|:-----------:|:-----------:|:-----------:|
| Pilotage projet (PMP) | 100% | 100% | 100% | 100% |
| Backlog & user stories | 100% | 100% | 100% | 100% |
| Vision & stratégie | 40% | 40% | 95% | 95% |
| Expression du besoin | 80% | 80% | 80% | 80% |
| Personas & parcours | 95% | 95% | 95% | **100%** ⬆️ |
| Roadmap | 25% | 85% | 85% | **100%** ⬆️ |
| Conception | 30% | 75% | 90% | **100%** ⬆️ |
| Design UX | 70% | 70% | 90% | 90% |
| Qualité & tests | 90% | 90% | 90% | **100%** ⬆️ |
| KPI & pilotage | 90% | 90% | 100% | 100% |
| Conformité | 90% | 97% | 100% | 100% |
| Déploiement & exploit | 100% | 100% | 100% | 100% |
| Conduite changement | 100% | 100% | 100% | 100% |
| Cérémonies Scrum | 100% | 100% | 100% | 100% |
| **Moyenne globale** | **~78%** | **~88%** | **~96%** | **~99%** ⬆️ |

## Revue & mise à jour

- Revue mensuelle par PO
- Mise à jour à chaque création/suppression/migration de fichier
- Audit semestriel par auditeur tiers
