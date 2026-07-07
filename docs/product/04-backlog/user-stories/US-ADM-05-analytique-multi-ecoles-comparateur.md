---
id: US-ADM-05
titre: Analytique multi-écoles & comparateur
epic: EPIC-ADM
priorité: Moyenne
points: 8
statut: À démarrer
sprint: S8
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-05] Analytique multi-écoles & comparateur

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** comparer et classer les écoles sur des indicateurs clés,
**Afin de** repérer les établissements en difficulté ou exemplaires.

## 🎯 Contexte & valeur

`getSchoolKpis` fournit déjà des KPI par école (effectifs, performance, solvabilité). Il faut une vue **agrégée et comparative** : classements, moyennes plateforme, filtres par région/type, et export.

## ✅ Critères d'acceptation

### Scénario 1 : Comparateur
```gherkin
Given plusieurs écoles avec des KPI
When j'ouvre l'analytique multi-écoles
Then je vois un tableau triable (effectifs, taux de réussite, recouvrement, activité)
And je peux filtrer par région/type et exporter (CSV)
```

### Scénario 2 : Détection d'anomalies
```gherkin
Given des écoles hors normes (recouvrement bas, comptes inactifs)
When j'affiche l'analytique
Then ces écoles sont mises en évidence
```

## 🔗 Dépendances

- [ ] US-ADM-01 (dashboard), `AdminService.getSchoolKpis`
- [ ] Confidentialité cartographie (cf. `cartographie-confidentialite-dren`)

## 🛠️ Notes techniques

- Endpoints : `GET /api/v1/admin/analytique?region=&type=` (agrégation multi-écoles), `GET .../export`.
- Réutiliser les agrégations existantes ; ne pas exposer de données nominatives élève.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 2 s sur 200 écoles |
| Sécurité | RBAC `SUPER_ADMIN`, agrégats non nominatifs |
| Accessibilité | WCAG 2.2 AA (tableaux/tri) |
| Mobile | Tableau scrollable ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : agrégations + filtres
- [ ] E2E : export + cloisonnement

## 📌 Notes
