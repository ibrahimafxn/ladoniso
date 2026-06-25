---
id: AIPD-008
titre: AIPD — Données de santé (PAI) (T-008)
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 9 + art. 35, Loi 2013-450 CI, méthodologie CNIL]
owner: DPO
décideurs: [DPO, RSSI, PO, Sponsor, Médecin scolaire conseil]
statut: DRAFT — finalisation avant dépôt ARTCI 2026-09
---

# AIPD-008 — Données de santé (PAI)

## 1. Contexte du traitement

### 1.1 Identification
- **Référence** : T-008 ([RGPD §3](../RGPD.md))
- **Finalité** : Gestion du Projet d'Accueil Individualisé (PAI) — allergies, asthme, diabète, épilepsie, troubles divers nécessitant adaptation scolaire
- **Base légale** : **Consentement explicite** du/des responsable(s) légal/légaux (RGPD art. 6.1.a) + dérogation traitement données santé (RGPD art. 9.2.a — consentement explicite)
- **Catégories de données** : Données de santé (catégorie particulière art. 9 RGPD), allergies, traitements en cours, urgences, contacts médecins
- **Personnes concernées** : Élèves mineurs avec PAI (~5-10% des effectifs)
- **Durée de conservation** : Durée scolarité + 5 ans post-départ pour responsabilité école, puis suppression
- **Destinataires** : Médecin scolaire, direction école, enseignant principal classe, ATSEM (si maternelle), urgences (en cas de besoin)

### 1.2 Pourquoi AIPD obligatoire
- **Données de santé** (catégorie particulière art. 9 RGPD) — AIPD obligatoire par essence.
- Mineurs concernés.
- Traitement potentiellement à grande échelle (national, ~5% × millions d'élèves).
- Combinaison santé + identité = risque maximal de discrimination.

### 1.3 Évaluation des principes

| Principe | Conformité | Mesure |
|---------|-----------|--------|
| Licéité | ✅ | Consentement explicite + dérogation art. 9.2.a |
| Loyauté / transparence | ✅ | Information claire au moment du PAI |
| Limitation finalité | ✅ | Adaptation scolaire uniquement |
| Minimisation | ✅ | Seules infos nécessaires à la prise en charge |
| Exactitude | ✅ | Validation médecin + mise à jour annuelle |
| Conservation | ✅ | Suppression au départ + 5 ans légal |
| Confidentialité **renforcée** | ✅ | Chiffrement clé dédiée + accès strict |
| Responsabilité | ✅ | Audit accès systématique |

## 2. Analyse des risques

### Risque R-008-A — Accès illégitime à des données de santé d'enfant

#### Sources
- Compte interne (enseignant, ATSEM) hors périmètre
- Compte direction compromis
- Intrusion serveur
- Exposition d'API mal configurée
- Erreur de configuration RBAC

#### Menaces
- Stigmatisation (élève "malade")
- Refus inscription par autres parents (discrimination indirecte)
- Discrimination future scolaire ou professionnelle
- Vol identité médicale
- Exploitation par assurance (à terme)
- Souffrance psychologique enfant

#### Impacts
| Impact | Gravité |
|--------|---------|
| Atteinte droit fondamental vie privée santé | **Maximale (4)** |
| Stigmatisation directe | **Maximale (4)** |
| Discrimination future | **Maximale (4)** |
| Atteinte famille (couples, fratrie) | Importante (3) |
| Préjudice psychologique enfant | **Maximale (4)** |
| Sanction RGPD/ARTCI (très lourde sur santé) | **Maximale (4)** |

**Gravité globale : 4 (Maximale)** — le maximum possible.

#### Vraisemblance
- Surface : limitée car accès strict, mais haute valeur attractive (santé)
- Vraisemblance : **3 (Importante)** sans mesures → **1-2** avec mesures.

#### Mesures existantes
- ✅ Consentement explicite parents avant tout enregistrement
- ✅ Champ `paiInfo` chiffré (clé dédiée distincte des autres clés AES)
- ✅ Accès limité : médecin scolaire, direction, enseignant principal classe, ATSEM si besoin (rôle dédié `PAI_ACCESS`)
- ✅ Audit log systématique sur chaque consultation `paiInfo`
- ✅ Alerte si consultation hors cas d'usage normal (pattern anomalie)
- ✅ Pas de remontée de PAI dans les statistiques agrégées (anonymat statistique)
- ✅ Hébergement souverain CI

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M1 | Validation médecin scolaire obligatoire avant ajout PAI | Faible | 2026-09 |
| M2 | Justification obligatoire pour chaque consultation `paiInfo` (motif tracé) | Moyen | 2026-10 |
| M3 | Notification parent à chaque consultation `paiInfo` | Moyen | 2026-11 |
| M4 | Chiffrement clé dédiée + rotation annuelle | Moyen | 2026-08 |
| M5 | Pas d'export bulk PAI possible (UI uniquement) | Faible | 2026-08 |
| M6 | Revue d'accès `PAI_ACCESS` trimestrielle | Faible | continu |
| M7 | Formation droit médical scolaire personnel concerné | Faible | annuel |
| M8 | Encart d'avertissement "DONNÉE DE SANTÉ" à chaque affichage | Faible | 2026-08 |

### Risque R-008-B — Erreur médicale par information incorrecte / incomplète

#### Menaces
- PAI obsolète
- Allergie modifiée non synchronisée
- Mauvaise saisie

#### Impacts
| Impact | Gravité |
|--------|---------|
| Accident scolaire (allergie, crise) | **Maximale (4)** |
| Mauvaise prise en charge urgence | **Maximale (4)** |

**Gravité : 4. Vraisemblance : 2 (Limitée).**

#### Mesures complémentaires
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M9 | Validation annuelle obligatoire (parent + médecin scolaire) | Faible | annuel |
| M10 | Indicateur "à jour" / "à valider" sur PAI > 1 an | Faible | 2026-09 |
| M11 | Numéros d'urgence affichés clairement | Faible | 2026-08 |
| M12 | Cas critique (anaphylaxie, épilepsie) → push automatique aux accès autorisés | Moyen | 2026-10 |

## 3. Cartographie des risques résiduels

### Avant mesures complémentaires
| Risque | G | V | Niveau |
|--------|---|---|--------|
| R-008-A Accès illégitime santé | 4 | 3 | **12 (obligatoire — refonte si nécessaire)** |
| R-008-B Erreur médicale info | 4 | 2 | 8 (obligatoire) |

### Après mesures M1-M12
| Risque | G | V | Niveau |
|--------|---|---|--------|
| R-008-A Accès illégitime santé | 4 | 1 | 4 (acceptable mais à surveiller) |
| R-008-B Erreur médicale info | 4 | 1 | 4 (acceptable) |

## 4. Consultation préalable ARTCI

Étant donné la gravité maximale (4) et la nature des données (santé d'enfants), **consultation préalable ARTCI recommandée** même si le risque résiduel passe à 4 (acceptable formel). C'est une mesure de **précaution éthique au-delà de l'obligation légale**.

→ **Démarche** :
1. Présenter AIPD-008 à l'ARTCI avant mise en production de T-008.
2. Documenter retour ARTCI dans la prochaine version de cette AIPD.
3. Ajuster mesures si demande ARTCI.

## 5. Position éthique renforcée

Données santé enfants = ligne rouge absolue. Donisô s'engage à :
- **Activer T-008 uniquement** quand toutes les mesures M1-M12 sont opérationnelles.
- **Désactiver T-008** sur simple demande parent (suppression immédiate, audit).
- **Auditer formellement** T-008 chaque année par tiers (santé + sécurité).
- **Communication renforcée** : notice spécifique T-008 + retraite simple.
- **Ne JAMAIS** intégrer ces données dans des modèles ML / IA.

## 6. Validation

| Rôle | Avis | Signature | Date |
|------|------|----------|------|
| DPO | ⚪ À donner | … | … |
| RSSI | ⚪ À donner | … | … |
| Médecin scolaire conseil | ⚪ À donner (obligatoire) | … | … |
| PO | ⚪ À donner | I. Coulibaly | … |
| Sponsor | ⚪ Décision finale | … | … |
| ARTCI | ⚪ Consultation préalable | … | … |

## 7. Plan de mise en service T-008

T-008 ne sera **activé** que :
- [ ] AIPD-008 validée par tous les acteurs
- [ ] Mesures M1-M12 implémentées et testées
- [ ] Avis ARTCI obtenu
- [ ] Formation personnel école concerné effectuée
- [ ] Encart de consentement parental finalisé (avec mention claire art. 9)
- [ ] Procédure incident "fuite données santé" documentée

Tant que ces conditions ne sont pas remplies, **les écoles pilotes saisiront les PAI sur papier** (procédure dégradée).

## 8. Liens

- [RGPD §7](../RGPD.md)
- [PIA_AIPD](../PIA_AIPD.md)
- [ARTCI](../ARTCI.md)
- [POLITIQUE_SECURITE](../POLITIQUE_SECURITE.md)
- [REGISTRE_RISQUES](../../00-pilotage-projet/REGISTRE_RISQUES.md)
- [PERSONA-04-atsem](../../03-personas-parcours/personas/PERSONA-04-atsem.md) (manipule PAI)
- [GLOSSAIRE §Acteurs école (PAI)](../../GLOSSAIRE.md)
