---
id: US-CART-02
titre: Inventaire infrastructures
epic: EPIC-CART
priorité: Haute
points: 8
statut: À démarrer
sprint: V2-S6
persona: PERSONA-03
created: 2026-05-28
updated: 2026-05-28
---

# [US-CART-02] Inventaire infrastructures

## 📝 Story

**En tant que** directeur d'établissement,
**Je veux** déclarer l'état des bâtiments, salles et besoins urgents,
**Afin de** fournir à la DREN une base fiable pour prioriser les interventions.

## 🎯 Contexte & valeur

Les données d'infrastructure sont souvent dispersées, peu à jour ou difficiles à justifier. Cette story structure la collecte terrain avec photos justificatives, statuts d'urgence et agrégation territoriale.

## ✅ Critères d'acceptation

### Scénario 1 : Création d'une fiche infrastructure
```gherkin
Given je suis directeur d'une école
When je crée une fiche salle ou bâtiment
Then je peux renseigner type, capacité, état, usage, besoin urgent et commentaire
And la fiche est rattachée à mon école uniquement
```

### Scénario 2 : Photos justificatives
```gherkin
Given une infrastructure déclarée en mauvais état
When j'ajoute une photo justificative
Then le fichier est stocké dans le stockage sécurisé
And la consultation est limitée aux rôles autorisés
And l'action est auditée
```

### Scénario 3 : Agrégation DREN
```gherkin
Given plusieurs écoles ont déclaré des besoins urgents
When la DREN consulte le tableau infrastructures
Then elle voit une synthèse par IEPP, état et niveau d'urgence
And elle peut exporter les données agrégées
```

## 🖼️ Maquettes / Wireframes

- [ ] Formulaire court mobile-first de déclaration infrastructure.
- [ ] Liste groupée par bâtiment/salle.
- [ ] Vue DREN agrégée avec filtres urgence/état/type.

## 🔗 Dépendances

- [ ] Stockage fichiers sécurisé.
- [ ] RBAC direction / DREN / Ministère.
- [ ] Référentiel types d'infrastructures.

## 🛠️ Notes techniques

- Endpoints pressentis : `POST /api/v2/infrastructures`, `GET /api/v2/infrastructures/summary`, `POST /api/v2/infrastructures/:id/photos`.
- Schéma : type, état, capacité, niveauUrgence, photos, ecoleId, drenId, ieppId.
- Prévoir compression photo et suppression des métadonnées EXIF.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Liste école p95 < 2 s, synthèse DREN p95 < 5 s |
| Sécurité | Photos privées, audit accès et upload |
| Accessibilité | Formulaire navigable clavier, labels explicites |
| Mobile | Saisie utilisable au pouce, sections pliables |

## 🧪 Plan de tests

- [ ] Unit : validation champs obligatoires et enum état.
- [ ] Intégration : upload photo + audit.
- [ ] E2E : directeur école A ne modifie pas infrastructure école B.
- [ ] Recette : export DREN avec besoins urgents.

## 📌 Notes

Les photos justificatives doivent éviter les visages d'enfants ; afficher une consigne dans l'interface de capture.
