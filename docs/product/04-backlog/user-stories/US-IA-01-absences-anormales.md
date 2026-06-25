---
id: US-IA-01
titre: Détection d'absences anormales
epic: EPIC-IA
priorité: Haute
points: 13
statut: À démarrer
persona: PERSONA-03
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-IA-01] Détection d'absences anormales

## 📝 Story

**En tant que** direction (et par extension DREN),
**Je veux** détecter automatiquement les absences inhabituelles,
**Afin d'**intervenir avant que l'élève ne décroche.

## 🎯 Contexte & valeur

L'absentéisme est un signal précoce du décrochage. Une détection automatique de patterns suspects (absences répétées, jour précis, après un événement) permet d'agir tôt — pilier stratégique MENET-FP.

## ⚠️ Découpe proposée (5+5+3)

| Feature | Points |
|---------|--------|
| F1 — Détection statistique de base (seuils) | 5 |
| F2 — Patterns avancés (jour précis, post-événement) | 5 |
| F3 — Dashboard d'alertes + workflow direction | 3 |

## ✅ Critères d'acceptation

### Scénario 1 : Alerte sur absences répétées
```gherkin
Given un élève a 5 absences non justifiées sur 10 jours
When l'algorithme s'exécute (cron quotidien 23:00)
Then une alerte est levée dans le dashboard direction
And le motif est explicité ("5/10 jours absent")
```

### Scénario 2 : Pattern jour précis
```gherkin
Given un élève est absent les lundis matins 4 semaines consécutives
When l'algorithme analyse l'historique
Then une alerte "Pattern hebdomadaire détecté" est levée
```

### Scénario 3 : Pas de faux positif scolaire
```gherkin
Given une période de vacances scolaires
When l'algorithme s'exécute
Then aucune alerte n'est générée pendant les vacances
```

### Scénario 4 : Workflow direction
```gherkin
Given une alerte est levée
When le directeur l'ouvre
Then il peut : marquer "Vu" / "Traité" / "Faux positif" + saisir une action menée
And l'alerte est archivée avec traçabilité
```

### Scénario 5 : Conformité ARTCI
```gherkin
Given le traitement est un profilage automatisé
When l'algorithme est mis en service
Then une AIPD est rédigée et déposée à l'ARTCI
And les parents sont informés du traitement
```

## 🔗 Dépendances

- ≥ 6 mois d'historique de présences disponible
- Validation AIPD (R-014)
- Data Scientist à intégrer

## 🛠️ Notes techniques

- Phase 1 : approche statistique simple (Z-score, médiane mobile)
- Phase 2 : modèle ML simple (isolation forest, autoencoder) — V2
- Stockage alertes : collection `alertes_absences` avec workflow status

## 📊 NFR

| Précision | ≥ 85%, faux positifs < 10% |
| Sécu | RBAC direction + DREN |
| AIPD | Obligatoire avant mise en prod |

## 🧪 Plan de tests

- [ ] Unit : détection seuils, exclusion vacances
- [ ] Intégration : génération alertes batch
- [ ] Recette : revue manuelle des alertes pilotes pendant 4 semaines
