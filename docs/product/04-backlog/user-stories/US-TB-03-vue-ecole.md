---
id: US-TB-03
titre: Vue École
epic: EPIC-TB
priorité: Moyenne
points: 5
statut: À démarrer
persona: PERSONA-03
created: 2026-05-27
---

# [US-TB-03] Vue École (Tableau de bord directeur)

## 📝 Story

**En tant que** directeur d'école,
**Je veux** un tableau de bord consolidé de mon établissement,
**Afin de** piloter au quotidien (effectifs, présences, finances, incidents).

## ✅ Critères d'acceptation

### Scénario 1 : KPIs école
```gherkin
Given je suis authentifié comme DIRECTEUR de l'école X
When j'accède à `/dashboard-directeur`
Then je vois 8 KPIs : effectif total, taux présence J, retards J, messages non lus, frais à recouvrer, alertes santé, photos publiées, prochains événements
And chaque KPI est cliquable vers la page détail
```

### Scénario 2 : Vue mensuelle
```gherkin
Given je consulte mon dashboard
When je sélectionne le mois courant
Then je vois la courbe de présence quotidienne du mois
And la liste des classes triées par taux de présence
```

### Scénario 3 : Cloisonnement
```gherkin
Given je suis directeur de l'école X
When je consulte tout endpoint dashboard
Then aucune donnée d'une autre école ne m'est visible (TenantGuard)
```

## 🔗 Dépendances

- US-TB-01, US-TB-02 (composants KPI partagés)
- Données déjà disponibles (modules existants)

## 🛠️ Notes techniques

- Endpoint : `GET /dashboard/ecole` (existant dans `dashboard.controller.ts` à étoffer)
- Page Angular : `/dashboard` (existant)

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Performance | p95 < 500ms |
| Mobile | Mobile-first prioritaire (direction consulte sur téléphone) |
| Sécurité | TenantGuard + filtre `ecoleId` |

## 🧪 Plan de tests

- [ ] Unit : assemblage des KPIs
- [ ] Intégration : endpoint dashboard
- [ ] E2E : directeur école A vs B (matrice cross-tenant existante)
