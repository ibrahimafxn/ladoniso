---
id: TEST_AUTOMATION
titre: Stratégie d'automatisation des tests Donisô
version: 1.0
date: 2026-05-29
owner: QA Lead + Lead Dev
référentiel: Test Automation Pyramid + CI/CD best practices
---

# 🤖 Stratégie d'automatisation des tests

> Approche détaillée de l'automatisation par niveau (unit / integration / E2E) avec outillage et coverage cibles.

## 1. Vision

Automatiser **tout ce qui est répétable** pour :
- Détecter les régressions immédiatement
- Permettre une intégration continue confiante
- Libérer les QA pour les tests exploratoires à forte valeur
- Garantir la conformité (cross-tenant, RBAC, sécurité)

## 2. Pyramide des tests (rappel)

```
                 ▲
              ◢ E2E ◣            ~5%   → parcours utilisateurs critiques
            ◢       ◣
          ◢  Intégr.  ◣          ~15%  → modules + BD + API
       ◢                ◣
     ◢    Unitaires       ◣      ~80%  → logique pure, services, guards
   ◢_______________________◣
```

| Niveau | Quantité visée | Temps exé | Coût maintenance |
|--------|---------------|-----------|------------------|
| Unitaires | 1500+ | < 5 min total | Bas |
| Intégration | 200-300 | < 15 min total | Moyen |
| E2E | 30-50 critiques | < 10 min total | Élevé |

## 3. Tests unitaires (back NestJS)

### 3.1 Stack
- **Test runner** : Jest (standard NestJS)
- **Assertions** : Jest builtin + matchers custom
- **Mocking** : jest.mock + ts-mockito si besoin
- **Coverage** : Istanbul (via Jest --coverage)

### 3.2 Cibles
- 100% des **services métier**
- 100% des **guards** (TenantGuard, RbacGuard, OwnershipGuard, JwtAuthGuard)
- 100% des **utils / value objects**
- 80%+ des **controllers** (orchestration)
- 50%+ des **repositories** (Mongoose models — la plupart testés en intégration)

### 3.3 Coverage cible
- **Branches** : ≥ 80%
- **Functions** : ≥ 85%
- **Lines** : ≥ 80%
- **Statements** : ≥ 80%

### 3.4 Conventions
```typescript
// PresencesService.spec.ts
describe('PresencesService', () => {
  let service: PresencesService;
  let mockRepo: jest.Mocked<PresenceRepository>;

  beforeEach(() => {
    mockRepo = createMock<PresenceRepository>();
    service = new PresencesService(mockRepo);
  });

  describe('scanQr', () => {
    it('should refuse QR from another ecole (cross-tenant)', async () => {
      // Given QR signé pour école A
      // When user de école B scan
      // Then ForbiddenException + audit log
    });

    it('should mark Retard if scan after H+30min', async () => {});
    it('should mark Present if scan before H', async () => {});
    it('should upsert on re-scan same day (idempotency)', async () => {});
  });
});
```

### 3.5 Patterns
- **AAA** (Arrange / Act / Assert)
- **Given / When / Then** (BDD-style)
- 1 expect par test (sauf vérifications cohérentes)
- Factories pour fixtures (`fixtures/eleves.factory.ts`)
- Pas de logique métier dans les tests (sinon dupliqué + faux positifs)

## 4. Tests d'intégration

### 4.1 Stack
- **Test runner** : Jest
- **MongoDB** : `mongodb-memory-server` (in-memory, iso-prod schéma)
- **HTTP** : Supertest (test des controllers via app NestJS)
- **Auth** : token JWT généré pour tests

### 4.2 Cibles
- Controllers → service → repository → Mongo (chemin complet)
- Workflows multi-étapes (workflow journal de vie validation, bulletin, etc.)
- Migrations data (chaque migration testée up + down)

### 4.3 Stratégie de données
- **Setup** : seeds idempotents avant chaque test (`sourceDemo`)
- **Cleanup** : drop database après chaque test suite
- **Isolation** : 1 database in-memory par worker Jest

### 4.4 Exemple
```typescript
describe('POST /api/v1/presences (integration)', () => {
  let app: INestApplication;
  let token: string;
  let ecoleA: Ecole;

  beforeAll(async () => {
    app = await createTestApp(); // in-memory mongo
    ecoleA = await seedEcole();
    token = await loginAs('ENSEIGNANT', ecoleA._id);
  });

  it('should create presence in same ecole', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/presences')
      .set('Authorization', `Bearer ${token}`)
      .send({ eleveId: '...', statut: 'P', demiJournee: 'M' });
    expect(res.status).toBe(201);
  });

  it('should refuse presence cross-tenant (bloquant CI)', async () => {
    const ecoleB = await seedEcole();
    const eleveB = await seedEleve(ecoleB._id);
    const res = await request(app.getHttpServer())
      .post('/api/v1/presences')
      .set('Authorization', `Bearer ${token}`) // user de ecole A
      .send({ eleveId: eleveB._id, statut: 'P' });
    expect(res.status).toBe(403);
  });
});
```

## 5. Tests E2E

### 5.1 Stack
- **Framework** : Cypress (mature, ergonomie)
- **Alternative** : Playwright si besoin multi-navigateur
- **Environnement** : staging (proche prod)

### 5.2 Cibles (parcours critiques uniquement)
Mapping des E2E sur les [User Journeys](../03-personas-parcours/parcours/) :

| UJ | E2E | Statut |
|----|-----|--------|
| UJ-01 Parent alerte | `e2e/parent-alerte.cy.ts` | ⚪ |
| UJ-02 Enseignant appel | `e2e/enseignant-appel.cy.ts` | ⚪ |
| UJ-03 Directeur pilotage | `e2e/directeur-pilotage.cy.ts` | ⚪ |
| UJ-04 IEPP consolidation | `e2e/iepp-consolidation.cy.ts` | ⚪ |
| UJ-05 Ministère | `e2e/ministere-dashboard.cy.ts` | ⚪ |
| Auth + MFA | `e2e/auth-mfa.cy.ts` | ⚪ |
| Inscription + parent | `e2e/inscription.cy.ts` | ⚪ |
| Publication JV consentement | `e2e/jv-publication.cy.ts` | ⚪ |
| Bulletin trimestriel | `e2e/bulletin.cy.ts` | ⚪ |
| Cross-tenant matrix | `e2e/cross-tenant-matrix.cy.ts` | 🟢 (déjà existant) |

### 5.3 Critères d'éligibilité E2E
Un parcours mérite un E2E s'il :
- ✅ Est un parcours utilisateur critique (UJ documenté)
- ✅ Touche plusieurs composants (full stack)
- ✅ Régression aurait un impact métier majeur

Un parcours **NE mérite PAS** un E2E si :
- ❌ Peut être couvert par un test unitaire / intégration
- ❌ Est peu utilisé / impact faible
- ❌ Très instable (flaky)

### 5.4 Anti-flakiness
- Pas de `cy.wait()` arbitraire (utiliser `cy.get().should()`)
- Réinitialisation données entre tests (`beforeEach` seed)
- Pas de dépendance entre tests
- Capture vidéo + screenshots pour debug
- Retry automatique max 2× par test

### 5.5 Exécution
- **PR** : E2E rapide (~5 min, 5 scenarios clés)
- **Merge main** : E2E complet (~10 min, tous scenarios)
- **Nuit** : E2E + tests perf k6 + a11y Lighthouse

## 6. Tests cross-tenant (bloquants)

### 6.1 Matrice systématique
Pour chaque route school-scope, tester :
- ✅ Same tenant : autorisé
- ❌ Different tenant : refusé (403)
- ❌ Tampering body : refusé
- ❌ Tampering URL param : refusé
- ❌ Tampering query : refusé

### 6.2 Fichier dédié
`backend/test/cross-tenant-matrix.e2e-spec.ts`

```typescript
const routes = [
  { method: 'GET', path: '/api/v1/eleves' },
  { method: 'POST', path: '/api/v1/presences' },
  { method: 'GET', path: '/api/v1/bulletins' },
  // ...toutes les routes school-scope
];

const roles = ['ENSEIGNANT', 'DIRECTEUR', 'PARENT', /* ... */];

routes.forEach(route => {
  roles.forEach(role => {
    it(`${role} can not access ${route.path} of another ecole`, async () => {
      // ...
    });
  });
});
```

### 6.3 Statut bloquant CI
- Échec = PR refusée
- Critique pour la conformité ARTCI

## 7. Tests sécurité

### 7.1 SAST
- **Outil** : SonarCloud / SonarQube
- **Cible** : 0 vulnérabilité critique, < 5 majeure
- **Exécution** : à chaque PR

### 7.2 Dépendances
- **Outil** : npm audit + Snyk + Dependabot
- **Cible** : 0 CVE critique non patchée
- **Exécution** : quotidien

### 7.3 DAST (Dynamic)
- **Outil** : OWASP ZAP automatisé
- **Cible** : 0 vulnérabilité haute exploitable
- **Exécution** : nightly sur staging

### 7.4 Tests OWASP Top 10 dédiés
- Injection (SQL, NoSQL, command)
- Broken authentication
- Sensitive data exposure
- XML External Entities (XXE)
- Broken access control
- Security misconfiguration
- XSS
- Insecure deserialization
- Components with known vulnerabilities
- Insufficient logging & monitoring

## 8. Tests performance

### 8.1 Stack
- **k6** : tests de charge scriptables
- **Lighthouse CI** : performance front (mobile)

### 8.2 Cibles
| Scénario | Charge | Critères |
|----------|--------|----------|
| API smoke | 10 RPS × 5 min | p95 < 500ms, 0 erreur |
| API charge moyenne | 100 RPS × 10 min | p95 < 800ms, < 0,5% erreur |
| API pic rentrée | 1000 RPS × 10 min | p95 < 2s, < 2% erreur |
| Stress test | 5000 RPS × 5 min | break point identifié |
| PWA Lighthouse | Throttling 3G | TTI < 3s, perf ≥ 80 |

### 8.3 Exécution
- **Smoke** : à chaque PR
- **Charge moyenne** : nightly
- **Pic / stress** : mensuel
- **Lighthouse** : à chaque PR front

## 9. Tests accessibilité

### 9.1 Stack
- **axe-core** : intégré aux tests unitaires Angular
- **Lighthouse CI** : score global
- **Pa11y CI** : régression

### 9.2 Cibles
- 0 erreur axe-core sur pages critiques
- Lighthouse a11y ≥ 90 sur 5 pages clés
- Conformité WCAG 2.2 AA (cf. [ACCESSIBILITE_WCAG](../07-design-ux/ACCESSIBILITE_WCAG.md))

### 9.3 Pages critiques
- Login + MFA
- Home parent
- Présences enseignant
- Publication JV
- Bulletin parent

## 10. Pipeline CI/CD

```mermaid
flowchart LR
    PR[Pull Request] --> Lint
    Lint --> Unit[Tests unitaires]
    Unit --> Integration[Tests intégration]
    Integration --> E2EQuick[E2E rapide]
    E2EQuick --> CrossTenant[Cross-tenant matrix]
    CrossTenant --> SAST[Sonar/Snyk]
    SAST --> Lighthouse
    Lighthouse --> Coverage[Coverage report]
    Coverage --> Merge[Merge OK ✅]

    Merge --> MainBranch[Main branch]
    MainBranch --> E2EFull[E2E complet]
    E2EFull --> Deploy[Deploy staging]
    Deploy --> SmokeStg[Smoke staging]
    SmokeStg --> PerfNightly[Perf k6 nightly]
    PerfNightly --> DASTNightly[OWASP ZAP nightly]
```

## 11. Gestion des tests flaky

### 11.1 Détection
- Dashboard Cypress / Jest (rate de retry)
- Liste hebdo des top flaky tests

### 11.2 Politique
- > 5% flaky → ticket prioritaire (P2)
- > 10% flaky → désactivation temporaire + ticket P1
- Cible : < 2% flaky

### 11.3 Causes communes
- Asynchrone mal géré
- Dépendance entre tests
- Données non isolées
- Timeout trop court

## 12. Code coverage policy

### 12.1 Gating CI
- PR refusée si couverture branches < 75% sur code modifié
- Warning si couverture totale baisse de > 2%

### 12.2 Exclusions
- Code généré (DTOs, types OpenAPI)
- Fichiers de configuration
- Bibliothèque tierces (déjà testées upstream)

## 13. Outillage récapitulatif

| Catégorie | Outil principal |
|----------|----------------|
| Test runner JS/TS | Jest |
| Mock DB | mongodb-memory-server |
| Test HTTP back | Supertest |
| Test E2E | Cypress |
| Test perf | k6 |
| A11y unit | axe-core |
| A11y full page | Lighthouse CI |
| A11y régression | Pa11y CI |
| SAST | SonarCloud |
| Dépendances | Snyk + Dependabot |
| DAST | OWASP ZAP |
| Mock API front | MSW |
| Coverage | Istanbul (Jest) |
| Reporting | Codecov |

## 14. Rituel équipe

- **Quotidien** : revue tests CI rouges
- **Hebdo** : revue tests flaky
- **Sprint planning** : tâches "ajout tests régression bugs"
- **Trimestriel** : revue de la stratégie d'automatisation

## 15. Liens

- [STRATEGIE_TESTS](STRATEGIE_TESTS.md)
- [PLAN_TESTS](PLAN_TESTS.md)
- [CAS_DE_TESTS](CAS_DE_TESTS.md)
- [METRIQUES_QUALITE](METRIQUES_QUALITE.md)
- [BUG_TRIAGE_PROCESS](BUG_TRIAGE_PROCESS.md)
- [ACCESSIBILITE_WCAG](../07-design-ux/ACCESSIBILITE_WCAG.md)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
