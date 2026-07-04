---
id: STK-001
titre: Cartographie des parties prenantes
version: 1.0
date: 2026-05-27
---

# 🤝 Cartographie des parties prenantes

## 1. Matrice Influence × Intérêt (Mendelow)

```
              FAIBLE INTÉRÊT          ÉLEVÉ INTÉRÊT
ÉLEVÉE   ┌─────────────────────┬─────────────────────┐
INFLU.   │   GARDER SATISFAIT  │   GÉRER DE PRÈS     │
         │   • ARTCI            │   • MENET-FP        │
         │   • Hébergeur souv.  │   • DISI            │
         │                      │   • Sponsor         │
         ├─────────────────────┼─────────────────────┤
FAIBLE   │   SURVEILLER        │   TENIR INFORMÉ     │
INFLU.   │   • Concurrents      │   • Directions      │
         │   • Médias           │   • DREN/IEPP       │
         │                      │   • Enseignants     │
         │                      │   • Parents         │
         └─────────────────────┴─────────────────────┘
```

## 2. Fiches détaillées

### 🔴 GÉRER DE PRÈS

#### MENET-FP (Sponsor)
- **Représentants** : Ministre, Cabinet, DGPE, DPS.
- **Attentes** : pilotage national, indicateurs, conformité, image politique.
- **Communication** : COPIL mensuel, note de synthèse trimestrielle.
- **Canal** : email officiel + COPIL.
- **Owner relation** : CdP + Sponsor délégué.

#### DISI (Direction Informatique MENET)
- **Représentants** : Directeur DISI, équipe interop SIGE.
- **Attentes** : interopérabilité SIGE, audit sécurité, qualité des données remontées.
- **Communication** : ateliers techniques bi-mensuels, démos d'intégration.
- **Canal** : ateliers + email + accès environnement de test.
- **Owner relation** : LD + CdP.

#### ARTCI
- **Représentants** : Direction protection des données personnelles.
- **Attentes** : conformité loi 2013-450, AIPD, déclaration des traitements.
- **Communication** : déclaration formelle, audits ponctuels.
- **Canal** : courrier officiel, portail ARTCI.
- **Owner relation** : DPO.

### 🟠 GARDER SATISFAIT

#### Hébergeur souverain CI (à contractualiser)
- **Attentes** : engagement de service (SLA), respect SLO 99.5%.
- **Canal** : contrat + supervision technique.
- **Owner relation** : OPS + CdP.

### 🟠 TENIR INFORMÉ

#### Directions d'écoles (utilisateurs clés)
- **Attentes** : outil de pilotage, gain de temps administratif, qualité des données.
- **Communication** : newsletter mensuelle, sessions de formation, ambassadeurs.
- **Canal** : email + sessions présentielles + dashboard direction.
- **Owner relation** : CdP + PO.

#### DREN / IEPP (Inspections régionales)
- **Attentes** : vue consolidée régionale, agrégation rapports.
- **Communication** : démos régionales trimestrielles, dashboard DREN.
- **Canal** : ateliers + dashboard.
- **Owner relation** : PO + Sponsor délégué.

#### Enseignants
- **Attentes** : appel rapide, journal de vie facile, communication parents fluide.
- **Communication** : tutoriels vidéo, FAQ, support N1.
- **Canal** : in-app + email + WhatsApp groupe école.
- **Owner relation** : UX + PO.

#### Parents
- **Attentes** : suivi enfant, transparence, notifications fiables, confidentialité.
- **Communication** : onboarding in-app, FAQ, newsletter mensuelle école.
- **Canal** : in-app + email + SMS.
- **Owner relation** : UX + PO.

### 🟢 SURVEILLER

#### Concurrents (Eduka, Skolengo, Esidoc, solutions locales)
- **Attentes** : aucune (acteurs externes).
- **Communication** : veille concurrentielle trimestrielle.
- **Canal** : benchmark interne.
- **Owner relation** : PO.

## 3. Plan d'engagement

Voir [PLAN_COMMUNICATION.md](PLAN_COMMUNICATION.md) pour les fréquences, canaux et messages détaillés.

## 4. Risques liés aux parties prenantes

- R-001 (ARTCI) → cf. [REGISTRE_RISQUES.md](REGISTRE_RISQUES.md).
- R-003 (enseignants) → idem.
- R-004 (DISI) → idem.
- R-015 (financement bailleurs) → idem.
