---
id: ADR-009
titre: Gestion centralisée des secrets via HashiCorp Vault self-hosted CI
date: 2026-05-29
statut: Accepted
décideurs: [CdP, RSSI, OPS Lead, Lead Dev]
consultés: [DPO]
informés: [Équipe]
---

# ADR-009 — Vault self-hosted pour secrets et clés

## Contexte

Donisô manipule de nombreux secrets sensibles :
- Clés AES-256 (PII, santé PAI, MFA, backups)
- Secrets JWT (access + refresh + machine SIGE)
- Mots de passe de bases (MongoDB, Redis, MinIO)
- Tokens API tiers (SMS, FCM, APNs, Mobile Money)
- Certificats TLS

Contraintes :
- **Souveraineté CI** (Loi 2013-450)
- **Rotation** annuelle obligatoire ([POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md))
- **Audit log** de chaque accès
- **Pas de secret en clair** dans Git ni dans configs

Trois options ont été évaluées.

## Options envisagées

### Option 1 : Variables d'environnement (.env files)
- ✅ Simple
- ✅ Standard 12-factor
- ❌ Pas de rotation facile (redéploiement complet)
- ❌ Pas d'audit log
- ❌ Risque exposition (logs, dumps)
- ❌ Pas de granularité d'accès

### Option 2 : Cloud KMS (AWS KMS / GCP KMS / Azure Key Vault)
- ✅ Managé
- ✅ Rotation auto
- ❌ ⚠️ **Données / clés hors CI** (incompatible souveraineté)
- ❌ Coût croissant
- ❌ Lock-in fournisseur

### Option 3 : HashiCorp Vault self-hosted
- ✅ Open-source (BSL 1.1)
- ✅ Hébergement CI
- ✅ Rotation API-driven
- ✅ Audit log natif
- ✅ Plugins riches (transit secret engine, PKI, dynamic secrets)
- ✅ Intégration NestJS via SDK
- ❌ Service à opérer (HA, backups, scellage)
- ❌ Complexité opérationnelle moyenne

### Option 4 : Solution simpliste (chiffrement at-rest dans Mongo)
- ✅ Très simple
- ❌ Confusion responsabilités (Mongo gère secrets + données)
- ❌ Pas de rotation aisée
- ❌ Pas de séparation de privilèges

## Décision

> **Option 3 retenue** : **HashiCorp Vault self-hosted en Côte d'Ivoire** avec HA (3 nœuds), déployé en R1.5 (avant T-008 santé PAI).

## Justification

- **Souveraineté** : critère bloquant — exclut cloud KMS étrangers.
- **Maturité opensource** : Vault est l'outil de référence pour secrets management.
- **Rotation** : critique pour la PSSI Donisô (rotation annuelle).
- **Audit** : nécessaire pour conformité ARTCI + audits internes.
- **Évolutivité** : Vault permet ensuite PKI, dynamic secrets DB, transit encryption — utile à long terme.
- **Coût matériel maîtrisé** : Vault tourne sur quelques GB RAM/CPU.

## Architecture cible

```
┌────────────────────────────────────────────────────────┐
│  Apps NestJS / Workers / Frontends                     │
│      ├─ VaultClient (SDK)                              │
│      └─ AppRole authentication                         │
└────────────────────────────────────────────────────────┘
                      ↓ HTTPS + token short-lived
┌────────────────────────────────────────────────────────┐
│  Vault Cluster (3 nœuds HA, Raft storage)              │
│    ├─ Auth methods : AppRole, OIDC (admin humain)      │
│    ├─ Secret engines :                                 │
│    │  ├─ KV v2 (secrets statiques)                     │
│    │  ├─ Transit (chiffrement/déchiffrement API)       │
│    │  └─ PKI (R2.0 : certif internes auto)             │
│    ├─ Audit device : file + syslog                     │
│    └─ Auto-unseal (R2.0+) : via cloud HSM CI si dispo  │
└────────────────────────────────────────────────────────┘
                      ↓ Backup chiffré
┌────────────────────────────────────────────────────────┐
│  Backup quotidien chiffré → site DR Bouaké             │
└────────────────────────────────────────────────────────┘
```

## Conséquences

### Positives
- Secrets centralisés, jamais en clair dans Git
- Rotation simple (API call)
- Audit log de tous les accès
- Séparation des responsabilités (app ne stocke pas secrets, demande à Vault)
- Évolutivité (transit, PKI, dynamic secrets)

### Négatives / Trade-offs acceptés
- Service supplémentaire à opérer (3 nœuds + monitoring)
- Procédure de scellage/descellage (clés Shamir)
- Latence supplémentaire à chaque démarrage app (négligeable)
- Compétence Vault à monter dans l'équipe OPS

## Plan d'implémentation

### Phase 1 — R1.5 (Q1 2027)
- Déploiement cluster Vault 3 nœuds + Raft
- Migration des secrets actuels (.env → Vault KV v2)
- Setup AppRole pour chaque service (NestJS API, Workers, Front SSR)
- Audit log activé + agrégation Loki
- Procédure de scellage documentée

### Phase 2 — R2.0 (Q3 2027)
- Activation Transit secret engine (chiffrement PII via API Vault — pas dans l'app)
- Rotation clé `mfa-secret` testée
- Rotation clé `pii-encryption` testée
- Backups chiffrés vers site DR

### Phase 3 — R2.5+
- PKI interne pour certificats services
- Dynamic secrets DB (MongoDB credentials éphémères)
- Auto-unseal via HSM (si fournisseur CI disponible)

## Plan de mitigation

- **Scellage** : initialisation Shamir 5 clés, 3 requises (CdP, RSSI, OPS Lead, DPO, Sponsor)
- **Backup** : snapshot quotidien chiffré
- **HA** : 3 nœuds Raft (tolérance perte 1 nœud)
- **Monitoring** : alerte si Vault scellé > 5 min
- **Procédure crise** : runbook "Vault down" (cf. [RUNBOOK](../../11-deploiement-exploitation/RUNBOOK.md))
- **Bootstrap secret** : pour démarrer une instance fraîche, secret root distribué par procédure stricte

## Métriques de succès

- 100% des secrets sortis du code source
- 0 incident "secret en clair dans logs"
- Rotation annuelle testée et passée
- Latence Vault < 50ms p95 (fetch secret)
- Audit log Vault revu mensuellement

## Liens

- [POLITIQUE_SECURITE §4.3](../../10-conformite/POLITIQUE_SECURITE.md)
- [ADR-001 MongoDB](ADR-001-mongodb-multitenant.md)
- [ADR-003 Auth JWT](ADR-003-auth-jwt-native.md)
- [C4 COMPONENT-SECURITE](../C4/COMPONENT-SECURITE.md)
- [RUNBOOK](../../11-deploiement-exploitation/RUNBOOK.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-29 | Création + Accepted | CdP + RSSI + OPS |
