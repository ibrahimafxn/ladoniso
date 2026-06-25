---
id: US-CART-03
titre: Alertes cartographiques DREN/Ministère
epic: EPIC-CART
priorité: Moyenne
points: 13
statut: À démarrer
sprint: V2-S6
persona: PERSONA-07
created: 2026-05-28
updated: 2026-05-28
---

# [US-CART-03] Alertes cartographiques DREN/Ministère

## 📝 Story

**En tant que** Ministère,
**Je veux** visualiser sur carte les alertes de surcharge, infrastructures dégradées et données incomplètes,
**Afin de** prioriser les actions nationales et régionales.

## 🎯 Contexte & valeur

Une carte sans alertes reste descriptive. Cette story transforme la cartographie en outil de pilotage : elle met en évidence les points à traiter, permet de suivre leur statut et évite les décisions basées sur des données non qualifiées.

## ✅ Critères d'acceptation

### Scénario 1 : Alertes surcharge classe
```gherkin
Given une classe dépasse le seuil de capacité défini
When la vue DREN ou Ministère est chargée
Then une alerte surcharge apparaît sur l'école concernée
And le détail indique classe, effectif, capacité et période de calcul
```

### Scénario 2 : Alertes infrastructures
```gherkin
Given une infrastructure est déclarée en état critique
When je filtre la carte sur "infrastructures"
Then l'école apparaît avec une priorité élevée
And je peux ouvrir la fiche justificative sans voir de données élèves nominatives
```

### Scénario 3 : Suivi du traitement
```gherkin
Given une alerte est ouverte
When un utilisateur autorisé la marque en cours ou traitée
Then le statut, l'auteur et la date sont journalisés
And l'historique reste consultable par DREN et Ministère
```

## 🖼️ Maquettes / Wireframes

- [ ] Carte avec filtres alertes et clustering.
- [ ] Panneau latéral liste des alertes.
- [ ] Fiche alerte avec historique de traitement.

## 🔗 Dépendances

- [ ] US-CART-01 Géolocalisation écoles.
- [ ] US-CART-02 Inventaire infrastructures.
- [ ] US-TB-01 / US-TB-02 indicateurs agrégés.
- [ ] Validation métier des seuils de surcharge.

## 🛠️ Notes techniques

- Endpoints pressentis : `GET /api/v2/cartographie/alertes`, `PATCH /api/v2/cartographie/alertes/:id/statut`.
- Calculs : surcharge, état critique, données manquantes, absence de coordonnées.
- Prévoir cache d'agrégation et invalidation sur changement infrastructure/effectifs.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Carte nationale avec clustering p95 < 6 s sur jeu pilote |
| Sécurité | Agrégation sans données nominatives élève |
| Accessibilité | Liste alternative triable par priorité |
| Mobile | Vue liste prioritaire sur smartphone, carte secondaire |

## 🧪 Plan de tests

- [ ] Unit : règles de calcul surcharge et criticité.
- [ ] Intégration : changement infrastructure déclenche alerte.
- [ ] E2E : DREN ne traite que son périmètre.
- [ ] Recette : revue avec seuils validés par métier.

## 📌 Notes

La story peut être découpée si l'estimation reste trop large après cadrage seuils et design carte.
