---
id: US-SIGE-03
titre: Synchronisation écoles
epic: EPIC-SIGE
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-07
created: 2026-05-27
---

# [US-SIGE-03] Synchronisation écoles

## 📝 Story

**En tant que** Ministère,
**Je veux** synchroniser le référentiel établissements entre Doniso et SIGE,
**Afin d'**éviter les doublons et assurer la cohérence du référentiel national.

## ✅ Critères d'acceptation

### Scénario 1 : Identification unique
```gherkin
Given un établissement avec un code SIGE national
When il est créé dans Doniso
Then le champ `code_national` est obligatoire
And il est unique (index unique MongoDB)
```

### Scénario 2 : Détection doublons
```gherkin
Given je tente de créer une école avec un nom + commune déjà présents
When la création est soumise
Then une alerte de doublon est levée avec proposition d'association à l'école existante
```

### Scénario 3 : Sync incrémentale planifiée
```gherkin
Given un cron quotidien à 04:00 UTC
When le job de sync s'exécute
Then les établissements modifiés dans SIGE depuis J-1 sont mis à jour dans Doniso
And un rapport de sync est généré (créés, modifiés, conflits, erreurs)
```

### Scénario 4 : Résolution de conflits
```gherkin
Given un conflit de données (nom modifié des deux côtés)
When la sync s'exécute
Then le conflit est journalisé et la version SIGE prime (référentiel autoritaire)
And l'administrateur Doniso est notifié pour validation
```

## 🔗 Dépendances

- US-SIGE-02 (authentification API SIGE)
- US-SIGE-05 (commandes établissements idempotentes)
- Cron Jobs (`@nestjs/schedule`) déjà en place

## 🛠️ Notes techniques

- Champ `Etablissement.codeNational` (String, indexé, unique)
- Module `sige-sync/` avec service `SyncEtablissementsService`
- Cron : `@Cron('0 4 * * *')` quotidien
- Log de sync persistant : collection `sige_sync_logs`

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Sync 10 000 écoles | < 5 min |
| Idempotence | 100% (rejouable sans effet de bord) |
| Audit | 100% des opérations journalisées |

## 🧪 Plan de tests

- [ ] Unit : détection doublons par fuzzy matching
- [ ] Intégration : cycle complet sync
- [ ] E2E : simulation sync avec 1 000 écoles
- [ ] Recette : sync test DISI ↔ Doniso
