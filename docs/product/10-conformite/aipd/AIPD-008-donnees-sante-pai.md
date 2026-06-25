---
id: AIPD-008
titre: AIPD — Données de santé / PAI (T-008)
version: 0.1 (DRAFT à valider DPO + RT + médecin conseil)
date: 2026-06-25
méthodologie: CNIL (4 étapes) — art. 35 RGPD / loi 2013-450 (données sensibles)
owner: DPO
statut: À VALIDER
---

# AIPD-008 — Données de santé / Projet d'Accueil Individualisé (PAI)

> AIPD obligatoire : **données de santé** (catégorie sensible) concernant des **mineurs**. Régime
> d'autorisation préalable ARTCI ; consentement exprès du responsable légal requis.

## 1. Contexte

**Finalité** : assurer la sécurité de l'enfant porteur d'une pathologie/allergie (PAI) : connaître les allergies, pathologies, traitements et conduites à tenir en cas d'urgence.

**Base légale** : **consentement exprès** du responsable légal + intérêt vital de l'enfant ; cadre médical scolaire.

**Données** : allergies, pathologies, traitements, protocole d'urgence, médecin référent.

**Personnes concernées** : élèves mineurs concernés par un PAI.

**Destinataires** : strictement limités — médecin scolaire, direction, ATSEM/personnel habilité « besoin d'en connaître ».

**Support** : application, champ chiffré en base, hébergement souverain CI (cible).

### Évaluation de la conformité aux principes

| Principe | État | Commentaire |
|---|---|---|
| Licéité / consentement exprès | ✅ | Consentement écrit du responsable légal |
| Minimisation | ✅ | Strict nécessaire à la sécurité de l'enfant |
| Limitation conservation | ✅ | Durée scolarité + 5 ans (cadre santé) |
| Confidentialité renforcée | ✅ | Chiffrement dédié + accès très restreint |
| Information | ✅ | Information du responsable légal |
| Droits | ✅ | Accès/rectification via canal habilité |

## 2. Risques

### Risque 1 — Accès illégitime à des données de santé
- **Sources** : interne (habilitation trop large), externe (intrusion).
- **Menaces** : lecture par un personnel non « besoin d'en connaître », fuite.
- **Impacts** : **atteinte grave** (donnée sensible), stigmatisation/discrimination de l'enfant.
- **Gravité : 4 (Maximale)** | **Vraisemblance : 2** → criticité 8.

### Risque 2 — Modification / altération du protocole
- **Sources** : erreur, malveillance.
- **Menaces** : protocole d'urgence erroné.
- **Impacts** : **risque vital** pour l'enfant en cas d'urgence.
- **Gravité : 4** | **Vraisemblance : 1** → criticité 4.

### Risque 3 — Indisponibilité au moment critique
- **Sources** : panne, perte d'accès.
- **Menaces** : protocole inaccessible lors d'une urgence.
- **Impacts** : retard de prise en charge.
- **Gravité : 4** | **Vraisemblance : 1** → criticité 4.

## 3. Mesures

| Risque | Mesures existantes | Mesures complémentaires | Échéance |
|---|---|---|---|
| Accès illégitime | **Chiffrement AES-256-GCM avec clé dédiée santé**, accès strict (médecin/direction/ATSEM habilité), **audit systématique** des accès, RBAC, TenantGuard | Habilitation nominative « besoin d'en connaître » + revue trimestrielle ; alerte sur accès santé anormal | T3 2026 |
| Modification | Audit logs, contrôle de rôle | Historisation du PAI ; validation par personnel médical | T4 2026 |
| Indisponibilité | Sauvegardes, healthchecks | Protocole d'urgence consultable hors-ligne (fiche imprimée en établissement) | T3 2026 |

## 4. Cartographie résiduelle des risques

| Risque | Avant | Après |
|---|---|---|
| Accès illégitime | 8 (mesures recommandées) | 4 (acceptable) |
| Modification | 4 | 2 (acceptable) |
| Indisponibilité | 4 | 2 (acceptable) — fiche papier de secours |

## 5. Validation

- Avis DPO : `<< … >>`
- Avis médecin conseil / médecin scolaire : `<< … >>`
- Avis personnes concernées : `<< responsables légaux >>`
- Décision RT : ☐ Accepté ☐ Mesures supplémentaires ☐ Refusé
- **Consultation préalable ARTCI** : recommandée compte tenu de la sensibilité (santé + mineurs) si risque résiduel jugé élevé.
- Date de révision : `<< +3 ans ou évolution majeure >>`

> Liens : [PIA_AIPD](../PIA_AIPD.md) · [ARTCI](../ARTCI.md) · [POLITIQUE_SECURITE](../POLITIQUE_SECURITE.md)
