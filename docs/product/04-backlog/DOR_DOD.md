---
id: DOR-DOD-001
titre: Definition of Ready & Definition of Done
version: 1.0
date: 2026-05-27
---

# 🚦 Definition of Ready (DoR) & Definition of Done (DoD)

## ✅ Definition of Ready — une story est PRÊTE si :

- [ ] **INVEST** : Independent, Negotiable, Valuable, Estimable, Small, Testable.
- [ ] Format **« En tant que [persona], je veux [action], afin de [valeur] »** respecté.
- [ ] **Critères d'acceptation** explicites (Gherkin Given/When/Then ou checklist).
- [ ] **Persona** identifié (référencé dans `03-personas-parcours/`).
- [ ] **Maquette/wireframe** attaché si UI.
- [ ] **Dépendances** identifiées (autres stories, services externes, validations légales).
- [ ] **Données de test** prévues (jeux de données pertinents).
- [ ] **NFR** mentionnées si pertinentes (perf, sécu, a11y).
- [ ] **Estimation** faite par l'équipe (planning poker).
- [ ] **Taille** ≤ 8 pts (sinon découper).
- [ ] **Validée par le PO**.

## ✅ Definition of Done — une story est TERMINÉE si :

### Code & tests
- [ ] Code écrit conformément aux [conventions](../../CONVENTIONS.md).
- [ ] Code revu (≥ 1 reviewer + Lead Dev si architecture).
- [ ] Mergé sur `main` via PR.
- [ ] Tests unitaires écrits, couverture ≥ 85% backend / 80% frontend.
- [ ] Tests d'intégration / E2E ajoutés si pertinent.
- [ ] Pas de régression (suite complète verte).

### Qualité & sécurité
- [ ] Lighthouse ≥ 85 (mobile + desktop) si écran public.
- [ ] axe-core 0 violation critique / sérieuse.
- [ ] `npm audit` / Snyk : 0 vulnérabilité haute ou critique.
- [ ] Logs / métriques ajoutés (observabilité).
- [ ] RBAC + multi-tenant respectés (TenantGuard sur toute nouvelle route backend).

### Documentation
- [ ] Critères d'acceptation tous validés.
- [ ] Documentation API (Swagger) à jour si endpoint.
- [ ] CHANGELOG mis à jour.
- [ ] ADR rédigé si décision d'architecture.

### Validation
- [ ] Démo en sprint review faite et acceptée.
- [ ] Déployé en environnement de recette.
- [ ] Validation PO.
- [ ] Si critique → validation RSSI / DPO.

## 📐 Définition par taille

| Story points | Charge approximative | Découpe ? |
|--------------|----------------------|-----------|
| 1 | < 1 j-h | Non |
| 2 | ~1 j-h | Non |
| 3 | 1-2 j-h | Non |
| 5 | 2-4 j-h | Non |
| 8 | 4-7 j-h | Limite haute |
| 13 | 1-2 sprints | **Découper en stories** |
| 21 | > 2 sprints | **Découper en features** |

## 🧪 Stratégie de tests par type de story

| Type story | Unit | Intégration | E2E | Recette manuelle | NFR (perf/sécu) |
|------------|------|-------------|-----|------------------|-----------------|
| Module backend nouveau | ✅ | ✅ | ⚠️ si critique | ⚠️ | ✅ si sensible |
| Endpoint API | ✅ | ✅ | ⚠️ | — | — |
| Composant UI | ✅ | — | ⚠️ | ✅ | ✅ a11y |
| Workflow utilisateur | — | ✅ | ✅ | ✅ | — |
| Migration données | ✅ | ✅ | — | ✅ | — |
| Story sécurité | ✅ | ✅ | ✅ | — | ✅ (pentest) |
