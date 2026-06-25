---
id: US-TB-02
titre: Vue DREN
epic: EPIC-TB
priorité: Haute
points: 8
statut: À démarrer
persona: PERSONA-06
created: 2026-05-27
---

# [US-TB-02] Vue DREN

## 📝 Story

**En tant que** DREN / IEPP,
**Je veux** voir les statistiques de mes écoles consolidées par circonscription,
**Afin d'**identifier les établissements en difficulté et orienter mes interventions.

## ✅ Critères d'acceptation

### Scénario 1 : Vue d'ensemble DREN
```gherkin
Given je suis authentifié avec un rôle DREN ou IEPP
When j'accède à `/pilotage-territorial`
Then je vois la liste de mes écoles avec : effectifs, taux présence, alertes
And je vois 5 KPIs régionaux agrégés (effectif total, taux présence régional, écoles à risque, …)
And je ne vois que les écoles de ma circonscription (filtrage automatique)
```

### Scénario 2 : Filtres et tri
```gherkin
Given je consulte la liste de mes écoles
When j'applique un filtre "taux d'absence > 15%"
Then la liste se restreint aux écoles concernées
And je peux trier par n'importe quelle colonne
```

### Scénario 3 : Drill-down école
```gherkin
Given je clique sur une école
When la fiche s'ouvre
Then je vois les KPIs détaillés de l'école (US-TB-03)
And je peux consulter (lecture seule) les classes et effectifs
```

### Scénario 4 : Export
```gherkin
Given je consulte ma vue DREN
When je clique sur "Exporter"
Then je télécharge un CSV avec toutes les données affichées
And le format est compatible Excel + SIGE
```

## 🔗 Dépendances

- US-TB-01 (dashboard national, code partagé pour les composants KPI)
- Référentiel d'établissements par DREN à charger en base

## 🛠️ Notes techniques

- Endpoint : `GET /pilotage/territorial/dren/:drenId/ecoles`
- Page Angular existante : `/pilotage-territorial` (à étoffer)
- RBAC : DREN voit uniquement sa circonscription (filtre `drenId` automatique côté backend)

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Performance | Liste 1000 écoles paginée, p95 < 800ms |
| Sécurité | Cloisonnement strict par DREN |
| Mobile | Responsive (DREN consultent parfois sur tablette en déplacement) |

## 🧪 Plan de tests

- [ ] Unit : filtrage par DREN
- [ ] Intégration : endpoint avec différents rôles
- [ ] E2E : DREN A ne voit pas écoles DREN B
- [ ] Recette : revue avec 2 DREN pilotes
