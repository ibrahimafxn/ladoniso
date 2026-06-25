---
id: US-SIGE-05
titre: Commandes SIGE établissements
epic: EPIC-SIGE
priorité: Critique
points: 5
statut: En cours
persona: PERSONA-08
created: 2026-06-05
updated: 2026-06-05
---

# [US-SIGE-05] Commandes SIGE établissements

## 📝 Story

**En tant que** DISI,
**Je veux** créer ou mettre à jour un établissement Doniso via une commande API idempotente,
**Afin de** maintenir le référentiel établissements aligné avec le SIGE.

## 🎯 Contexte & valeur

Cette story couvre l'entrée API synchrone pilotée par DISI. Elle complète US-SIGE-03, qui porte la synchronisation planifiée et la résolution globale des conflits.

## ✅ Critères d'acceptation

### Scénario 1 : Création établissement
```gherkin
Given un token SIGE valide avec scope `sige.write`
When DISI appelle `POST /api/v1/sige/etablissements` avec un établissement inconnu
Then l'école est créée avec son code national SIGE
And l'opération est journalisée
```

### Scénario 2 : Mise à jour idempotente
```gherkin
Given un établissement existe déjà avec le même code national
When DISI renvoie le même payload
Then Doniso ne crée pas de doublon
And la réponse indique une opération idempotente
```

### Scénario 3 : Conflit de données
```gherkin
Given le payload SIGE contredit une donnée modifiée localement
When la commande est reçue
Then Doniso journalise un conflit
And la stratégie d'autorité SIGE est appliquée ou mise en attente selon configuration
```

## 🔗 Dépendances

- US-SIGE-02
- US-SIGE-03
- ADR-008

## 🛠️ Notes techniques

- Scope `sige.write` obligatoire.
- Idempotence sur `codeNational`.
- Log persistant dans `sige_sync_logs`.
- Payload strictement validé par DTO et JSON Schema.

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Idempotence | 100% |
| Audit | 100% des commandes |
| Sécurité | Scope `sige.write` requis |

## 🧪 Plan de tests

- [ ] Unit : idempotence sur code national.
- [ ] Intégration : création puis replay sans doublon.
- [ ] E2E : commande refusée sans scope `sige.write`.
