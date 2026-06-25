---
id: US-GOV-04
titre: Vues métier par direction
epic: EPIC-GOV
priorité: Haute
points: 13
statut: En cours
sprint: V2-S5
persona: PERSONA-07
created: 2026-06-05
updated: 2026-06-05
---

# [US-GOV-04] Vues métier par direction

## 📝 Story

**En tant que** direction centrale ou régionale,
**Je veux** voir une page d'accueil et des indicateurs adaptés à ma mission,
**Afin de** remplir mes fonctions sans naviguer dans des données inutiles ou non autorisées.

## 🎯 Contexte & valeur

Le portail institutionnel doit être démontrable direction par direction. Chaque profil doit ouvrir sur une vue claire : ses indicateurs, alertes, exports et actions autorisées.

## ⚠️ Découpe proposée (5+5+3)

| Feature | Points |
|---------|--------|
| F1 — Portail institutionnel commun + menus par rôle | 5 |
| F2 — Widgets métier par direction centrale | 5 |
| F3 — Vue DREN régionale intégrée + exports | 3 |

## ✅ Critères d'acceptation

### Scénario 1 : Accueil par rôle
```gherkin
Given je suis connecté avec un profil institutionnel
When j'arrive sur Doniso
Then je vois un accueil adapté à mon code direction
And les widgets hors mission ne sont pas affichés
```

### Scénario 2 : Widgets centraux
```gherkin
Given je suis une direction centrale
When j'ouvre le portail institutionnel
Then les widgets correspondent à ma mission : RH, finances, statistiques, pédagogie, examens, établissements, orientation, santé scolaire, vie scolaire ou SI
And les données nominatives sont masquées par défaut
```

### Scénario 3 : Vue DREN
```gherkin
Given je suis DREN
When j'ouvre mon tableau régional
Then je vois écoles, effectifs, présences, alertes, infrastructures et indicateurs pédagogiques de ma région
And je peux filtrer par IEPP, commune ou type d'établissement si la donnée existe
```

### Scénario 4 : Export contrôlé
```gherkin
Given un export est disponible dans ma vue métier
When je l'exécute
Then le fichier respecte mon périmètre et mon rôle
And l'export est journalisé
```

## 🔗 Dépendances

- US-GOV-01
- US-GOV-02
- US-GOV-03
- EPIC-TB, EPIC-CART, EPIC-SIGE, EPIC-IA

## 🛠️ Notes techniques

- Frontend : route `institutionnel` ou `ministere/profil`.
- Backend : endpoint agrégé `GET /api/v1/institutionnel/home`.
- Mapper `role/profileCode -> widgets`.
- Prévoir fallback "données indisponibles" pour les domaines non encore connectés.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 5 s sur jeu démo |
| Sécurité | Données agrégées par défaut |
| UX | Responsive tablette/desktop, lisible mobile |
| Audit | Exports et vues sensibles tracés |

## 🧪 Plan de tests

- [ ] Unit : mapping widgets par profil.
- [ ] Intégration : endpoint home respecte rôle et périmètre.
- [ ] E2E : chaque compte démo voit son accueil métier.
- [ ] Recette : démonstration DRH, DREN, DESPS, DPFC, DECO, DMOSS et DTSI.
