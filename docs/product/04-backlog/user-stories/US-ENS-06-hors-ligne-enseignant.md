---
id: US-ENS-06
titre: Hors-ligne enseignant
epic: EPIC-ENS
priorité: Critique
points: 8
statut: À démarrer
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-06] Hors-ligne enseignant

## 📝 Story

**En tant qu'**enseignant,
**Je veux** continuer les présences, notes et messages sans réseau,
**Afin de** travailler dans toutes les écoles, y compris avec une connexion instable.

## 🎯 Contexte & valeur

Le hors-ligne est critique pour l'adoption terrain. Les actions quotidiennes doivent être mises en file d'attente, stockées localement de façon chiffrée et synchronisées automatiquement.

## ✅ Critères d'acceptation

### Scénario 1 : Présences hors-ligne
```gherkin
Given le réseau est indisponible
When je saisis les présences
Then Doniso les conserve localement
And un indicateur "en attente de synchronisation" est visible
```

### Scénario 2 : Notes hors-ligne
```gherkin
Given je suis hors-ligne
When je saisis des notes
Then elles sont auto-sauvegardées dans le cache local chiffré
And elles se synchronisent dès retour réseau
```

### Scénario 3 : Messages en attente
```gherkin
Given j'envoie un message sans réseau
When le réseau revient
Then le message est envoyé automatiquement
And l'état passe de "en attente" à "envoyé"
```

### Scénario 4 : Conflit de synchronisation
```gherkin
Given une donnée a été modifiée sur deux appareils
When Doniso synchronise
Then le conflit est détecté
And une règle de résolution claire est appliquée ou demandée
```

## 🔗 Dépendances

- US-MOB-03
- US-ENS-02
- US-ENS-03
- US-ENS-05
- EPIC-SEC

## 🛠️ Notes techniques

- Cache local chiffré.
- File d'attente d'événements idempotents.
- Synchronisation automatique avec retry.
- Journaliser les conflits et rejets.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sync réussie | ≥ 98% |
| Sécurité | Cache local chiffré |
| Transparence | État réseau et sync toujours visibles |

## 🧪 Plan de tests

- [ ] Unit : file d'attente idempotente.
- [ ] Intégration : offline puis retour réseau.
- [ ] E2E : présence + note + message hors-ligne.
