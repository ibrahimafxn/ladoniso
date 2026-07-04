---
id: AIPD-004
titre: AIPD — Photos & journal de vie (T-004)
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 35, méthodologie CNIL, ARTCI]
owner: DPO
décideurs: [DPO, RSSI, PO, Sponsor]
statut: DRAFT — finalisation avant dépôt ARTCI 2026-09
---

# AIPD-004 — Photos & journal de vie

## 1. Contexte du traitement

### 1.1 Identification
- **Référence** : T-004 ([RGPD §3 registre](../RGPD.md))
- **Finalité** : Documentation pédagogique du journal de vie de la classe (photos d'activités, projets, productions élèves)
- **Base légale** : **Consentement explicite** du/des responsable(s) légal/légaux (RGPD art. 6.1.a + art. 8 pour mineurs)
- **Catégories de données** : Photos identifiantes d'enfants mineurs
- **Personnes concernées** : Élèves (mineurs)
- **Durée de conservation** : Durée scolarité de l'enfant + suppression au départ
- **Destinataires** : École + parents de la classe uniquement (cloisonnement RBAC)

### 1.2 Pourquoi AIPD obligatoire
- Image identifiante de mineur = **donnée à risque** par essence.
- Traitement à grande échelle.
- Sensibilité culturelle CI (rapport à l'image des enfants).
- Risque de diffusion accidentelle ou détournée.

### 1.3 Évaluation des principes

| Principe | Conformité | Mesure |
|---------|-----------|--------|
| Licéité | ✅ | Consentement explicite tracé |
| Loyauté | ✅ | Information claire avant prise de photo |
| Limitation finalité | ✅ | Pédagogique uniquement, jamais commercial |
| Minimisation | ✅ | Pas de photo si non nécessaire |
| Exactitude | ⚪ | N/A (image factuelle) |
| Conservation limitée | ✅ | Suppression au départ enfant + révocable consentement |
| Confidentialité | ✅ | Chiffrement + cloisonnement classe |
| Responsabilité | ✅ | Audit + journal consentements |

## 2. Analyse des risques

### Risque R-004 — Diffusion non consentie d'image d'enfant

#### Sources
- Erreur enseignant (publication sans vérifier consentement)
- Bug applicatif (vérification consentement contournée)
- Compte parent piraté → diffusion hors classe
- Capture d'écran par parent autorisé puis diffusion externe
- Image récupérée via URL devinable

#### Menaces
- Diffusion sur réseaux sociaux
- Détournement (deepfake, harcèlement, exploitation pédopornographique — risque extrême)
- Identification de l'enfant + son école + son emploi du temps → risque physique
- Détournement par tiers malveillants (rapt, harcèlement)

#### Impacts pour l'enfant
| Impact | Gravité |
|--------|---------|
| Atteinte droit à l'image | Importante (3) |
| Risque psychologique (harcèlement, moqueries) | Importante (3) |
| Risque d'exploitation criminelle | **Maximale (4)** |
| Risque sécurité physique (rapt) | **Maximale (4)** |
| Préjudice réputationnel à long terme | Importante (3) |

**Gravité globale : 4 (Maximale)** — données image de mineurs.

#### Vraisemblance
- Surface : application + canaux humains (parents) + cache navigateurs
- Acteurs : opportunistes (parents indélicats), ciblés (tiers malveillants)
- Vraisemblance : **3 (Importante)** sans mesures → **2 (Limitée)** avec mesures actuelles.

#### Mesures existantes
- ✅ Consentement explicite obligatoire avant chaque publication
- ✅ Vérification consentement à l'instant T (revocable)
- ✅ Marqueur consentement par enfant (révocable, traçable)
- ✅ Diffusion limitée à la classe (parents de la classe uniquement)
- ✅ Workflow validation direction avant publication
- ✅ Chiffrement stockage MinIO (cf. [ADR-004](../../06-conception/adr/ADR-004-stockage-minio-r2.md))
- ✅ URL signées TTL courte (pas d'URL devinable)
- ✅ Souveraineté hébergement (CI)
- ✅ Audit log toutes publications

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M1 | Filigrane discret photos (lutte rediffusion) | Faible | 2026-09 |
| M2 | Anti-screenshot mobile (tentative — limite technique) | Moyen | 2026-12 |
| M3 | Suppression auto photos au départ enfant (purge) | Faible | 2026-09 |
| M4 | Limitation taille image (basse résolution pour usage parent) | Faible | 2026-08 |
| M5 | Hash photos pour détection rediffusion (à terme) | Élevé | 2027 |
| M6 | Information renforcée parents (charte d'usage) | Faible | 2026-07 |
| M7 | Procédure rapide retrait photo (< 1h) | Faible | 2026-08 |
| M8 | Aucune indexation moteurs (robots.txt + headers) | Faible | 2026-07 |
| M9 | Formation enseignants droit à l'image | Faible | annuel |

### Risque R-005 — Révocation de consentement mal appliquée

#### Menaces
- Photo déjà publiée non retirée
- Cache navigateur conserve l'image
- Photo téléchargée par parents avant révocation

#### Impacts
- Atteinte au droit fondamental de retrait du consentement
- Risque sanction ARTCI

**Gravité : 3 (Importante). Vraisemblance : 2.**

#### Mesures complémentaires recommandées
| # | Mesure | Effort | Échéance |
|---|--------|--------|----------|
| M10 | Retrait immédiat (< 5 min) des photos en cache CDN | Moyen | 2026-09 |
| M11 | Notification parents "votre photo a été retirée par X" | Faible | 2026-09 |
| M12 | Avertissement clair téléchargement = responsabilité parent | Faible | 2026-07 |

## 3. Cartographie des risques résiduels

### Avant mesures complémentaires
| Risque | G | V | Niveau |
|--------|---|---|--------|
| R-004 Diffusion non consentie | 4 | 2 | 8 (obligatoire) |
| R-005 Révocation mal appliquée | 3 | 2 | 6 (recommandées) |

### Après mesures M1-M12
| Risque | G | V | Niveau |
|--------|---|---|--------|
| R-004 Diffusion non consentie | 4 | 1 | 4 (acceptable) |
| R-005 Révocation mal appliquée | 3 | 1 | 3 (acceptable) |

## 4. Consultation préalable ARTCI

Risques résiduels au niveau acceptable. **Pas de consultation préalable requise** (art. 36).

→ Dépôt classique dossier ARTCI.

⚠️ **Cependant** : compte tenu de la sensibilité culturelle CI et de la gravité maximale, une **information formelle ARTCI** est recommandée même en l'absence d'obligation stricte.

## 5. Position éthique

Au-delà du strict respect réglementaire, Donisô s'engage à :
- **Refuser** toute monétisation des images d'enfants.
- **Refuser** la reconnaissance faciale automatique sur les enfants (T-004 ne stocke pas de modèle facial).
- **Sensibiliser** parents et enseignants au-delà du strict consentement (charte d'usage).
- **Permettre** le retrait à tout moment, sans justification, et avec accusé.

## 6. Validation

| Rôle | Avis | Signature | Date |
|------|------|----------|------|
| DPO | ⚪ À donner | … | … |
| RSSI | ⚪ À donner | … | … |
| PO | ⚪ À donner | I. Coulibaly | … |
| Direction école pilote | ⚪ À donner (consultation) | … | … |
| Sponsor | ⚪ Décision finale | … | … |

## 7. Liens

- [RGPD §6, §7](../RGPD.md)
- [PIA_AIPD](../PIA_AIPD.md)
- [ARTCI](../ARTCI.md)
- [US-SEC-01 — Consentement image](../../04-backlog/user-stories/US-SEC-01-consentement-image.md)
- [EF-JV-04, EF-SEC-02](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [REGLES_DE_GESTION §RG-PUB](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [ADR-004 — Stockage MinIO](../../06-conception/adr/ADR-004-stockage-minio-r2.md)
