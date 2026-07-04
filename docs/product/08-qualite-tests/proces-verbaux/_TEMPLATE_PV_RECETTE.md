---
id: PV-RECETTE-TEMPLATE
titre: Template — PV de recette fonctionnelle Donisô
version: 1.0
date: 2026-05-29
référentiels: [NF Z 67-150, IEEE 829]
owner: QA Lead + PO
usage: instancier en `PV-YYYY-MM-DD-<module>.md` à chaque session de recette
---

# 📝 PV de recette — [MODULE] — [YYYY-MM-DD]

> Instancier ce template à chaque session de recette. Renommer le fichier en `PV-YYYY-MM-DD-<module>.md`.

## 1. Identification

| Champ | Valeur |
|-------|--------|
| **Référence** | PV-`YYYY-MM-DD`-`<module>`-`<NN>` |
| **Date** | `JJ/MM/YYYY` |
| **Heure** | `HH:MM` - `HH:MM` |
| **Lieu** | `Présentiel / Visio` |
| **Phase** | Recette interne PO / Recette technique / Recette pilote / Recette ARTCI / Recette ministère |
| **Module(s) testé(s)** | F1, F4, F5… |
| **Build / version** | R0.9-rc1 / commit hash |
| **Environnement** | Staging / Recette / Pré-prod |

## 2. Participants

| Rôle | Nom | Présent |
|------|-----|:-------:|
| PO | I. Coulibaly | ⚪ |
| QA Lead | … | ⚪ |
| Lead Dev | … | ⚪ |
| Représentant métier | … | ⚪ |
| Direction école (si pilote) | … | ⚪ |
| DPO (si recette ARTCI) | … | ⚪ |
| RSSI (si recette sécu) | … | ⚪ |
| Sponsor (selon enjeu) | … | ⚪ |

## 3. Périmètre testé

### 3.1 Modules
- [ ] Module X (F-XX)
- [ ] Module Y (F-YY)

### 3.2 Cas de tests exécutés
Référence : [CAS_DE_TESTS](../CAS_DE_TESTS.md).

| TC | Description | Préconditions | Résultat | Anomalie |
|----|-------------|---------------|:--------:|----------|
| TC-XX-01 | … | … | ✅ / ⚠️ / ❌ | BUG-NNN |
| TC-XX-02 | … | … | … | … |
| TC-XX-03 | … | … | … | … |

### 3.3 Cas de tests **hors périmètre** (motif)
- TC-XX-XX (reporté à prochaine session — données manquantes)
- TC-XX-YY (non applicable pour cet environnement)

## 4. Synthèse résultats

| Indicateur | Valeur |
|-----------|--------|
| Cas de tests exécutés | `N / total` |
| Cas P1 passés | `N / total` (`%`) |
| Cas P2 passés | `N / total` (`%`) |
| Cas P3 passés | `N / total` (`%`) |
| Anomalies relevées | `N` |
| Dont sévérité S1 bloquante | `N` |
| Dont sévérité S2 majeure | `N` |
| Dont sévérité S3 mineure | `N` |
| Dont sévérité S4 suggestion | `N` |

## 5. Anomalies relevées

### Anomalie #1
- **Référence** : BUG-`NNN`
- **TC concerné** : TC-XX-01
- **Sévérité** : S1 / S2 / S3 / S4
- **Description** :

  > [Description précise du problème observé]

- **Étapes de reproduction** :
  1. …
  2. …
  3. …

- **Résultat attendu** : …
- **Résultat observé** : …
- **Impact métier** : …
- **Contournement** : Oui / Non — `<description>`
- **Décision** : à corriger avant prod / à corriger sous N sprints / accepté en réserve / sans suite

### Anomalie #2
[…]

## 6. Décision globale recette

> ☐ ✅ **Recetté sans réserve** — module conforme attendu
> ☐ ⚠️ **Recetté avec réserves** — anomalies S3/S4 listées, à corriger sous X sprints
> ☐ ❌ **Refusé** — anomalies S1/S2 bloquantes, à corriger avant nouvelle recette

### Justification de la décision
> [Argumentation, contexte, conditions de levée des réserves]

### Conditions de levée des réserves (si applicable)
- [ ] BUG-`NNN1` corrigé et vérifié
- [ ] BUG-`NNN2` corrigé et vérifié
- [ ] Documentation utilisateur mise à jour
- [ ] PV de levée signé

## 7. Actions de sortie

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| A1 | Corriger BUG-XXX | Dev | YYYY-MM-DD | ⚪ |
| A2 | Mettre à jour FAQ | Support | YYYY-MM-DD | ⚪ |
| A3 | Re-test après corrections | QA | YYYY-MM-DD | ⚪ |

## 8. Métriques opérationnelles

| Indicateur | Valeur |
|-----------|--------|
| Durée session | `X heures` |
| Délai entre 2 tests | `~ X min` (cible < 5 min) |
| Couverture périmètre | `X%` |
| Climat session (ROTI) | `X / 5` |

## 9. Pièces jointes

- [ ] Screenshots / vidéos des anomalies
- [ ] Logs Grafana / Loki
- [ ] Données de test utilisées (échantillon anonymisé)
- [ ] Maquettes / wireframes de référence

## 10. Signatures

| Rôle | Nom | Avis | Date | Signature |
|------|-----|------|------|----------|
| PO | I. Coulibaly | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| QA Lead | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| Métier | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |
| Sponsor (si recette officielle) | … | ✅ / ⚠️ / ❌ | YYYY-MM-DD | … |

---

## Liens

- [PLAN_TESTS](../PLAN_TESTS.md)
- [RECETTE_FONCTIONNELLE](../RECETTE_FONCTIONNELLE.md)
- [CAS_DE_TESTS](../CAS_DE_TESTS.md)
- [BUG_TRIAGE_PROCESS](../BUG_TRIAGE_PROCESS.md)
- [METRIQUES_QUALITE](../METRIQUES_QUALITE.md)
