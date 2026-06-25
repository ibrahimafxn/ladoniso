---
id: ARTCI-001
titre: Conformité ARTCI — Loi 2013-450
version: 1.0
date: 2026-05-27
référence: loi 2013-450 du 19 juin 2013 (Côte d'Ivoire)
statut: DRAFT (dossier en préparation)
---

# 🔐 Conformité ARTCI

> ARTCI = Autorité de Régulation des Télécommunications de Côte d'Ivoire. Gardienne de la loi 2013-450 sur la protection des données à caractère personnel.

## 1. Cadre réglementaire

- **Loi n° 2013-450** du 19 juin 2013 relative à la protection des données à caractère personnel.
- **Décrets d'application** : 2013-451, 2014-345.
- **ARTCI** : autorité de régulation et de contrôle.

## 2. Obligations légales applicables à Doniso

> ⚠️ **Régime applicable = AUTORISATION PRÉALABLE (pas simple déclaration).**
> Doniso traite des **données de santé** (PAI), des **mineurs à grande échelle**, un **numéro d'identification national** (matricule élève) et de la **géolocalisation**. La loi 2013-450 soumet ces traitements sensibles au régime d'**autorisation préalable** de l'ARTCI, plus exigeant que la déclaration de droit commun. Le formulaire applicable est la *Demande d'autorisation de traitement de données à caractère personnel* (cf. `docs/artci/`).
>
> **Qualification retenue (scénario pilote MENA)** : le **Ministère (MENA) est Responsable de traitement** et dépose la demande ; **ADAMA SYSTEMS est sous-traitant** (fournit sections 2 et 9 + contrat de sous-traitance). Pour un futur SaaS aux écoles privées, ADAMA SYSTEMS redevient Responsable de traitement et dépose en son nom.

| Obligation | Article | État Doniso |
|------------|---------|-------------|
| **Autorisation préalable** des traitements sensibles | Loi 2013-450 (régime données sensibles) | ⏳ À déposer (Q3 2026) — porté par le RT (MENA en pilote) |
| Information des personnes | Art. 24-25 | 🟡 Partiel (politique confidentialité à publier) |
| Consentement préalable (mineurs : tuteurs) | Art. 19 | ✅ Module Consentements (S2-04) |
| Droit d'accès | Art. 26 | ✅ Module RGPD (S4-03) — endpoint Art.15 |
| Droit de rectification | Art. 27 | ✅ Via modifs profil/élève |
| Droit d'opposition | Art. 28 | ✅ Module RGPD Art.21 |
| Droit à l'oubli | Art. 29 | ✅ Module RGPD Art.17 |
| Sécurité des traitements | Art. 41-42 | ✅ AES-256, RBAC, audit logs |
| Notification violation (72h) | Art. 53 | 🟡 Process à formaliser |
| Localisation des données en CI | Pratique ARTCI | ⏳ Hébergeur souverain à contractualiser |

## 3. Données traitées

### 3.1 Catégories

| Catégorie | Sensibilité | Mesures |
|-----------|-------------|---------|
| Identité élève (nom, prénom, DDN, photo) | Standard | RBAC, audit |
| Identité famille | Standard | RBAC, audit |
| Coordonnées (email, téléphone, adresse) | Standard | RBAC, audit |
| Données médicales (PAI, allergies, suivi) | **Sensible** | AES-256, accès très restreint |
| Données scolaires (notes, présences, acquis) | Standard | RBAC, audit |
| Photos / vidéos (journal de vie) | Sensible (mineurs) | Consentement opt-in, RBAC |
| Mots de passe | Sensible | bcrypt, jamais en clair |
| Logs d'accès | Standard | TTL 12 mois |
| Données financières (frais) | Standard | RBAC, audit |

### 3.2 Personnes concernées

- Élèves (mineurs majoritairement).
- Parents / responsables légaux.
- Personnels (enseignants, direction, ATSEM, etc.).
- Inspecteurs (DREN/IEPP).

### 3.3 Finalités

- Gestion scolaire (administrative, pédagogique).
- Communication école-famille.
- Pilotage statistique (ministère, anonymisé/pseudonymisé).
- Conformité aux obligations légales d'enregistrement scolaire.

## 4. Bases légales du traitement

| Traitement | Base légale |
|------------|-------------|
| Gestion scolaire | Obligation légale (Code de l'éducation) + intérêt légitime |
| Données médicales PAI | Consentement explicite (tuteur) |
| Photos journal de vie | Consentement opt-in (image) |
| Communication parents | Consentement (préférences notifications) |
| Statistiques nationales | Mission d'intérêt public (MENET-FP) |

## 5. Durées de conservation

| Donnée | Durée | Référence |
|--------|-------|-----------|
| Dossier élève (actif) | Durée de la scolarité | Code éducation |
| Dossier élève (post-scolarité) | 10 ans | Pratique éducation CI |
| Données médicales | Durée de la scolarité + 5 ans | Code santé |
| Photos journal de vie | 1 an glissant | Choix produit |
| Logs accès | 12 mois | Conformité audit |
| Comptes inactifs > 24 mois | Anonymisation automatique | Module purge |

## 6. Mesures techniques et organisationnelles

### 6.1 Techniques

- Chiffrement AES-256-GCM (données sensibles au repos).
- TLS 1.2-1.3 (en transit).
- Hashing bcrypt (mots de passe).
- MFA pour rôles privilégiés.
- TenantGuard (cloisonnement multi-tenant strict).
- Audit logs immuables.
- Rate limiting + throttling.
- Refresh token rotation + blocklist Redis.

### 6.2 Organisationnelles

- DPO désigné (à formaliser).
- Charte utilisateur publiée (à rédiger).
- Formation équipe RGPD/ARTCI annuelle.
- Procédure violation 72h documentée.
- Politique de mots de passe et MFA.
- Habilitations revues semestriellement.

## 7. AIPD (Analyse d'Impact relative à la Protection des Données)

→ Document distinct : [PIA_AIPD.md](PIA_AIPD.md) — à finaliser avant Q3 2026.

### Cas nécessitant une AIPD

- Module IA (détection absences, profilage) → AIPD obligatoire.
- Module Santé/PAI (données sensibles) → AIPD recommandée.
- Mode Ministère (agrégation nationale) → analyse d'anonymisation.

## 8. Plan de mise en conformité

| # | Action | Échéance | Owner |
|---|--------|----------|-------|
| 1 | Désigner DPO formellement | 2026-06-30 | CdP |
| 2 | Rédiger politique de confidentialité publique | 2026-06-30 | DPO |
| 3 | Rédiger AIPD module Santé | 2026-07-31 | DPO |
| 4 | Rédiger AIPD module IA | 2026-08-31 | DPO |
| 5 | Contractualiser hébergeur souverain CI | 2026-08-31 | CdP + OPS |
| 6 | Déposer déclaration ARTCI | 2026-09-15 | DPO |
| 7 | Obtenir récépissé ARTCI | 2026-09-30 | DPO |
| 8 | Pentest externe annuel | 2026-10-31 | RSSI |

## 9. Contacts

- **DPO** : à désigner — _email à renseigner_
- **ARTCI** : Direction Protection des Données — www.artci.ci
- **RSSI** : à désigner

## 10. Références

- [RGPD.md](RGPD.md) — alignement avec le RGPD européen (transposition CI).
- [POLITIQUE_SECURITE.md](POLITIQUE_SECURITE.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md) — R-001
