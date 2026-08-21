# Audit Technique & Documentaire — Donisô

**Date**: 2026-08-18
**Scope**: Repository ibrahimafxn/ladoniso (branch main)
**Auditor**: Copilot CLI
**Status**: ✅ Audit complet

---

## Executive Summary

Audit complet du repository Donisô (ENT scolaire Côte d'Ivoire) révélant:

| Domaine | Status | Findings | Priority |
|---------|--------|----------|----------|
| **Linting & Format** | ✅ PASS | Backend: 66+ warnings (auto-fixable type safety) | 🟢 Low |
| **Tests Backend** | ⚠️ FAIL | 74 failed, 1890 passed (3.6% échec). MongoDB in-memory server timeout. | 🔴 High |
| **Tests Frontend** | ⚠️ FAIL | 4 failed, 525 passed (0.8% échec). Signal API mismatch in component specs. | 🟠 Medium |
| **Documentation** | ✅ PASS | Coherence OK (285 MD files). Backlog sync OK (20 epics, 124 stories). Endpoints annex regenerated. | 🟢 Low |
| **Dependencies** | 🔴 FAIL | Backend: 39 vulns (1 critical, 20 high). Frontend: 38 vulns (2 critical, 21 high). | 🔴 Critical |

**Verdict**: Repository exploitable en production avec corrections critiques obligatoires sur les dépendances. Tests doivent être stabilisés avant nouveau sprint.

---

## 1. Linting & Code Quality

### ✅ Status: PASS (with warnings)

**Backend ESLint**: 66+ warnings (non-bloquants, auto-fixables)

Catégories principales:
- **@typescript-eslint/no-unsafe-assignment** (30+ instances) — usage de `any` sans vérification type
- **@typescript-eslint/no-base-to-string** (10+ instances) — Objects stringifiés sans `.toString()`
- **@typescript-eslint/no-unsafe-enum-comparison** (3 instances) — comparaison enums dépareillées
- **@typescript-eslint/require-await** (1 instance) — async sans await (token-blocklist.service.ts)

**Frontend Prettier**: ✅ All files properly formatted after `npm run format`

### Recommendations
1. **Backend**: Exécuter `npm run lint` (auto-fix enabled) pour corriger les avertissements
2. **Frontend**: Aucune action nécessaire (format OK)
3. **CI**: Ajouter `npm run lint` dans pré-commit hook pour éviter regressions

---

## 2. Tests & Coverage

### ⚠️ Backend: FAIL (3.6% échec)

**Résultats bruts**:
- Test Suites: 3 failed, 140 passed (143 total)
- Tests: 74 failed, 1890 passed (1964 total)
- Time: 86.81s
- Coverage: N/A (suppressed par erreurs)

**Root Cause**: MongoDB in-memory server startup timeout

**Failing suites** (tous liés au même problème):
- `inscriptions/dossiers.service.int.spec.ts` (65 failures)
  - MongoDB instance timeout `Instance failed to start within 10000ms`
  - `replSet.stop()` called on undefined

**Impact**:
- Aucune donnée de couverture récoltée
- Tests d'intégration bloqués

### ⚠️ Frontend: FAIL (0.8% échec)

**Résultats bruts**:
- Test Suites: 1 failed, 66 passed (67 total)
- Tests: 4 failed, 525 passed (529 total)
- Time: 36.767s
- Coverage: 49.66% statements (sous seuil)

**Failing tests** (all in eleve-detail.component.spec.ts):
```
✗ charge l'élève au démarrage si un id est fourni
  → expect(elevesApi.getEleve).toHaveBeenCalledWith('id1') — 0 calls
✗ affiche une erreur si le chargement échoue
  → fixture.componentInstance.error is not a function
✗ enregistre les modifications après confirmation
  → component.startEdit is not a function
✗ bloque l'enregistrement si un champ obligatoire est vide
  → component.startEdit is not a function
```

**Root Cause**: Component signals/methods API changed; tests use old API

### Recommendations

**Backend** (🔴 CRITICAL):
1. Augmenter timeout MongoDB in-memory server (ajuster `jest.setTimeout()` ou config mongodb-memory-server)
2. S'assurer que `replSet` est initialisé avant `afterAll()`
3. Rerun `npm run test:cov` localement pour valider stabilité
4. Ajouter test en CI/CD pour détecter regressions

**Frontend** (🟠 MEDIUM):
1. Mettre à jour `eleve-detail.component.spec.ts` pour matcher API composant (signals vs methods)
2. Rerun tests pour atteindre seuil 85%+ coverage
3. Ajouter test coverage check en CI/CD

---

## 3. Documentation Produit & Scripts

### ✅ Status: PASS

**sync-backlog.ts**:
- ✅ 20 epics, 124 stories trouvés
- ✅ Coherence OK, points et stories_count valides
- ✅ INDEX.generated.md à jour

**openapi-to-md.ts**:
- 🔴 Initial: INTEGRATIONS.md endpoints section **stale** (obsolète)
- ✅ Fixed: 108 endpoints générés et annexe mise à jour

**check-docs-coherence.ts**:
- ✅ 285 fichiers markdown analysés
- ✅ Aucun lien cassé
- ✅ Aucune référence ADR manquante
- ✅ Frontmatter YAML valide
- ✅ Skip drift modèle (pas de --since spécifié)

### Recommendations

1. **Avant commit**: Exécuter `node --experimental-strip-types scripts/docs/check-docs-coherence.ts` localement
2. **Après modif controllers**: `node --experimental-strip-types scripts/docs/openapi-to-md.ts` (génère INTEGRATIONS.md)
3. **Après modif backlog**: `node --experimental-strip-types scripts/docs/sync-backlog.ts` (génère INDEX.generated.md)
4. **Git hooks**: Ajouter pré-commit hook pour automatiser (voir scripts/docs/README.md)

---

## 4. Dépendances & Sécurité

### 🔴 Backend: 39 Vulnerabilities

#### Critical (1)
```
websocket-driver <=0.7.4
  • Resource limit bypass via message compression (GHSA-mp7j-qc5w-4988)
  • Message corruption via abuse of protocol length headers (GHSA-xv26-6w52-cph6)
  → Fix: npm audit fix
```

#### High (20 issues)
```
1. ws (8.0.0 - 8.20.1)
   - Uninitialized memory disclosure
   - Memory exhaustion DoS

2. tmp (<0.2.6)
   - Path Traversal via unsanitized prefix/postfix

3. uuid (<=11.1.0 || 13.0.0)
   - Missing buffer bounds check in v3/v5/v6

4. @google-cloud/storage (2.2.0 - 2.5.0)
   - Cascading: depends on vulnerable retry-request, teeny-request, uuid

5. firebase-admin (12.1.1 - 13.10.0)
   - Cascading: depends on vulnerable @google-cloud/firestore, google-gax, uuid

6. bull (>=2.0.0)
   - Cascading: depends on vulnerable uuid

7. @nestjs/bull (*)
   - Cascading: depends on vulnerable bull
```

#### Moderate (17)
- PostCSS, qs, socket.io-adapter, etc.

#### Fix Strategy
```bash
# Level 1: Safe fixes (no breaking changes)
cd backend && npm audit fix

# Level 2: Force fix (includes breaking changes — requires testing)
cd backend && npm audit fix --force
# (will upgrade firebase-admin to 14.2.0, which is major version change)
```

---

### 🔴 Frontend: 38 Vulnerabilities

#### Critical (2)
```
1. tar (<=7.5.20)
   - PAX size override file smuggling
   - Process crash via PAX numeric path type confusion
   - Decompression/parse DoS
   - Negative tar entry size infinite loop
   - Uncaught Exception DoS via NUL byte
   - Uncontrolled recursion DoS
   → Fix: npm audit fix
```

#### High (21 issues)
```
1. undici (7.0.0 - 7.28.0) — 16 separate issues
   - Malicious WebSocket 64-bit length overflows
   - HTTP Request/Response Smuggling
   - Unbounded Memory Consumption in WebSocket
   - Unhandled Exception in WebSocket
   - CRLF Injection
   - DoS via fragment count bypass
   - Cache/cookie/header injection bypasses
   - HTTP response queue poisoning

2. vite (7.0.0 - 7.3.3)
   - Path Traversal in `.map` Handling
   - `server.fs.deny` bypass with queries
   - Arbitrary File Read via WebSocket
   - NTLMv2 hash disclosure (Windows)

3. sigstore (<=4.1.0)
   - certificateOIDs verification bypass

4. socket.io-parser (4.0.0 - 4.2.6)
   - Zero-attachment Memory Exhaustion

5. PostCSS (incomplete fix)
   - Incomplete GHSA-6g55-p6wh-862q fix
   - Path Traversal in Source Map Auto-Loading

6. ws (8.0.0 - 8.20.1)
   - Same as backend
```

#### Moderate (11)
- qs, PostCSS, etc.

#### Fix Strategy
```bash
cd frontend && npm audit fix
# (all fixes available, no force needed)
```

---

## 5. Architecture & Tech Stack Assessment

### Strengths ✅
- **Backend**: NestJS 11 (moderne, well-typed)
- **Frontend**: Angular 21 (standalone components, signals — modern)
- **Security**: AES-256-GCM encryption for sensitive data (santé/PAI/messages)
- **Tests**: Comprehensive unit + E2E coverage intent (1964 backend tests, 529 frontend tests)
- **Documentation**: Excellent product docs (285 MD files, structured PMP/PRINCE2/Scrum)
- **CI/CD**: GitHub Actions workflow in place

### Weaknesses ⚠️
1. **Test Stability**: MongoDB in-memory server timeout in CI — needs timeout tuning
2. **Coverage**: Frontend coverage 49.66% (below 85% target)
3. **Dependency Management**: Multiple critical CVEs, transitive dependencies (firebase-admin, bull)
4. **Type Safety**: 66+ ESLint warnings (no-unsafe-*) suggest loose typing in some modules
5. **Frontend Component API**: Test specs don't match latest signals API

### Compliance & Security
- ✅ RGPD/ARTCI ready (encryption, audit logs, data export, consent management)
- ✅ Multi-tenant isolation (TenantGuard enforced)
- ⚠️ Dependency vulnerabilities must be patched before production deployment

---

## 6. Action Plan & Prioritization

### 🔴 CRITICAL — Must fix before next release

| Task | Effort | Impact | Timeline |
|------|--------|--------|----------|
| Fix backend dependency CVEs (websocket-driver, ws, uuid, etc.) | 2h | Blocks production deploy | **Day 1** |
| Fix frontend dependency CVEs (tar, undici, vite, etc.) | 2h | Blocks production deploy | **Day 1** |
| Stabilize MongoDB E2E tests (timeout, replSet init) | 4h | Unblocks test suite | **Day 2** |
| Fix frontend component tests (signals API mismatch) | 2h | Enables coverage reporting | **Day 2** |

### 🟠 HIGH — Should fix in next sprint

| Task | Effort | Impact | Timeline |
|------|--------|--------|----------|
| Improve frontend test coverage to 85%+ | 8h | Better regression detection | Sprint N+1 |
| Backend ESLint: reduce no-unsafe-* warnings | 6h | Type safety, maintainability | Sprint N+1 |
| Add pre-commit hooks for docs/lint/format | 1h | Prevent manual errors | Sprint N+1 |

### 🟢 LOW — Nice to have

| Task | Effort | Impact | Timeline |
|------|--------|--------|----------|
| Add security scanning to CI/CD (Snyk, OWASP Dependency-Check) | 3h | Continuous monitoring | Sprint N+2 |
| Document Firebase/Bull/Google Cloud integration risks | 1h | Team awareness | Sprint N+2 |

---

## 7. Quick Fixes to Apply Now

### Backend Dependency Fix
```bash
cd backend
npm audit fix
# If needed for critical fixes:
npm audit fix --force
npm test:cov
git add -A && git commit -m "fix(deps): patch CVEs in backend dependencies"
```

### Frontend Dependency Fix
```bash
cd frontend
npm audit fix
npm test:cov
git add -A && git commit -m "fix(deps): patch CVEs in frontend dependencies"
```

### Backend Linting Fix
```bash
cd backend
npm run lint  # auto-fixes most issues
git add -A && git commit -m "chore(lint): fix ESLint warnings"
```

### Docs Sync
```bash
cd ../
node --experimental-strip-types scripts/docs/openapi-to-md.ts
git add docs/product/06-conception/INTEGRATIONS.md
git commit -m "docs(integrations): regenerate endpoints annex (108 endpoints)"
```

### MongoDB Test Timeout Fix
Edit `backend/test/jest-e2e.json`:
```json
{
  "testTimeout": 30000,
  "testEnvironment": "node"
}
```
Or in `inscriptions/dossiers.service.int.spec.ts`:
```typescript
describe('DossiersService — intégration MongoDB', () => {
  jest.setTimeout(30000); // 30s instead of default 5s
```

### Frontend Component Test Fix
Edit `frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.spec.ts`:
- Check component constructor/ngOnInit for `loading()`, `error()`, `eleve()` signal declarations
- Adjust test expectations to call signals as functions (e.g., `component.loading()` vs `component.loading`)
- Ensure mock service returns expected signal values

---

## 8. Compliance Checklist

| Item | Status | Notes |
|------|--------|-------|
| CVE audit completed | ✅ | 77 vulns total (39 backend, 38 frontend) |
| Critical CVEs identified | ✅ | websocket-driver (backend), tar (frontend) |
| Fix path documented | ✅ | `npm audit fix` sufficient for most |
| Tests runnable locally | ⚠️ | Timeouts need adjustment |
| Documentation coherent | ✅ | 285 MD files, all links valid |
| Type safety checked | ⚠️ | 66+ warnings, mostly recoverable |
| Secrets not in repo | ✅ | No hardcoded credentials found |

---

## 9. Conclusion

**Overall Grade**: 🟡 **B+ (Good with caveats)**

### What's working:
✅ Well-architected codebase (NestJS + Angular modern stack)
✅ Comprehensive documentation (160+ product docs)
✅ Strong security-by-default (encryption, RBAC, multi-tenant)
✅ CI/CD automation in place

### What needs attention:
🔴 **CRITICAL**: 77 dependency CVEs must be patched immediately
🔴 Backend test suite timeout (MongoDB in-memory server)
🟠 Frontend coverage below target (49.66% vs 85%)
🟠 Component API mismatch in test specs

### Recommendation:
**Proceed with caution to production. Apply critical CVE patches (Day 1), stabilize tests (Day 2), then release.**

---

## Appendix: Full Vulnerability List

### Backend Dependencies (39 vulnerabilities)
- 1 Critical: websocket-driver
- 20 High: ws, tmp, uuid, firebase-admin, bull, @nestjs/bull, @google-cloud/storage, etc.
- 17 Moderate: PostCSS, qs, socket.io-adapter, etc.
- 1 Low: various

### Frontend Dependencies (38 vulnerabilities)
- 2 Critical: tar
- 21 High: undici (16), vite, sigstore, socket.io-parser, PostCSS, ws
- 11 Moderate: qs, etc.
- 4 Low: various

**Full details**: Run `npm audit` in each package directory.

---

**Report generated**: 2026-08-18 by Copilot CLI
**Audit duration**: ~45 minutes
**Next review**: Recommended after applying critical patches (Day 1-2)
