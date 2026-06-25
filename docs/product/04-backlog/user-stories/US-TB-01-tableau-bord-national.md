---
id: US-TB-01
titre: Tableau de bord national
epic: EPIC-TB
priorité: Haute
points: 13
statut: À démarrer
persona: PERSONA-07
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-TB-01] Tableau de bord national

## 📝 Story

**En tant que** Ministère (Ministre / DGPE / DPS),
**Je veux** visualiser les indicateurs nationaux consolidés en temps réel,
**Afin de** piloter le système éducatif et orienter les décisions stratégiques.

## 🎯 Contexte & valeur

Aujourd'hui, les indicateurs nationaux remontent avec un délai de 30-60 jours via des fichiers Excel et des saisies manuelles. Cette story permet une vision en temps réel sur les KPIs critiques : effectifs, taux de présence, infrastructures, alertes.

## ✅ Critères d'acceptation

### Scénario 1 : Affichage des KPIs nationaux
```gherkin
Given je suis authentifié avec un rôle MINISTRE / DGPE / DPS
When j'accède à `/pilotage-national`
Then je vois les 10 indicateurs clés (effectifs totaux, taux présence national, nombre écoles actives, …)
And chaque indicateur affiche la valeur du jour + variation J-7 + variation M-1
And la latence de chargement est < 5 s
```

### Scénario 2 : Drill-down par DREN
```gherkin
Given je consulte le dashboard national
When je clique sur la carte d'une DREN
Then je suis redirigé vers la vue DREN (US-TB-02)
```

### Scénario 3 : Alertes automatiques
```gherkin
Given le système détecte une écoles avec taux d'absence > 25% sur 7 jours
When j'ouvre le dashboard
Then une bannière d'alerte rouge affiche l'établissement concerné avec lien vers détail
```

### Scénario 4 : Sécurité d'accès
```gherkin
Given je suis authentifié avec un rôle non-ministériel
When je tente d'accéder à `/pilotage-national`
Then je reçois une 403 Forbidden
And l'accès est journalisé dans audit logs
```

## 🖼️ Maquettes / Wireframes

- [ ] À produire : Figma "Dashboard Ministère"
- [ ] Inspiration : `frontend/src/app/features/pilotage-territorial/`

## 🔗 Dépendances

- [ ] EPIC-SIGE (données consolidées)
- [ ] Référentiel d'indicateurs MENET-FP à valider
- [ ] Validation ARTCI (R-001) sur agrégations anonymisées

## 🛠️ Notes techniques

- Endpoint : `GET /pilotage/national/kpi`
- Agrégation MongoDB via `$facet` sur collections `eleves`, `presences`, `etablissements`
- Cache Redis 5 min sur les agrégats coûteux
- RBAC : guards `roleMinistere`
- WebSocket / SSE pour le rafraîchissement temps réel (à arbitrer)

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Chargement < 5s, refresh < 2s |
| Sécurité | RBAC strict ministère, audit log |
| Accessibilité | WCAG 2.2 AA, contraste lecture sur écran salle de réunion |
| Dispo | SLO 99.5% |

## 🧪 Plan de tests

- [ ] Unit : agrégations métier
- [ ] Intégration : endpoint `/pilotage/national/kpi`
- [ ] E2E : matrice cross-tenant (ministère vs école/DREN)
- [ ] Recette : démo COPIL avec données pilote

## 📌 Notes

À découper en features (chargement KPI, drill-down, alertes, exports).
