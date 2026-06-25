---
id: QA-CAS-TESTS
titre: Catalogue des cas de tests fonctionnels
version: 1.0
date: 2026-05-28
owner: QA Lead
---

# 🎯 Cas de tests fonctionnels — Donisô

> Format ID : `TC-<MODULE>-<NN>` — Priorité : P1 (bloquant) / P2 (majeur) / P3 (mineur)

## 1. Multi-tenant (MT) — Priorité P1

| ID | Titre | Préconditions | Étapes | Résultat attendu | Prio |
|----|-------|---------------|--------|------------------|------|
| TC-MT-01 | Isolation lecture cross-écoles | User école A connecté, école B avec données | GET `/api/eleves?ecoleId=B` | 403 ou résultat vide | P1 |
| TC-MT-02 | Isolation écriture cross-écoles | User école A | POST `/api/eleves` body avec `ecoleId: B` | 403 | P1 |
| TC-MT-03 | Tampering body vs token | Token contient `ecoleId: A` | Body force `ecoleId: B` | TenantGuard rejette | P1 |
| TC-MT-04 | Tampering params URL | URL `/api/ecole/B/...` | User école A | 403 | P1 |
| TC-MT-05 | Migration : aucune fuite | Seed multi-école, migration v2 | Vérifier intégrité après | 0 doc cross-ecole | P1 |
| TC-MT-06–25 | Matrice routes × rôles × écoles | Voir `cross-tenant-matrix.e2e-spec.ts` | Auto | 100% pass | P1 |

## 2. Authentification & RBAC (AUTH) — Priorité P1

| ID | Titre | Préconditions | Étapes | Résultat attendu | Prio |
|----|-------|---------------|--------|------------------|------|
| TC-AUTH-01 | Login valide | Compte ENSEIGNANT actif | POST /auth/login | 200 + JWT | P1 |
| TC-AUTH-02 | Login mauvais MDP | Compte existant | POST /auth/login avec MDP faux | 401 | P1 |
| TC-AUTH-03 | Login compte désactivé | Compte `actif: false` | POST /auth/login | 403 | P1 |
| TC-AUTH-04 | Refresh token | Refresh token valide | POST /auth/refresh | 200 + nouveau JWT | P1 |
| TC-AUTH-05 | Refresh expiré | Refresh expiré | POST /auth/refresh | 401 | P1 |
| TC-AUTH-06 | MFA TOTP correct | MFA activé | Login + TOTP code | 200 + JWT | P1 |
| TC-AUTH-07 | MFA TOTP faux | MFA activé | Login + TOTP faux | 401 + rate-limit après 3 essais | P1 |
| TC-AUTH-08 | RBAC ENSEIGNANT vs admin route | Enseignant | GET /api/admin/ecoles | 403 | P1 |
| TC-AUTH-09–40 | Matrice 11 rôles × routes critiques | … | … | … | P1/P2 |

## 3. Présences (PR) — Priorité P1/P2

| ID | Titre | Préconditions | Étapes | Résultat attendu | Prio |
|----|-------|---------------|--------|------------------|------|
| TC-PR-01 | Scan QR élève → présent | QR valide aujourd'hui | Scanner QR | Présence enregistrée + parent notifié si opt-in | P1 |
| TC-PR-02 | Scan QR élève école différente | QR école A scanné par école B | Scan | Refus + log incident | P1 |
| TC-PR-03 | QR expiré (TTL 24h) | QR généré J-2 | Scan | Refus + message clair | P2 |
| TC-PR-04 | Appel manuel par enseignant | Classe ouverte | Cocher P/A/R | Données sauvegardées | P1 |
| TC-PR-05 | Alerte parent retard ≥ 8h30 | Élève non scanné à 8h30 | Job batch | SMS + push envoyés | P1 |
| TC-PR-06 | Opt-out parent | Parent désinscrit | Job batch | Aucune notification envoyée | P1 |
| TC-PR-07 | Mode hors-ligne enseignant | Pas de réseau | Saisir appel | Mise en file + sync au retour | P2 |
| TC-PR-08–18 | … | … | … | … | P2/P3 |

## 4. Carnet de compétences (CN) — Priorité P2

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-CN-01 | Enseignant saisit compétence atteinte | Évaluer "Lire à voix haute" → Atteint | Sauvegarde + visible parent (selon opt-in pub) | P2 |
| TC-CN-02 | Parent voit carnet enfant | Login parent → Carnet | Vue lecture seule, dernière éval visible | P2 |
| TC-CN-03 | Export PDF carnet | Parent → bouton Export | PDF généré, format DECO/MENA | P2 |
| TC-CN-04 | Suppression compétence par enseignant | Soft delete | Historique conservé pour direction | P2 |
| TC-CN-05–15 | … | … | … | P2/P3 |

## 5. Journal de vie (JV) — Priorité P2

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-JV-01 | Enseignant publie activité | Texte + photo (avec consentement image) | Publication en attente validation | P2 |
| TC-JV-02 | Direction valide publication | Workflow direction | Publié → push parents classe | P2 |
| TC-JV-03 | Photo sans consentement image | Photo enfant sans consentement parent | Refus à la publication | P1 |
| TC-JV-04–10 | … | … | … | P2/P3 |

## 6. Tableau de bord national (TB) — Priorité P2

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-TB-01 | Vue ministre — KPI globaux | Login MINISTRE | KPI temps réel (taux scolarisation, présences, etc.) | P2 |
| TC-TB-02 | Vue DREN restreinte à région | Login DREN Aboisso | Seuls établissements région visibles | P1 |
| TC-TB-03 | Vue école directeur | Login DIRECTEUR | Seul son établissement visible | P1 |
| TC-TB-04 | Drill-down DREN → école | Cliquer école | Détail école accessible | P2 |
| TC-TB-05 | Export Excel KPI | Bouton export | Fichier xlsx généré | P3 |
| TC-TB-06–20 | … | … | … | P2/P3 |

## 7. API SIGE (SIGE) — Priorité P1

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-SIGE-01 | Export normalisé CSV/Excel | Lancer export effectifs | Fichier conforme schéma DPS | P1 |
| TC-SIGE-02 | API SIGE GET /eleves authentifiée | Token machine SIGE | 200 + payload conforme OpenAPI | P1 |
| TC-SIGE-03 | API SIGE rate-limited | Excès de requêtes | 429 + Retry-After | P2 |
| TC-SIGE-04 | API SIGE schéma versionné | Header `Api-Version: v1` | Réponse v1 stable | P1 |
| TC-SIGE-05–22 | … | … | … | P1/P2 |

## 8. Mobile / PWA (MOB) — Priorité P2

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-MOB-01 | Install PWA depuis Chrome Android | Bouton "Ajouter à l'écran" | App installée, icône Donisô | P2 |
| TC-MOB-02 | Mode hors-ligne consultation | Activer mode avion | Carnet/présences lus depuis cache | P2 |
| TC-MOB-03 | Sync au retour réseau | Saisies offline → réseau | Synchro automatique en arrière-plan | P2 |
| TC-MOB-04 | Push notification reçu | Token FCM enregistré | Notif arrive < 5s | P2 |
| TC-MOB-05–15 | … | … | … | P2/P3 |

## 9. IA / Alertes (IA) — Priorité P3

| ID | Titre | Étapes | Résultat attendu | Prio |
|----|-------|--------|------------------|------|
| TC-IA-01 | Détection absences anormales | Élève absent 3j consécutifs | Alerte directeur + IEPP | P3 |
| TC-IA-02 | Faux positif maîtrisé | Vacances scolaires | Pas d'alerte (calendrier reconnu) | P3 |
| TC-IA-03–10 | … | … | … | P3 |

## 10. Non-fonctionnels (NFR)

| ID | Titre | Critère | Mesure |
|----|-------|---------|--------|
| TC-NFR-PERF-01 | Latence p95 API < 500ms | k6 100 RPS pendant 10min | p95 mesuré |
| TC-NFR-PERF-02 | Time-to-interactive mobile 3G < 3s | Lighthouse | TTI |
| TC-NFR-DISPO-01 | Backup auto quotidien | Cron H+2 nightly | Fichier S3/MinIO daté |
| TC-NFR-DISPO-02 | Restore < 4h | Exercice trimestriel | RTO mesuré |
| TC-NFR-A11Y-01 | Lighthouse a11y ≥ 90 | 5 pages clés | Score |

## Couleur statut

- 🟢 Done
- 🟡 En cours
- ⚪ À faire
- 🔴 Bloqué

## Liens

- [STRATEGIE_TESTS](STRATEGIE_TESTS.md)
- [PLAN_TESTS](PLAN_TESTS.md)
- [Backlog INDEX](../04-backlog/INDEX.md)
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
