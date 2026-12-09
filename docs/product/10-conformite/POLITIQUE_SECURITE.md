---
id: CONFORM-PSSI
titre: Politique de Sécurité du Système d'Information Donisô
version: 1.1
date: 2026-12-09
référentiels: [ISO 27001, ANSSI Hygiène, OWASP Top 10]
owner: RSSI
statut: PROPOSED — validation COPIL prévue 2026-08
---

# 🔐 Politique de Sécurité du Système d'Information (PSSI)

## 1. Objectifs

- Préserver **confidentialité**, **intégrité**, **disponibilité** (CID) des données et systèmes.
- Protéger les données personnelles des mineurs (priorité absolue).
- Garantir la conformité ARTCI / RGPD.
- Permettre la reprise rapide en cas d'incident (RTO 4h, RPO 24h).

## 2. Périmètre

| Couche | Périmètre |
|--------|-----------|
| Données | Tous traitements T-001 à T-008 ([RGPD](RGPD.md)) |
| Applications | Backend NestJS, Front Angular, App mobile (Capacitor/PWA) |
| Infrastructure | Serveurs, MongoDB, MinIO, reverse proxy, CI/CD |
| Réseau | Réseau privé, exposition Internet |
| Humain | Équipe technique, supports, utilisateurs |
| Tiers | Sous-traitants (hébergeur, opérateurs SMS, FCM/APNs) |

## 3. Organisation sécurité

| Rôle | Responsabilité |
|------|----------------|
| **Sponsor** | Décision politique sécurité, budget |
| **RSSI** | Pilotage PSSI, audits, incident response |
| **DPO** | Conformité RGPD / ARTCI |
| **Lead Dev** | Sécurité applicative, code review |
| **OPS** | Sécurité infra, durcissement |
| **Tous** | Hygiène individuelle, signalement incident |

## 4. Politique par domaine

### 4.1 Authentification & accès
- MFA proposée à tous les comptes ; lorsqu'elle est activée, sa validation
  est exigée côté serveur avant toute route métier et connexion temps réel.
- Un mot de passe imposé doit être changé avant l'accès aux données métier.
- MDP : 12 caractères min, complexité (Bcrypt cost ≥ 12).
- Rate-limit login : 5 essais / minute / IP.
- Session JWT : durée 15 minutes, refresh 7 jours.
- Pas de partage de comptes (audit logs détectent).
- Désactivation immédiate sur départ d'un agent.

### 4.2 Autorisation
- RBAC strict : 11 rôles documentés ([RACI](../00-pilotage-projet/RACI.md)).
- Principe du moindre privilège.
- École issue du jeton et contrôle d'appartenance de chaque ressource ;
  `TenantGuard` seul ne prouve pas l'appartenance d'un identifiant de ressource.
- Fichiers signés uniquement pour l'école et le répertoire autorisés.
- Suspension et révocation contrôlées avant chaque émission temps réel.
- Cache des lectures limité aux classes, purgé à la déconnexion ; les anciennes
  lectures sensibles sont supprimées à la migration IndexedDB v5. Voir
  [ADR-024](../06-conception/adr/ADR-024-frontieres-session-et-fichiers-tenant.md).
- Cloisonnement fin par section/élève pour les rôles de terrain (ENSEIGNANT,
  ATSEM) : voir la matrice de permissions détaillée
  ([PERMISSIONS_ENSEIGNANT](../06-conception/PERMISSIONS_ENSEIGNANT.md)).
- Revue trimestrielle des droits par RSSI.

### 4.3 Chiffrement
| Donnée | Au repos | En transit |
|--------|---------|-----------|
| Mots de passe | Bcrypt (irréversible) | TLS 1.3 |
| PII utilisateurs | AES-256-GCM | TLS 1.3 |
| Données santé (PAI) | AES-256-GCM + clé dédiée | TLS 1.3 |
| Tokens auth | Hashing (refresh tokens) | TLS 1.3 |
| Backups | AES-256 + key wrapping | SCP / S3 SSE |

Gestion des clés : KMS / Vault (à choisir — ADR-XXX), rotation annuelle.

### 4.4 Sécurité applicative (SDLC)
- Revue de code obligatoire (≥ 1 reviewer + RSSI sur sensible).
- SAST : SonarQube + Snyk (gate CI : 0 vulnérabilité critique).
- DAST : OWASP ZAP, à automatiser sur recette.
- Dependency scanning : Dependabot quotidien.
- Secrets management : pas de secret en clair dans le code (vault).
- OWASP Top 10 : tests dédiés (cf. [STRATEGIE_TESTS](../08-qualite-tests/STRATEGIE_TESTS.md)).

### 4.5 Sécurité infra
- Durcissement OS (ANSSI base) sur tous serveurs.
- Patchs sécurité critiques < 48h.
- Pare-feu : exposition Internet limitée (443 + 80→443).
- VPN admin obligatoire.
- Pas d'accès SSH par mot de passe (clé uniquement).
- Logs centralisés, conservation 1 an.

### 4.6 Sécurité réseau
- HTTPS partout (TLS 1.3, HSTS, certif Let's Encrypt + monitoring expiration).
- CSP strict, X-Frame-Options DENY, X-Content-Type-Options nosniff.
- CORS configuré sur whitelist d'origines.
- Rate-limit applicatif par IP + par token.
- WAF en frontal (ModSecurity ou équivalent).

### 4.7 Backups & PRA
- Backup quotidien automatique (MongoDB + MinIO).
- Backup chiffré + stocké en 2 sites (1 local, 1 cloud souverain CI).
- Rétention : 30j quotidien, 12 mois hebdomadaire, 7 ans mensuel (réglementaire).
- Test restore trimestriel (RTO 4h cible).
- PRA documenté : voir [PRA_PCA](../11-deploiement-exploitation/PRA_PCA.md) (à créer).

### 4.8 Logs & audit
- Logs accès : 1 an minimum.
- Logs sensibles (auth, admin, data sensibles) : 3 ans.
- Aucun secret en clair dans logs.
- Audit trail signé sur opérations critiques (création école, suppression compte…).
- Revue mensuelle des logs anormaux par RSSI.

### 4.9 Incident response
Voir [RUNBOOK](../11-deploiement-exploitation/RUNBOOK.md) (à créer).
- Détection → qualification < 4h
- Confinement → si malware/intrusion
- Éradication → patch + rotation secrets
- Récupération → restore si nécessaire
- Post-mortem < 1 semaine
- Notification ARTCI < 72h si violation données
- Notification utilisateurs si risque élevé

### 4.10 Sous-traitants
- Due diligence sécurité avant signature contrat.
- Clauses RGPD art. 28 (sous-traitance).
- Audit annuel des sous-traitants critiques.
- Liste des sous-traitants publique (mention obligatoire).

## 5. Référentiels suivis

| Référentiel | Application |
|------------|------------|
| **ISO 27001** | Pas certifié (mais aligné) — viser certification post-pilote |
| **ANSSI Hygiène informatique** | 42 règles → aligné |
| **OWASP Top 10** | Tests dédiés |
| **OWASP ASVS** | Niveau 2 minimum |
| **NIST CSF** | Identifier, Protect, Detect, Respond, Recover |
| **CIS Controls** | Top 18 priorisés |

## 6. Plan d'audits

| Type | Fréquence | Owner | Externalisé ? |
|------|----------|-------|---------------|
| Revue code sécurité | À chaque PR sensible | RSSI + Lead | Interne |
| Scan dépendances | Quotidien (auto) | OPS | Interne |
| Test intrusion | Annuel | RSSI commande | Tiers |
| Audit conformité ARTCI | Annuel | DPO | Tiers (ARTCI) |
| Revue droits utilisateurs | Trimestriel | RSSI | Interne |
| Test restore backup | Trimestriel | OPS | Interne |

## 7. Plan de formation

| Public | Contenu | Fréquence |
|--------|---------|-----------|
| Toute l'équipe | Sensibilisation phishing, MDP, RGPD | Annuel + onboarding |
| Dev | OWASP Top 10, secure coding | Annuel |
| Admins école | RGPD, gestion comptes, alertes | Onboarding |
| Parents | Charte d'usage, droits | À l'inscription |

## 8. Indicateurs sécurité

Voir [KPI_TECHNIQUE](../09-kpi-pilotage/KPI_TECHNIQUE.md) §4.

## 9. Sanctions

- Manquement avéré (interne) → procédure disciplinaire selon convention collective.
- Manquement utilisateur (ex : partage de compte) → suspension immédiate + notification.
- Manquement sous-traitant → mise en demeure + résiliation possible.

## 10. Validation & révision

- Révision annuelle PSSI ou à chaque incident majeur.
- Validation par COPIL.
- Communication par le RSSI.

## Historique

| Date | Version | Modif | Auteur |
|------|---------|-------|--------|
| 2026-05-28 | 1.0 | Création | RSSI + PO |
| 2026-12-09 | 1.1 | Contrôles de session, fichiers et cache par établissement | Codex |

## Liens

- [RGPD](RGPD.md)
- [ARTCI](ARTCI.md)
- [PIA_AIPD](PIA_AIPD.md)
- [EXIGENCES_NON_FONCTIONNELLES](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
- [RUNBOOK](../11-deploiement-exploitation/RUNBOOK.md)
- [PRA_PCA](../11-deploiement-exploitation/PRA_PCA.md)
