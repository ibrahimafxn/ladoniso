---
id: US-ENS-05
titre: Communication WhatsApp-like
epic: EPIC-ENS
priorité: Haute
points: 5
statut: À démarrer
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-05] Communication WhatsApp-like

## 📝 Story

**En tant qu'**enseignant,
**Je veux** une messagerie familière par classe, parents et direction,
**Afin de** communiquer sans apprentissage complexe.

## 🎯 Contexte & valeur

La communication doit reprendre les codes connus des enseignants : conversations, bulles, pièces jointes, notifications et accusés d'état simples.

## ✅ Critères d'acceptation

### Scénario 1 : Conversations
```gherkin
Given je suis enseignant
When j'ouvre Messages
Then je vois mes conversations par classe, parents et direction
And les conversations non lues sont visibles immédiatement
```

### Scénario 2 : Fichiers
```gherkin
Given je rédige un message
When j'ajoute une image ou un PDF
Then le fichier est envoyé avec le message
And l'état d'envoi est visible
```

### Scénario 3 : Notifications
```gherkin
Given je reçois un message important
When les notifications sont activées
Then Doniso déclenche une notification push
And je peux ouvrir directement la conversation
```

## 🔗 Dépendances

- Module messages existant.
- Module notifications existant.
- US-ENS-06 pour file d'attente hors-ligne.

## 🛠️ Notes techniques

- Interface conversationnelle simple.
- Pièces jointes : images et PDF.
- État message : envoi, envoyé, échec, en attente réseau.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Familiarité | Parcours type messagerie mobile |
| Mobile | Navigation à une main |
| Sécurité | Respect RBAC classe/parent/direction |

## 🧪 Plan de tests

- [ ] Composant : liste conversations + état non lu.
- [ ] Intégration : pièce jointe image/PDF.
- [ ] E2E : notification ouvre la bonne conversation.
