---
id: AIPD-001
titre: AIPD — Gestion de la scolarité des mineurs (T-001)
version: 0.1 (DRAFT à valider DPO + RT)
date: 2026-06-25
méthodologie: CNIL (4 étapes) — art. 35 RGPD / loi 2013-450
owner: DPO
statut: À VALIDER
---

# AIPD-001 — Gestion de la scolarité des mineurs

> AIPD obligatoire : traitement à grande échelle de données de **mineurs** (point de la liste CNIL).

## 1. Contexte

**Finalité** : gestion administrative et pédagogique de la scolarité (identité élève, classe, présences, évaluations, bulletins) et communication école-famille.

**Base légale** : mission de service public d'éducation (Code de l'éducation / convention de pilote MENA) ; consentement du responsable légal pour les traitements spécifiques.

**Données** : état-civil élève (nom, prénom, date/lieu de naissance, photo d'identité), matricule national, classe/niveau, présences, notes et appréciations, responsable légal.

**Personnes concernées** : élèves mineurs, responsables légaux, personnels.

**Support** : application web/mobile (Angular + NestJS), base MongoDB, hébergement souverain CI (cible).

### Évaluation de la conformité aux principes

| Principe | État | Commentaire |
|---|---|---|
| Licéité / finalité | ✅ | Finalité éducative explicite, pas de réutilisation commerciale |
| Minimisation | 🟡 | Collecter uniquement les champs utiles ; revoir les champs facultatifs |
| Exactitude | ✅ | Rectification via profils habilités |
| Limitation conservation | ✅ | Durée scolarité + 10 ans archivage ; purge comptes inactifs > 24 mois |
| Information | 🟡 | Mentions légales + charte à publier et afficher en établissement |
| Sécurité | ✅ | RBAC, TenantGuard, chiffrement, audit (cf. §3) |
| Droits | ✅ | Modules accès/rectification/opposition/effacement en production |

## 2. Risques

### Risque 1 — Accès illégitime aux données scolaires
- **Sources** : interne (utilisateur mal habilité), externe (intrusion), **cross-tenant** (école A accède à école B — cf. R-007).
- **Menaces** : vol de compte, défaut d'isolation, élévation de privilèges.
- **Impacts** : atteinte à la vie privée de l'enfant, stigmatisation (notes/présences), perte de confiance des familles.
- **Gravité : 3 (Importante)** | **Vraisemblance : 2 (Limitée)** → criticité 6.

### Risque 2 — Modification non désirée des données
- **Sources** : erreur de saisie, action malveillante interne.
- **Menaces** : altération de notes/présences, falsification de bulletin.
- **Impacts** : décisions pédagogiques erronées, contentieux.
- **Gravité : 2** | **Vraisemblance : 2** → criticité 4.

### Risque 3 — Disparition / perte des données
- **Sources** : panne, suppression accidentelle, ransomware.
- **Menaces** : perte base, sauvegarde non testée.
- **Impacts** : perte du dossier scolaire, indisponibilité.
- **Gravité : 3** | **Vraisemblance : 2** → criticité 6.

## 3. Mesures

| Risque | Mesures existantes | Mesures complémentaires | Échéance |
|---|---|---|---|
| Accès illégitime | RBAC 11 rôles, **TenantGuard** (isolation multi-tenant), matrice E2E cross-tenant, MFA rôles privilégiés, audit logs immuables, TLS | Revue semestrielle des habilitations ; alerte sur accès anormal | T3 2026 |
| Modification | Audit logs (création/MAJ/suppression), contrôle de rôle | Historisation/versioning des notes sensibles ; double validation bulletin | T4 2026 |
| Disparition | Sauvegardes régulières chiffrées | **Test de restauration tracé** (Q32) ; sauvegarde hors-ligne/2e site CI | T3 2026 |

## 4. Cartographie résiduelle des risques

| Risque | Avant mesures compl. | Après mesures compl. |
|---|---|---|
| Accès illégitime | 6 (mesures recommandées) | 4 (acceptable) |
| Modification | 4 (acceptable) | 3 (acceptable) |
| Disparition | 6 (mesures recommandées) | 3 (acceptable) |

## 5. Validation

- Avis DPO : `<< … >>`
- Avis personnes concernées (représentants de parents) : `<< si possible >>`
- Décision RT : ☐ Accepté ☐ Mesures supplémentaires ☐ Refusé
- Date de révision : `<< +3 ans ou évolution majeure >>`

> Liens : [PIA_AIPD](../PIA_AIPD.md) · [ARTCI](../ARTCI.md) · [REGISTRE_RISQUES](../../00-pilotage-projet/REGISTRE_RISQUES.md)
