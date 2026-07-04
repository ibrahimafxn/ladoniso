---
id: QA-STRATEGIE
titre: Stratégie de tests Donisô
version: 1.0
date: 2026-05-28
référentiels: [ISTQB Foundation, ISO 25010, Cycle en V]
owner: QA Lead
---

# 🧪 Stratégie de tests

## 1. Objectifs

- **Confiance** : livrer en production avec un risque maîtrisé.
- **Cycle court** : feedback < 10 min en local, < 30 min en CI.
- **Couverture** : 80% back / 70% front (ligne) — focalisée sur les chemins critiques.
- **Conformité** : aligné cycle en V (chaque livrable de spec a son livrable de test).
- **Coût** : pyramide des tests respectée pour ROI maximum.

## 2. Pyramide des tests

```
                   ▲
                 ◢ ◣          E2E (~5%)   ← parcours critiques bout-en-bout
              ◢       ◣
            ◢ Intégration ◣  (~15%)       ← module + DB + API
         ◢                  ◣
       ◢      Unitaires       ◣  (~80%)   ← logique pure, services, guards
     ◢________________________◣
```

| Niveau | Cible % | Outils | Vitesse |
|--------|---------|--------|---------|
| **Unitaires** | 80% | Jest (back), Jasmine/Karma (front) | < 5s par test |
| **Intégration** | 15% | Jest + MongoMemoryServer, Cypress component | < 30s |
| **E2E** | 5% | Cypress / Playwright | < 5 min |
| **Manuels exploratoires** | n/a | Charters | sessions 90 min |

## 3. Cycle en V — Correspondance spec ↔ tests

| Phase de spec | Livrable spec | Niveau de test correspondant |
|--------------|--------------|------------------------------|
| Cahier des charges | CdC | **Recette utilisateur (UAT)** |
| Spec fonctionnelle (CdCF) | EXIGENCES_FONCTIONNELLES | **Tests fonctionnels / E2E** |
| Spec technique (architecture) | ARCHITECTURE, ADR | **Tests d'intégration** |
| Code détaillé | code source | **Tests unitaires** |

## 4. Types de tests par enjeu

### 4.1 Fonctionnels
- Tests positifs (happy path)
- Tests négatifs (mauvais inputs, droits insuffisants)
- Edge cases (limites, vides, null)
- Tests de régression (suite automatisée à chaque PR)

### 4.2 Multi-tenant (critique projet Donisô)
- Matrice **cross-tenant** systématique : un user de l'école A ne peut JAMAIS accéder aux données école B (R-007).
- Suite dédiée : `backend/test/cross-tenant-matrix.e2e-spec.ts`
- 100% des routes touchant des données school-scope sont testées.
- Verdict bloquant en CI.

### 4.3 Sécurité
- Tests authentification (JWT valide / invalide / expiré)
- Tests autorisation (RBAC 11 rôles × routes critiques)
- Tests OWASP Top 10 (injection, XSS, IDOR, BAC, etc.)
- Scan SAST (SonarQube, Snyk)
- Scan dépendances (`npm audit`, Dependabot)

### 4.4 Performance
- Smoke perf en CI (10 RPS, p95 < 500ms)
- Charge mensuelle (k6) : 1 000 RPS soutenus 10 min
- Stress trimestriel : pic d'inscription rentrée scolaire (objectif 5 000 RPS)
- Référence NFR : voir [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)

### 4.5 Accessibilité
- Lint axe-core dans tests unitaires Angular
- Audit Lighthouse > 90 sur 5 pages clés
- Audit manuel WCAG 2.2 AA semestriel par tiers

### 4.6 Compatibilité
- Navigateurs : Chrome / Firefox / Safari (2 dernières versions) + Edge
- Mobile : iOS 14+ / Android 8+
- Connexion : 3G simulée (Lighthouse throttling)

### 4.7 Non-régression
- Suite automatisée à chaque PR (Cypress E2E critique)
- Build bloqué si suite échoue

## 5. Environnements

| Env | Usage | Données | Pilotage |
|-----|-------|---------|---------|
| **Local** | Dev | Seeds + sourceDemo | Dev |
| **CI** | Tests automatisés | MongoMemoryServer | GitHub Actions |
| **Recette** | UAT métier | Anonymisée production | PO + QA |
| **Préprod** | Smoke release | Miroir production | OPS |
| **Production** | Live | Réelles | OPS + DPO |

## 6. Definition of Done — Tests (extrait DoD)

- [ ] Tous tests unitaires passent
- [ ] Couverture ≥ 80% sur le code modifié
- [ ] Tests E2E happy path ajoutés/maintenus
- [ ] Test cross-tenant ajouté si route school-scope
- [ ] Test RBAC ajouté si nouvelle route protégée
- [ ] PR review + un test review séparé pour les routes sensibles
- [ ] Aucun warning lint ESLint / Angular / Sonar

## 7. Pilotage qualité

| Indicateur | Cible | Fréquence | Owner |
|-----------|-------|-----------|-------|
| Couverture back | ≥ 80% | À chaque PR | QA |
| Couverture front | ≥ 70% | À chaque PR | QA |
| Bugs prod par sprint | < 3 P1+P2 | Sprint | PO + QA |
| MTTR bug critique | < 4h | Incident | OPS + Lead Dev |
| Cycle PR review → merge | < 24h | Hebdo | SM |
| % tests flaky | < 2% | Mensuel | QA |

## 8. Stratégie de mock

- ✅ Mocks autorisés : services tiers externes (API SMS, FCM, paiement), horloge
- ❌ Mocks interdits sur la **base de données dans les tests d'intégration** (cf. mémoire `e2e-app-spec-precassee` — risque migration silencieuse)
- ✅ MongoMemoryServer pour les unitaires services/repositories

## 9. Outillage

| Catégorie | Outil | Justification |
|----------|-------|---------------|
| Test runner | Jest | Standard NestJS |
| Mock DB | mongodb-memory-server | Iso production schéma |
| Test E2E | Cypress | Mature, ergonomie |
| Mock front | MSW | API mock sans backend |
| Lint | ESLint + Sonar | Qualité statique |
| Couverture | Istanbul (Jest --coverage) | Standard |
| Perf | k6 | Scriptable, CI-friendly |
| A11y | axe-core + Lighthouse CI | WCAG 2.2 |
| Sécu SAST | SonarQube + Snyk | OWASP + supply chain |

## 10. Livrables Cycle en V

- [PLAN_TESTS.md](PLAN_TESTS.md) — Plan de tests global
- [CAS_DE_TESTS.md](CAS_DE_TESTS.md) — Catalogue cas de tests fonctionnels
- [RECETTE_FONCTIONNELLE.md](RECETTE_FONCTIONNELLE.md) — Cahier de recette utilisateur
- [METRIQUES_QUALITE.md](METRIQUES_QUALITE.md) — KPI qualité produits/tests
- `proces-verbaux/` — PV de recette signés métier

## Liens

- [Cahier des charges](../02-expression-besoin/CAHIER_DES_CHARGES.md)
- [Exigences non-fonctionnelles](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
- [DoR / DoD](../04-backlog/DOR_DOD.md)
- [Plan qualité](../00-pilotage-projet/PLAN_QUALITE.md)
