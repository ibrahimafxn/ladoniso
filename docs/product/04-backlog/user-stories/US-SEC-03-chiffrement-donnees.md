---
id: US-SEC-03
titre: Chiffrement des données sensibles
epic: EPIC-SEC
priorité: Critique
points: 13
statut: Fait partiel
persona: PERSONA-08
created: 2026-05-27
note: Partiellement livré (module Santé AES-256, S2-03)
---

# [US-SEC-03] Chiffrement des données sensibles

## 📝 Story

**En tant que** DISI,
**Je veux** que les données sensibles soient chiffrées au repos et en transit,
**Afin de** garantir la confidentialité conformément au RGPD et à la loi 2013-450.

## 🎯 État actuel

- ✅ **AES-256-GCM** sur module Santé/PAI (S2-03, livré).
- ✅ **HTTPS / TLS 1.2-1.3** en transit (S7-02, livré).
- ✅ **bcrypt** pour les mots de passe.
- ⏳ **À étendre** : messages, documents joints, identifiants nationaux élèves.
- ⏳ **À ajouter** : gestion de clés via Vault (S6-09 préparé, à activer).

## ⚠️ Découpe (5+5+3)

| Feature | Points | Statut |
|---------|--------|--------|
| F1 — Étendre chiffrement aux messages + pièces jointes | 5 | À démarrer |
| F2 — Activer Vault pour gestion de clés | 5 | À démarrer |
| F3 — Audit RSSI + pentest avant prod | 3 | À démarrer |

## ✅ Critères d'acceptation

### Scénario 1 : Données médicales (déjà OK)
```gherkin
Given une donnée médicale est saisie
When elle est stockée
Then elle est chiffrée AES-256-GCM avant insertion MongoDB
And la clé est externalisée (Vault, pas dans .env)
```

### Scénario 2 : Messages chiffrés
```gherkin
Given un message est envoyé entre école et famille
When il est stocké en base
Then le contenu est chiffré au repos
And uniquement le destinataire et l'auteur peuvent le déchiffrer
```

### Scénario 3 : Rotation de clés
```gherkin
Given une clé doit être renouvelée (politique annuelle)
When le processus de rotation s'exécute
Then les anciennes données sont re-chiffrées avec la nouvelle clé
And l'ancienne clé est archivée 7 ans pour déchiffrement post-mortem
```

### Scénario 4 : Audit sécurité
```gherkin
Given un audit RSSI annuel
When le pentest s'exécute
Then aucune vulnérabilité critique liée au chiffrement n'est trouvée
And le rapport est archivé
```

## 🔗 Dépendances

- Vault déjà préparé (S6-09)
- CryptoService existant (S2-03)

## 🛠️ Notes techniques

- AES-256-GCM (algorithme imposé)
- Mongoose plugin custom pour `@Encrypted()` decorator
- Vault en mode file (S6-09) → activation production
- Clés DEK / KEK : DEK par tenant, KEK dans Vault

## 📊 NFR

| Chiffrement | AES-256-GCM, RSA-OAEP pour échange clés |
| Performance | Overhead chiffrement < 5% |
| Audit | Pentest annuel obligatoire |
| Conformité | OWASP, ANSSI, ARTCI |

## 🧪 Plan de tests

- [ ] Unit : encrypt/decrypt
- [ ] Intégration : E2E messages chiffrés
- [ ] Pentest externe avant prod
- [ ] Recette : audit RSSI
