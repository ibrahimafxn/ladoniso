---
id: US-SIGE-04
titre: Endpoints lecture SIGE
epic: EPIC-SIGE
priorité: Critique
points: 5
statut: En recette
persona: PERSONA-08
created: 2026-06-05
updated: 2026-06-05
---

# [US-SIGE-04] Endpoints lecture SIGE

## 📝 Story

**En tant que** DISI,
**Je veux** interroger les établissements, effectifs et indicateurs Doniso via des endpoints read-only,
**Afin de** consommer les données consolidées sans export manuel.

## 🎯 Contexte & valeur

Après l'authentification machine SIGE, Doniso doit exposer des lectures paginées, filtrables et conformes au contrat OpenAPI pour les systèmes ministériels.

## ✅ Critères d'acceptation

### Scénario 1 : Lecture établissements
```gherkin
Given un token SIGE valide avec scope `sige.read`
When DISI appelle `GET /api/v1/sige/etablissements`
Then Doniso renvoie les établissements paginés
And chaque établissement contient son code national lorsqu'il existe
```

### Scénario 2 : Lecture effectifs
```gherkin
Given un token SIGE valide
When DISI appelle `GET /api/v1/sige/effectifs?annee=2026-2027`
Then Doniso renvoie un payload JSON paginé conforme au schéma OpenAPI
And la pagination utilise `next_cursor`
```

### Scénario 3 : Filtrage territorial
```gherkin
Given un token SIGE valide
When DISI filtre par DREN ou commune
Then les résultats respectent le filtre demandé
And les totaux agrégés restent cohérents avec la page retournée
```

## 🔗 Dépendances

- US-SIGE-02
- US-SIGE-01 pour les schémas d'export existants.
- Référentiel établissements stable.

## 🛠️ Notes techniques

- Endpoints read-only uniquement.
- Pagination par curseur.
- Validation JSON Schema côté tests.
- Audit de chaque consultation par client machine.
- Réconciliation 2026-06-25 : endpoints de consultation/apercu/schema présents ; recette à finir sur contrat OpenAPI, pagination et scope machine `sige.read`.

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Latence | p95 < 300ms |
| Pagination | Curseur obligatoire au-delà de 100 éléments |
| Sécurité | Scope `sige.read` requis |

## 🧪 Plan de tests

- [ ] Unit : mapping établissement/effectifs vers DTO SIGE.
- [ ] Intégration : pagination curseur.
- [ ] E2E : lecture refusée sans scope `sige.read`.
