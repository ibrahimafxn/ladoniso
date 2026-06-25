---
id: US-SEC-01
titre: Consentement image dynamique
epic: EPIC-SEC
priorité: Critique
points: 8
statut: En recette
persona: PERSONA-01
created: 2026-05-27
---

# [US-SEC-01] Consentement image dynamique

## 📝 Story

**En tant que** parent,
**Je veux** gérer les autorisations d'usage de l'image de mon enfant,
**Afin de** protéger sa vie privée et exercer mon droit à l'image.

## ✅ Critères d'acceptation

### Scénario 1 : Niveaux de consentement
```gherkin
Given je suis parent
When j'ouvre `/consentements`
Then je peux choisir un niveau parmi : AUCUNE, CLASSE, ECOLE, EXTERNE
And le statut actuel par enfant est visible
And la date du dernier choix est affichée
```

### Scénario 2 : Effet immédiat
```gherkin
Given je passe de "ECOLE" à "AUCUNE"
When je valide
Then toutes les photos déjà publiées contenant mon enfant deviennent inaccessibles aux parents (sauf à moi)
And l'effet est immédiat (pas de cache > 5 min)
```

### Scénario 3 : Workflow de publication
```gherkin
Given un enseignant tente de publier une photo
When le système vérifie les consentements des élèves figurant sur la photo
Then les visages des élèves non-consentants sont floutés automatiquement (ou la photo est rejetée)
And aucune photo n'est publiée sans contrôle préalable
```

### Scénario 4 : Historique consentements
```gherkin
Given je consulte mon historique
When j'ouvre l'onglet "Historique"
Then je vois la chronologie de mes choix avec date, IP, action
And je peux télécharger un export RGPD (Art. 15)
```

### Scénario 5 : Multi-parents
```gherkin
Given un enfant a deux parents enregistrés
When les deux ont saisi des consentements différents
Then le niveau LE PLUS RESTRICTIF s'applique
```

## 🔗 Dépendances

- Module Consentements existant (S2-04) — à étoffer
- Module Galerie : intégration du filtre consentement
- US-JV-01 (workflow publication)

## 🛠️ Notes techniques

- Schema `Consentement` existant (S2-04) à étendre avec niveaux ENUM
- Service de vérification consentement : `ConsentementService.canPublish(eleveId, niveau)`
- Soft-delete des photos affectées (champ `visible: boolean` calculé)
- Hook backend : filtrage automatique sur listing galerie

## 📊 NFR

| Latence application changement | < 5 min |
| Sécu | Pas de bypass possible, audit log complet |
| RGPD | Conservation historique 5 ans |
| Mobile | UI tactile claire |

## 🧪 Plan de tests

- [ ] Unit : matrice consentement → visibilité
- [ ] Intégration : workflow publication avec consentement variable
- [ ] E2E : parent A ne change pas consentement enfant B
- [ ] Recette : test avec 5 familles pilotes
