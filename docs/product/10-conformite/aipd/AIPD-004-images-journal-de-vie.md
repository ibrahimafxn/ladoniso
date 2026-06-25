---
id: AIPD-004
titre: AIPD — Photos & journal de vie (T-004)
version: 0.1 (DRAFT à valider DPO + RT)
date: 2026-06-25
méthodologie: CNIL (4 étapes) — art. 35 RGPD / loi 2013-450
owner: DPO
statut: À VALIDER
---

# AIPD-004 — Photos & journal de vie

> AIPD obligatoire : images **identifiantes de mineurs**, diffusées à des tiers (parents de la classe).

## 1. Contexte

**Finalité** : partager avec les responsables légaux des photos/moments de la vie de classe (journal de vie), renforcer le lien école-famille.

**Base légale** : **consentement explicite (opt-in)** du responsable légal au titre du droit à l'image.

**Données** : photographies (et éventuellement courtes vidéos) d'enfants, légendes, date, classe, marqueur de consentement par enfant.

**Personnes concernées** : élèves mineurs (et tiers éventuellement présents sur les images).

**Support** : application (upload par l'enseignant), stockage objet **MinIO** (CI cible), diffusion limitée aux parents de la classe.

### Évaluation de la conformité aux principes

| Principe | État | Commentaire |
|---|---|---|
| Licéité / consentement | ✅ | Opt-in explicite obligatoire avant publication |
| Minimisation | 🟡 | Éviter les photos non nécessaires ; cadrage de groupe privilégié |
| Limitation conservation | 🟡 | Cible : 1 an glissant + suppression à fin de scolarité |
| Information | ✅ | Charte image + recueil de consentement |
| Réversibilité du consentement | 🟡 | Révocation à fiabiliser (effacement effectif) |
| Sécurité | ✅ | Accès restreint classe, RBAC, audit |

## 2. Risques

### Risque 1 — Diffusion non consentie / au-delà du cercle prévu
- **Sources** : erreur de publication, accès tiers, **rediffusion** par un parent (capture d'écran).
- **Menaces** : photo d'enfant diffusée hors classe / sur réseaux sociaux.
- **Impacts** : atteinte grave à la vie privée et à l'image d'un mineur.
- **Gravité : 4 (Maximale)** | **Vraisemblance : 2** → criticité 8.

### Risque 2 — Mauvaise révocation du consentement
- **Sources** : retrait de consentement non propagé.
- **Menaces** : photo conservée/visible malgré le retrait.
- **Impacts** : traitement sans base légale, perte de confiance.
- **Gravité : 3** | **Vraisemblance : 2** → criticité 6.

### Risque 3 — Conservation au-delà du nécessaire
- **Sources** : absence de purge, départ de l'enfant.
- **Menaces** : photos conservées après fin de scolarité.
- **Impacts** : conservation illicite.
- **Gravité : 2** | **Vraisemblance : 3** → criticité 6.

## 3. Mesures

| Risque | Mesures existantes | Mesures complémentaires | Échéance |
|---|---|---|---|
| Diffusion non consentie | Consentement opt-in par enfant, diffusion limitée à la classe, RBAC | **Filigrane discret** ; rappel anti-rediffusion ; limitation download ; (mobile) atténuation screenshot | T4 2026 |
| Révocation consentement | Marqueur de consentement, suppression de photos | **Effacement effectif vérifié** (y compris MinIO + caches/CDN) à la révocation | T3 2026 |
| Conservation | Cible 1 an glissant | **Purge automatique** à fin de scolarité / départ enfant | T4 2026 |

## 4. Cartographie résiduelle des risques

| Risque | Avant | Après |
|---|---|---|
| Diffusion non consentie | 8 (mesures recommandées) | 5 (résiduel — risque de capture par un parent non éliminable techniquement) |
| Révocation | 6 | 3 (acceptable) |
| Conservation | 6 | 3 (acceptable) |

> ⚠️ Le risque résiduel de **rediffusion par un parent destinataire** ne peut être totalement supprimé par la technique. À couvrir par la **charte d'usage** (engagement des parents) et l'information. Si jugé élevé → envisager la **consultation préalable ARTCI**.

## 5. Validation

- Avis DPO : `<< … >>`
- Avis personnes concernées : `<< représentants parents >>`
- Décision RT : ☐ Accepté ☐ Mesures supplémentaires ☐ Refusé
- Date de révision : `<< +3 ans ou évolution majeure >>`

> Liens : [PIA_AIPD](../PIA_AIPD.md) · [CHARTE_DONNEES](../CHARTE_DONNEES.md) · [ARTCI](../ARTCI.md)
