---
id: QUA-001
titre: Plan qualité projet
version: 1.0
date: 2026-05-27
référentiels: [ISO 25010, ISO 27001, RGPD, OWASP Top 10]
---

# ✅ Plan qualité

## 1. Objectifs qualité

| Objectif | Cible | Indicateur | Fréquence |
|----------|-------|------------|-----------|
| Couverture tests unitaires backend | ≥ 85% | `jest --coverage` | À chaque PR |
| Couverture tests unitaires frontend | ≥ 80% | `ng test --code-coverage` | À chaque PR |
| Tests E2E critiques (matrice cross-tenant) | 100% pass | CI GitHub Actions | À chaque PR sur main |
| Disponibilité SLO production | ≥ 99.5% | Monitoring | Mensuel |
| Temps de réponse API p95 | < 500 ms | Métriques Prometheus | Mensuel |
| Vulnérabilités critiques (Snyk, npm audit) | 0 | Scan CI | À chaque PR |
| Score Lighthouse PWA | ≥ 85 | Lighthouse CI | À chaque release |
| Score accessibilité (axe-core) | ≥ 90 | axe-core | À chaque release |
| Dette technique (Sonar) | Note A | SonarQube | Continu |

## 2. Référentiels appliqués

- **ISO 25010** (qualité produit logiciel) : adéquation fonctionnelle, performance, compatibilité, ergonomie, fiabilité, sécurité, maintenabilité, portabilité.
- **ISO 27001** (sécurité de l'information).
- **RGPD** (Union Européenne, transposition CI).
- **Loi 2013-450** (Côte d'Ivoire — protection données personnelles).
- **OWASP Top 10** (sécurité applicative).
- **WCAG 2.2 AA** (accessibilité).

## 3. Process qualité

### 3.1 Code

- **Revue de code obligatoire** (≥ 1 reviewer + approbation Lead Dev pour PR architecture).
- **Conventions** : voir [CONVENTIONS.md](../../CONVENTIONS.md).
- **Linters** : ESLint, Stylelint, Prettier en pré-commit (Husky).
- **Type checking** : `tsc --noEmit` strict mode.
- **Sécurité** : pas de credentials en clair, validation des entrées, chiffrement des données sensibles.

### 3.2 Tests (cycle en V)

| Niveau | Outil | Responsable | Trigger |
|--------|-------|-------------|---------|
| Unitaire | Jest (backend) / Karma+Jasmine (frontend) | Devs | Pré-commit + PR |
| Intégration | Jest + Supertest (backend) | Devs / QA | PR |
| E2E | Jest (mongo-memory) + Playwright (à venir) | QA | PR sur main |
| Recette (UAT) | Manuel + PV signé | MOA + utilisateurs pilotes | Avant release |
| Performance | k6 (à venir) | OPS | Avant release majeure |
| Sécurité | OWASP ZAP + Snyk + npm audit | RSSI | Continu |

### 3.3 Documentation

- Tout livrable est en markdown sous Git.
- ADR obligatoire pour toute décision d'architecture.
- API documentée via Swagger/OpenAPI.

## 4. Definition of Ready (DoR)

Une user story est prête (Ready) si :

- [ ] Story rédigée au format INVEST : « En tant que X, je veux Y, afin de Z ».
- [ ] Critères d'acceptation au format Gherkin (Given/When/Then) ou checklist.
- [ ] Mockup/wireframe attaché si UI.
- [ ] Dépendances identifiées.
- [ ] Estimation faite (story points en Fibonacci).
- [ ] Pas plus de 8 SP (sinon découpe).
- [ ] Validée par PO.

Voir [04-backlog/DOR_DOD.md](../04-backlog/DOR_DOD.md).

## 5. Definition of Done (DoD)

Une user story est terminée (Done) si :

- [ ] Code écrit, revu, mergé sur main.
- [ ] Tests unitaires verts, couverture respectée.
- [ ] Tests d'intégration / E2E pertinents verts.
- [ ] Documentation mise à jour (CdC, ADR si pertinent, README, CHANGELOG).
- [ ] Démo passée et validée en sprint review.
- [ ] Déployé en environnement de recette.
- [ ] Pas de régression détectée.
- [ ] Critères d'acceptation tous validés.

## 6. Plan d'audit qualité

| Audit | Fréquence | Auditeur |
|-------|-----------|----------|
| Audit sécurité interne (code + infra) | Trimestriel | RSSI |
| Audit sécurité externe (pentest) | Annuel | Prestataire externe |
| Audit RGPD / ARTCI | Annuel | DPO + ARTCI |
| Audit code (SonarQube) | Continu | Équipe |
| Audit performance | Avant chaque release majeure | OPS |
