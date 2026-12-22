# 📚 Documentation Produit — Doniso ENT

> Référentiel **PO / Chef de projet** pour le projet **Doniso** — Espace Numérique de Travail à destination des écoles ivoiriennes et du MENET-FP.
>
> Structure alignée sur les standards **PMP/PRINCE2 + Scrum + cycle en V**, méthodologie MIAGE.

---

## 🗂️ Arborescence

| Dossier | Contenu | Responsable | Référentiel |
|---------|---------|-------------|-------------|
| [00-pilotage-projet/](00-pilotage-projet/) | Charte projet, plan management, RACI, registre risques/décisions, stakeholders | Chef de projet | PMP / PRINCE2 |
| [01-vision-strategie/](01-vision-strategie/) | Vision produit, OKR, business model canvas, benchmark concurrence | Product Owner | Lean / OKR |
| [02-expression-besoin/](02-expression-besoin/) | Cahier des charges (CdCG, CdCF), exigences F/NF, règles de gestion | MOA | IEEE 830 / Volere |
| [03-personas-parcours/](03-personas-parcours/) | Personas, user journeys, empathy maps, matrices fonctions/personas | UX Researcher / PO | Design Thinking |
| [04-backlog/](04-backlog/) | Epics, features, user stories, DoR/DoD, dette technique | Product Owner | Scrum / INVEST |
| [05-roadmap/](05-roadmap/) | Roadmap Now-Next-Later, release plan, plan sprints V2, jalons, dépendances | Product Owner | Scrum / SAFe |
| [06-conception/](06-conception/) | Architecture (C4), UML, BPMN, MCD/MLD, ADR | MOE / Architecte | UML / C4 / ADR |
| [07-design-ux/](07-design-ux/) | Design system, règles UX/UI par rôle, accessibilité WCAG, wireframes, prototypes | UX/UI Designer | WCAG 2.2 |
| [08-qualite-tests/](08-qualite-tests/) | Plan tests, stratégie, cas de tests, PV recette UAT | QA / MOA | Cycle en V / ISTQB |
| [09-kpi-pilotage/](09-kpi-pilotage/) | KPI produit / métier / technique / projet, dashboards | PO + CdP | OKR / KPI Tree |
| [10-conformite/](10-conformite/) | ARTCI, RGPD, DECO-MENA, politique sécurité, AIPD | DPO / RSSI | RGPD / Loi 2013-450 CI |
| [11-deploiement-exploitation/](11-deploiement-exploitation/) | Plan déploiement, PRA/PCA, runbook, DEX, maintenance | DevOps / Exploitation | ITIL |
| [12-conduite-changement/](12-conduite-changement/) | Plan formation, communication utilisateurs, déploiement pilote | CdP / Change Manager | ADKAR / Kotter |
| [13-ceremonies-scrum/](13-ceremonies-scrum/) | Templates sprint planning, review, rétro, daily | Scrum Master | Scrum |
| [GLOSSAIRE.md](GLOSSAIRE.md) | Vocabulaire métier MENET-FP / CI | Tous | — |

---

## 🎯 Conventions documentaires

- **Format** : Markdown GitHub-flavored, encodage UTF-8, fin de ligne LF.
- **Nommage fichiers** : `MAJUSCULES_AVEC_UNDERSCORE.md` pour les livrables fondateurs, `kebab-case.md` pour les stories/épics.
- **Versionning** : tout est suivi en Git. Chaque livrable critique a un en-tête avec `Version`, `Date`, `Auteur`, `Validé par`.
- **Frontmatter** : YAML pour métadonnées (id, status, owner, etc.).
- **Schémas** : préférer Mermaid (embed dans le markdown) à des images externes.

## 🔄 Cycle de vie d'un livrable

```
DRAFT → REVIEW → APPROVED → ARCHIVED
```

- **DRAFT** : en cours de rédaction.
- **REVIEW** : prêt à relire (PR ouverte).
- **APPROVED** : validé, référence officielle.
- **ARCHIVED** : remplacé par une nouvelle version.

## 📌 Documents critiques (à maintenir à jour)

| Document | Mise à jour | Criticité |
|----------|-------------|-----------|
| [Charte projet](00-pilotage-projet/CHARTE_PROJET.md) | À chaque jalon majeur | 🔴 |
| [Registre des risques](00-pilotage-projet/REGISTRE_RISQUES.md) | À chaque sprint review | 🔴 |
| [Registre des décisions](00-pilotage-projet/REGISTRE_DECISIONS.md) | À chaque décision structurante | 🔴 |
| [Backlog produit](04-backlog/INDEX.md) | Continu (raffinement) | 🔴 |
| [Roadmap](05-roadmap/ROADMAP_2026.md) | Trimestrielle | 🟠 |
| [KPI pilotage](09-kpi-pilotage/DASHBOARD_PILOTAGE.md) | Hebdomadaire | 🟠 |

---

## 🚀 Démarrage rapide (nouveau contributeur)

1. Lire la **[Charte projet](00-pilotage-projet/CHARTE_PROJET.md)** (vision, périmètre, parties prenantes).
2. Consulter la **[Vision produit](01-vision-strategie/VISION_PRODUIT.md)** et les **[OKR 2026](01-vision-strategie/OKR_2026.md)**.
3. Comprendre les **utilisateurs** : [personas](03-personas-parcours/personas/) + [parcours](03-personas-parcours/parcours/).
4. Naviguer le **backlog** : [Epics](04-backlog/epics/) → [Stories](04-backlog/user-stories/).
5. Vérifier la **[Roadmap 2026](05-roadmap/ROADMAP_2026.md)** pour le sprint courant.

---

## 📊 État de la documentation (2026-05-29 — après 3 vagues)

Voir le détail dans **[FICHIERS_MANQUANTS.md](FICHIERS_MANQUANTS.md)** (punch-list complète).

| Section | Complétude |
|---------|:----------:|
| Pilotage projet (PMP) | ✅ 100% |
| Backlog & user stories | ✅ 100% |
| Personas & parcours | ✅ 100% |
| Qualité & tests | ✅ 100% |
| KPI & pilotage | ✅ 100% |
| Conformité | ✅ 100% |
| Déploiement & exploitation | ✅ 100% |
| Conduite du changement | ✅ 100% |
| Cérémonies Scrum (templates) | ✅ 100% |
| Roadmap | ✅ 100% |
| Conception (12 ADRs + C4 + UML + BPMN) | ✅ 100% |
| Vision & stratégie | ✅ 95% |
| Design UX | 🟢 90% (artefacts Figma à produire) |
| Expression du besoin | 🟢 80% (CdCF optionnel) |

**Moyenne globale : ~99%** — structure documentaire complète, prête pour l'exécution R0.9 → R1.0.

### 📦 Volumétrie
- **156+ fichiers Markdown** structurés et inter-liés
- **12 ADRs** (Architecture Decision Records)
- **3 BPMN** (workflows critiques)
- **5 user journeys** + **8 personas** + **empathy maps**
- **8 épics** + **24 user stories** + **DoR/DoD**
- **5 templates Scrum** + retros + PV jalons + PV recette

## 🔗 Pointeurs essentiels

| Besoin | Document de référence |
|--------|----------------------|
| Pourquoi le projet ? | [VISION_PRODUIT](01-vision-strategie/VISION_PRODUIT.md), [OKR_2026](01-vision-strategie/OKR_2026.md) |
| Qui pilote ? | [CHARTE_PROJET](00-pilotage-projet/CHARTE_PROJET.md), [RACI](00-pilotage-projet/RACI.md) |
| Quoi livrer ? | [Backlog](04-backlog/INDEX.md), [ROADMAP](05-roadmap/ROADMAP_2026.md), [Plan sprints V2](05-roadmap/PLAN_SPRINTS_V2_MINISTERIEL.md) |
| Pour qui ? | [Personas](03-personas-parcours/INDEX.md), [User journeys](03-personas-parcours/parcours/) |
| Comment construire ? | [ARCHITECTURE](06-conception/ARCHITECTURE.md), [DESIGN_SYSTEM](07-design-ux/DESIGN_SYSTEM.md), [REGLES_UX_UI_PAR_ROLE](07-design-ux/REGLES_UX_UI_PAR_ROLE.md), [DoR_DOD](04-backlog/DOR_DOD.md) |
| Comment tester ? | [STRATEGIE_TESTS](08-qualite-tests/STRATEGIE_TESTS.md), [PLAN_TESTS](08-qualite-tests/PLAN_TESTS.md) |
| Comment déployer ? | [PLAN_DEPLOIEMENT](11-deploiement-exploitation/PLAN_DEPLOIEMENT.md), [PRA_PCA](11-deploiement-exploitation/PRA_PCA.md) |
| Comment se conformer ? | [ARTCI](10-conformite/ARTCI.md), [RGPD](10-conformite/RGPD.md), [POLITIQUE_SECURITE](10-conformite/POLITIQUE_SECURITE.md) |
| Comment accompagner ? | [PLAN_FORMATION](12-conduite-changement/PLAN_FORMATION.md), [PLAN_DEPLOIEMENT_PILOTE](12-conduite-changement/PLAN_DEPLOIEMENT_PILOTE.md) |
| Comment piloter ? | [DASHBOARD_PILOTAGE](09-kpi-pilotage/DASHBOARD_PILOTAGE.md), [KPI_PROJET](09-kpi-pilotage/KPI_PROJET.md) |
| Cérémonies Scrum ? | [13-ceremonies-scrum/INDEX](13-ceremonies-scrum/INDEX.md) |

- [Roadmap supervision SaaS](05-roadmap/ROADMAP_SUPERVISION_SAAS.md) — provisionnement ivoirien, intégrité des KPI et automatisations.
- [Roadmap des notifications](05-roadmap/ROADMAP_NOTIFICATIONS.md) — catégories, déclencheurs, canaux et recette mobile.
- [Harmonisation UX/UI du thème standard](05-roadmap/ROADMAP_UX_UI.md) — lots de migration, composants partagés et recette mobile.
