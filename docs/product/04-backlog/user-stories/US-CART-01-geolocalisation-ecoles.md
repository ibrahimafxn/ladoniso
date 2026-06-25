---
id: US-CART-01
titre: Géolocalisation des écoles
epic: EPIC-CART
priorité: Haute
points: 8
statut: À démarrer
sprint: V2-S6
persona: PERSONA-06
created: 2026-05-28
updated: 2026-05-28
---

# [US-CART-01] Géolocalisation des écoles

## 📝 Story

**En tant que** DREN / IEPP,
**Je veux** consulter et corriger la position géographique des écoles de mon périmètre,
**Afin de** fiabiliser la cartographie territoriale et les analyses d'accès scolaire.

## 🎯 Contexte & valeur

La vue nationale ne peut pas être exploitable si les écoles ne sont pas localisées ou si les coordonnées sont douteuses. Cette story pose le référentiel géographique avec un indicateur de qualité de donnée et un workflow de correction contrôlé.

## ✅ Critères d'acceptation

### Scénario 1 : Affichage des écoles sur carte
```gherkin
Given je suis authentifié comme DREN
When j'ouvre la cartographie de ma région
Then je vois les écoles de ma DREN positionnées sur la carte
And je ne vois pas les écoles hors de mon périmètre
And chaque école affiche son nom, code, IEPP, type et effectif agrégé
```

### Scénario 2 : Qualité de géolocalisation
```gherkin
Given une école sans coordonnées validées
When je consulte sa fiche cartographique
Then un statut "coordonnées à vérifier" est affiché
And l'école apparaît aussi dans une liste de complétude à traiter
```

### Scénario 3 : Correction contrôlée
```gherkin
Given je suis DREN ou directeur autorisé
When je propose une correction de coordonnées
Then la modification est journalisée
And la qualité de donnée passe en "à valider" jusqu'à validation direction/DREN
```

## 🖼️ Maquettes / Wireframes

- [ ] Carte DREN mobile/tablette avec fallback liste.
- [ ] Fiche école cartographique.
- [ ] État de complétude géographique.

## 🔗 Dépendances

- [ ] Référentiel écoles avec DREN / IEPP.
- [ ] Matrice RBAC DREN / IEPP / direction.
- [ ] Validation métier des champs affichés sur carte.

## 🛠️ Notes techniques

- Endpoints pressentis : `GET /api/v2/cartographie/ecoles`, `PATCH /api/v2/cartographie/ecoles/:id/localisation`.
- Données : latitude, longitude, précision, source, statut validation, validéPar, validéLe.
- Frontend : composant carte avec clustering et fallback liste pour mobile.
- Audit : correction coordonnées, validation, rejet.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Carte DREN p95 < 5 s sur données pilote |
| Sécurité | Filtrage automatique par périmètre DREN/IEPP |
| Accessibilité | Liste alternative à la carte, navigation clavier |
| Mobile | Consultation possible dès 360px, édition simple sur tablette |

## 🧪 Plan de tests

- [ ] Unit : filtrage DREN/IEPP.
- [ ] Intégration : correction coordonnées journalisée.
- [ ] E2E : DREN A ne voit pas les écoles DREN B.
- [ ] Recette : vérification complétude géographique sur jeu pilote.

## 📌 Notes

Aucune donnée nominative élève ne doit apparaître dans la carte nationale ou DREN.
