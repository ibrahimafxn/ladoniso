---
id: US-IA-02
titre: Analyse prédictive
epic: EPIC-IA
priorité: Moyenne
points: 13
statut: À démarrer
persona: PERSONA-07
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-IA-02] Analyse prédictive

## 📝 Story

**En tant que** Ministère,
**Je veux** anticiper les risques scolaires (décrochage, surcharge, défaillance infra),
**Afin de** prendre des décisions préventives au niveau national.

## ⚠️ Découpe proposée (5+5+3)

| Feature | Points |
|---------|--------|
| F1 — Modèle prédictif décrochage individuel | 5 |
| F2 — Prédiction surcharge classes (capacité vs effectif) | 5 |
| F3 — Dashboard prédictions + scénarios | 3 |

## ✅ Critères d'acceptation

### Scénario 1 : Score de décrochage
```gherkin
Given un élève avec 12 mois d'historique
When le modèle s'exécute (cron hebdo)
Then un score de risque de décrochage (0-100) est calculé
And les facteurs explicatifs sont fournis (interprétabilité)
```

### Scénario 2 : Prédiction surcharge
```gherkin
Given les effectifs cumulés sur 3 années
When je consulte le dashboard prédictif Ministère
Then je vois les classes prédictivement surchargées à la prochaine rentrée
And la marge d'erreur (intervalle de confiance) est affichée
```

### Scénario 3 : Recommandations
```gherkin
Given une prédiction de surcharge dans la DREN X
When je consulte le détail
Then je vois 2-3 recommandations (création de classe, transfert d'enseignant, infrastructure)
```

### Scénario 4 : Éthique IA
```gherkin
Given un score de décrochage est affiché
When un utilisateur le consulte
Then un disclaimer est visible : "Prédiction probabiliste, ne se substitue pas au jugement humain"
And aucune décision automatisée n'est prise sans validation humaine
```

## 🔗 Dépendances

- US-IA-01 (base statistique)
- Données : minimum 2 années d'historique
- AIPD complète (R-014)
- Validation comité éthique IA

## 🛠️ Notes techniques

- Modèles : XGBoost ou LightGBM (interprétabilité SHAP)
- Pipeline ML : feature store, modèle versioné, monitoring drift
- Service séparé : `ml-service/` (Python ?) ou intégré dans NestJS via TensorFlow.js
- Re-entraînement : trimestriel ou sur drift > seuil

## 📊 NFR

| Précision | F1 ≥ 0.75 sur set de validation |
| Interprétabilité | SHAP values pour chaque prédiction |
| Éthique | Comité IA, biais audité par DREN |
| Conformité | AIPD profilage RGPD validée |

## 🧪 Plan de tests

- [ ] Unit : feature engineering
- [ ] Intégration : pipeline complet
- [ ] Backtesting sur historique
- [ ] Recette : revue COPIL avec experts pédagogiques
