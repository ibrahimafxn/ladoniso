---
id: US-SIGE-07
titre: Documentation OpenAPI SIGE
epic: EPIC-SIGE
priorité: Haute
points: 3
statut: En recette
persona: PERSONA-08
created: 2026-06-05
updated: 2026-06-05
---

# [US-SIGE-07] Documentation OpenAPI SIGE

## 📝 Story

**En tant que** DISI,
**Je veux** disposer d'une documentation OpenAPI publiée pour l'API SIGE,
**Afin de** valider l'intégration technique avec les équipes ministérielles.

## ✅ Critères d'acceptation

### Scénario 1 : Spécification publiée
```gherkin
Given les endpoints SIGE sont disponibles
When je consulte la documentation API
Then je vois les endpoints auth, lecture, commandes et webhooks
And chaque payload possède un exemple valide
```

### Scénario 2 : Contrat versionné
```gherkin
Given une évolution API SIGE
When elle modifie un contrat public
Then la version OpenAPI est mise à jour
And la compatibilité est documentée
```

### Scénario 3 : Recette DISI
```gherkin
Given un environnement de pré-production
When DISI teste les exemples OpenAPI
Then les appels documentés fonctionnent sans correction manuelle
```

## 🔗 Dépendances

- US-SIGE-02
- US-SIGE-04
- US-SIGE-05
- US-SIGE-06
- ADR-008

## 🛠️ Notes techniques

- OpenAPI 3.1.
- Exemples JSON validés en CI.
- Documentation non exposée en production publique sans authentification.

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Compatibilité | OpenAPI 3.1 |
| Couverture | 100% endpoints SIGE publics |
| CI | Validation schéma bloquante |

## 🧪 Plan de tests

- [ ] CI : génération OpenAPI à jour.
- [ ] Contract test : exemples conformes aux DTO.
- [ ] Recette : validation DISI sur pré-prod.
