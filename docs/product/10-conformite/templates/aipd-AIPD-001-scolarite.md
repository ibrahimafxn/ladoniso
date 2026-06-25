---
id: AIPD-001
titre: AIPD — Gestion de la scolarité des mineurs (T-001)
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 35, méthodologie CNIL, ARTCI]
owner: DPO
décideurs: [DPO, RSSI, PO, Sponsor]
statut: DRAFT — finalisation avant dépôt ARTCI 2026-09
---

# AIPD-001 — Gestion de la scolarité des mineurs

## 1. Contexte du traitement

### 1.1 Identification du traitement
- **Référence** : T-001 ([RGPD §3 registre](../RGPD.md))
- **Finalité** : Gestion administrative et pédagogique des élèves d'établissement scolaire (présences, notes, compétences, bulletins, suivi)
- **Base légale** : Mission d'intérêt public (RGPD art. 6.e) — service public éducatif
- **Catégories de données** : Identité, scolarité, évaluations, photo (avec consentement séparé via T-004)
- **Personnes concernées** : Élèves mineurs (3-18 ans), parents, personnels école
- **Durée de conservation** : Durée scolarité + 10 ans (archives administratives)
- **Destinataires** : École, direction, parents légaux, DREN, IEPP, DECO, DPS, DISI

### 1.2 Pourquoi une AIPD obligatoire
- Traitement à grande échelle (national à terme — 5M+ élèves)
- Données de mineurs (point 9 liste CNIL — obligatoire)
- Évaluations scolaires (potentiellement sensibles socialement)
- Combinaison de plusieurs catégories (présences + notes + santé via T-008)

### 1.3 Évaluation des principes RGPD

| Principe | Conformité | Mesure |
|---------|-----------|--------|
| Licéité / loyauté | ✅ | Mission service public + transparence (mentions légales) |
| Limitation finalités | ✅ | Pas de réutilisation commerciale, profilage interdit |
| Minimisation | ✅ | Seules données nécessaires à la scolarité |
| Exactitude | ✅ | Procédure mise à jour parent + revue annuelle direction |
| Conservation limitée | ✅ | Purge auto + archivage légal |
| Intégrité / confidentialité | ✅ | Chiffrement AES-256, TLS 1.3, RBAC, TenantGuard |
| Responsabilité | ✅ | Registre tenu, audits, AIPD documentée |

## 2. Analyse des risques

### Risque R-001 — Accès illégitime aux données scolaires d'un élève

#### Sources de risque
- **Interne** : agent malveillant, erreur humaine, droits mal configurés
- **Externe** : intrusion, vol de compte, ingénierie sociale

#### Menaces
- Intrusion serveur applicatif ou base de données
- Vol/usurpation de compte (parent, enseignant, direction)
- Exploitation de faille applicative (injection, IDOR, XSS)
- Mauvaise configuration des droits (cross-tenant)
- Divulgation accidentelle (envoi mauvais destinataire)

#### Impacts pour la personne (élève + parents)
| Impact | Gravité |
|--------|---------|
| Atteinte à la vie privée | Importante (3) |
| Stigmatisation (notes faibles révélées) | Importante (3) |
| Discrimination future (employeur, école supérieure) | Maximale (4) |
| Détresse psychologique | Importante (3) |
| Préjudice réputationnel | Importante (3) |
| Préjudice matériel | Limitée (2) |
| Conséquences pénales | Négligeable (1) |

**Gravité globale : 4 (Maximale)** — données nominatives de mineurs.

#### Vraisemblance
- Surface d'attaque : application web exposée Internet
- Acteurs : opportunistes + ciblés (visibilité projet ministériel)
- Vraisemblance : **3 (Importante)** sans mesures, **2 (Limitée)** avec mesures actuelles.

#### Mesures existantes
- ✅ TenantGuard NestJS systématique (cf. [ADR-001](../../06-conception/adr/ADR-001-mongodb-multitenant.md))
- ✅ RBAC 11 rôles
- ✅ MFA pour rôles sensibles
- ✅ Chiffrement AES-256 PII au repos
- ✅ TLS 1.3 en transit
- ✅ Audit logs 1 an
- ✅ Matrice E2E cross-tenant bloquante CI
- ✅ Hébergement souverain CI

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M1 | Test intrusion externe annuel | Moyen | 2026-12 |
| M2 | Pseudonymisation données scolaires pour environnements non-prod | Moyen | 2026-08 |
| M3 | Détection comportements anormaux (UEBA) | Élevé | 2027 |
| M4 | Audit de droits trimestriel (revue accès) | Faible | continu |
| M5 | Formation sécu équipe annuelle | Faible | annuel |

### Risque R-002 — Modification non désirée / corruption de données

#### Menaces
- Bug applicatif (validation insuffisante)
- Action malveillante interne
- Migration data erronée
- Attaque par modification (CSRF, IDOR)

#### Impacts
| Impact | Gravité |
|--------|---------|
| Notes erronées impactant orientation | Maximale (4) |
| Statut scolaire faussé (passage redoublement) | Importante (3) |
| Effacement involontaire dossier | Importante (3) |
| Perte de confiance dans le système | Maximale (4) |

**Gravité globale : 4 (Maximale)**.

#### Vraisemblance : **2 (Limitée)** avec mesures actuelles.

#### Mesures existantes
- ✅ Validation DTO stricte (class-validator)
- ✅ Audit logs `diff` avant/après
- ✅ Soft delete par défaut
- ✅ Backups quotidiens (point-in-time recovery)
- ✅ Code review obligatoire

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M6 | Signature audit log (anti-tampering) | Moyen | 2026-11 |
| M7 | Validation conseil classe = action irréversible (lock) | Faible | 2026-09 |
| M8 | Sauvegardes immuables (WORM) en site DR | Moyen | 2027 |

### Risque R-003 — Disparition / perte de données

#### Menaces
- Panne hardware
- Corruption silencieuse
- Catastrophe (incendie, inondation)
- Ransomware
- Suppression accidentelle

#### Impacts
- Perte historique scolaire (impact orientation, examens)
- Réputation projet
- Sanction ARTCI

**Gravité globale : 4 (Maximale)**.

#### Vraisemblance : **2 (Limitée)** avec mesures actuelles.

#### Mesures existantes
- ✅ Backups quotidiens chiffrés (cf. [PRA_PCA](../../11-deploiement-exploitation/PRA_PCA.md))
- ✅ Replica set MongoDB 3 nœuds
- ✅ Site DR distinct
- ✅ Tests restore trimestriels
- ✅ Soft delete + journal

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M9 | Backups offline (air-gapped) anti-ransomware | Élevé | 2027 |
| M10 | Test PRA complet annuel | Faible | annuel |

## 3. Cartographie des risques résiduels

### Avant mesures complémentaires

| Risque | Gravité | Vraisemblance | Niveau |
|--------|---------|--------------|--------|
| R-001 Accès illégitime | 4 | 2 | 8 (mesures obligatoires) |
| R-002 Modification | 4 | 2 | 8 (mesures obligatoires) |
| R-003 Disparition | 4 | 2 | 8 (mesures obligatoires) |

### Après mesures complémentaires (M1-M10 implémentées)

| Risque | Gravité | Vraisemblance | Niveau |
|--------|---------|--------------|--------|
| R-001 Accès illégitime | 4 | 1 | 4 (acceptable) |
| R-002 Modification | 4 | 1 | 4 (acceptable) |
| R-003 Disparition | 4 | 1 | 4 (acceptable) |

## 4. Consultation préalable ARTCI

Les risques résiduels après mesures sont au niveau **acceptable** (≤ 4). **Consultation préalable ARTCI non requise** (RGPD art. 36 — seulement si risque élevé persistant).

→ Dépôt classique du dossier ARTCI (récépissé visé 2026-10-31).

## 5. Validation

| Rôle | Avis | Signature | Date |
|------|------|----------|------|
| DPO | ⚪ À donner | … | … |
| RSSI | ⚪ À donner | … | … |
| PO | ⚪ À donner | I. Coulibaly | … |
| Sponsor | ⚪ Décision finale | … | … |

## 6. Suivi

- **Révision** : tous les 3 ans ou à chaque évolution significative.
- **Audit** : annuel par RSSI + tiers (test intrusion).
- **Mise à jour** : suivi des mesures M1-M10.

## 7. Liens

- [RGPD §11](../RGPD.md)
- [PIA_AIPD](../PIA_AIPD.md)
- [ARTCI](../ARTCI.md)
- [POLITIQUE_SECURITE](../POLITIQUE_SECURITE.md)
- [REGISTRE_RISQUES](../../00-pilotage-projet/REGISTRE_RISQUES.md)
- [ADR-001 — Multi-tenant](../../06-conception/adr/ADR-001-mongodb-multitenant.md)
- [PRA_PCA](../../11-deploiement-exploitation/PRA_PCA.md)
