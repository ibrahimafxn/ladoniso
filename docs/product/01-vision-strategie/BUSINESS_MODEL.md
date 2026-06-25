---
id: BUSINESS_MODEL
titre: Business Model Donisô (Lean Canvas + BMC)
version: 1.0
date: 2026-05-29
horizon: 2026-2030
owner: PO + Sponsor + COPIL
référentiels: [Lean Canvas (Maurya), Business Model Canvas (Osterwalder)]
---

# 💰 Business Model Donisô

> Modèle économique pérenne post-pilote. À valider avec Sponsor et COPIL.

## 1. Contexte

Donisô est un projet d'**intérêt public éducatif** porté par le MENET-FP. Plusieurs modèles économiques sont possibles, qui ne sont pas mutuellement exclusifs :

1. **Service public** (financement État, gratuit utilisateurs)
2. **Financement par les écoles** (abonnement par école)
3. **Freemium** (gratuit base, premium fonctionnalités)
4. **Mixte** (combinaison)

Le choix final est une **décision Sponsor + COPIL**, à acter avant R2.0 (extension 10 DREN).

## 2. Lean Canvas (Maurya)

### 2.1 Problème
- Suivi scolaire fragmenté entre parents, école et ministère.
- Communication parent-école inefficace (paper-based ou WhatsApp non structuré).
- Pilotage école sans données fiables.
- Remontée statistiques nationales lente (semaines/mois).
- Pas d'outil adapté CI (3G, illettrisme, mobile-first).

### 2.2 Segments de clientèle
- **Utilisateurs finaux** : parents, enseignants, élèves, direction
- **Acheteurs / payeurs potentiels** : MENET-FP, DREN, écoles, parents (premium)
- **Influenceurs / décideurs** : Cabinet ministre, ARTCI, DPS, DECO

### 2.3 Proposition de valeur unique
> **Le premier ENT scolaire souverain ivoirien, conçu pour le contexte africain, qui connecte parents, écoles et ministère en temps réel autour d'indicateurs fiables et de communications mobiles efficaces.**

### 2.4 Solution (top 3)
1. **App mobile parent** : suivi temps réel + alertes
2. **App enseignant** : gain de temps quotidien
3. **Tableau de bord national** : pilotage temps réel ministère

### 2.5 Canaux
- **Top-down** : Sponsor → DREN → écoles
- **Bottom-up** : adoption pilote → recommandations
- **Communication** : presse, radio, réseaux sociaux, communauté

### 2.6 Flux de revenus (à valider — voir §3)
- Subvention État
- Abonnement par école (post-pilote)
- Marketplace de modules (R2.5+)
- Services pro (intégration, formation pour grands clients)
- Données anonymisées (pas envisagé éthique)

### 2.7 Structure de coûts (cf. §4)
- Développement (équipe)
- Infrastructure (hébergement souverain)
- Opération (SMS, push, support)
- Conformité (audit, ARTCI)
- Accompagnement (formation, déploiement)

### 2.8 Indicateurs clés (cf. [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md))
- NSM : Élèves actifs hebdo
- Adoption parents
- NPS
- Coût marginal par école

### 2.9 Avantage concurrentiel (Unfair advantage)
- Sponsor MENET-FP (positionnement institutionnel)
- Souveraineté CI (politique + technique)
- Conformité ARTCI exemplaire
- Adaptation contexte CI (UX, langues, Mobile Money)

## 3. Modèles économiques candidats

### 3.1 Modèle A — Service public 100% gratuit

```
┌─────────────────────────────────────────────────┐
│  MENET-FP / État                                │
│         │ (subvention totale)                   │
│         ▼                                       │
│  Donisô                                         │
│         │ (gratuit)                             │
│         ▼                                       │
│  Écoles + Parents + Enseignants                 │
└─────────────────────────────────────────────────┘
```

**✅ Avantages**
- Inclusion totale (0 barrière financière)
- Adoption maximale possible
- Alignement mission service public

**❌ Inconvénients**
- Dépendance budget État (politique, gouvernement)
- Pas d'incitation efficacité opérationnelle
- Risque sous-financement → dégradation qualité

**Coût annuel estimé pour État** (R3.0, 500 écoles, 1M élèves) : ~500 M FCFA / an (≈ 760 K€).

### 3.2 Modèle B — Abonnement par école (paid by school or ministry)

```
┌─────────────────────────────────────────────────┐
│  MENET-FP (subvention partielle ~50%)           │
│  Écoles privées (cotisation)                    │
│  Écoles publiques (budget DREN)                 │
│         │                                       │
│         ▼                                       │
│  Donisô                                         │
│         │ (gratuit pour utilisateurs finaux)    │
│         ▼                                       │
│  Parents + Enseignants + Élèves                 │
└─────────────────────────────────────────────────┘
```

**Tarification candidate** :
- Petite école (< 200 élèves) : 100 000 FCFA / an (152 €)
- Moyenne (200-500) : 250 000 FCFA / an (380 €)
- Grande (> 500) : 500 000 FCFA / an (762 €)

**Revenus estimés** (R3.0, 500 écoles) :
- Moyenne pondérée : 200 000 FCFA / école = **100 M FCFA / an** (152 K€)

**✅ Avantages**
- Modèle pérenne
- Implication financière des bénéficiaires
- Possible discrimination prix selon taille

**❌ Inconvénients**
- Barrière financière écoles défavorisées (rural)
- Mécanismes de cotisation complexes
- Risque exclusion sociale

### 3.3 Modèle C — Freemium

```
Niveau Free (toutes écoles publiques)
  - Présences + bulletins + communication base
  - Notifications limitées
  - Tableau de bord direction simplifié

Niveau Premium (sur souscription)
  - Carnet compétences avancé
  - Tableau de bord avancé + IA
  - Stockage photos étendu
  - Support prioritaire
```

**Tarification candidate** :
- Premium école : 30 000 FCFA / mois (45 €/mois)
- Premium parent (option) : 1 500 FCFA / mois (2,30 €/mois)

**❌ Inconvénients majeurs pour Donisô**
- Risque éthique : créer une école à 2 vitesses
- Difficile politiquement (équité service public)
- → **DÉCONSEILLÉ** pour Donisô (incompatible mission éducative)

### 3.4 Modèle D — Mixte (recommandé)

```
┌────────────────────────────────────────────────┐
│  État (subvention base)             50-60%    │
│  Cotisation écoles (proportionnelle)  25-30%   │
│  Services pro (formation, conseil)    10-15%   │
│  Partenaires (intégrateurs)            5-10%   │
└────────────────────────────────────────────────┘
              │
              ▼
      Donisô (gratuit utilisateurs finaux)
```

**Principes** :
- Service de base **gratuit pour tous les utilisateurs finaux** (parents, enseignants, élèves)
- Écoles publiques : cotisation symbolique (10 000 - 50 000 FCFA / an)
- Écoles privées : cotisation pleine (proportionnelle taille)
- Services premium pour grandes structures (DREN, intégrateurs)
- Solidarité entre établissements

**✅ Avantages**
- Pérennité financière
- Équité préservée (gratuit utilisateurs finaux)
- Implication écoles
- Soutien État garanti
- Diversification revenus

**❌ Inconvénients**
- Complexité administrative
- Négociation tarifs par segment

**→ MODÈLE RECOMMANDÉ pour Donisô (à valider Sponsor)**.

## 4. Structure de coûts détaillée

### 4.1 Coûts de développement (CAPEX initial)

| Poste | R1.0 (2026) | R2.0 (2027) | R3.0 (2028) |
|-------|------------|------------|------------|
| Équipe (5-10 ETP × salaires CI) | 80 M FCFA | 150 M FCFA | 200 M FCFA |
| Infrastructure setup | 20 M FCFA | 30 M FCFA | 50 M FCFA |
| Conformité (audit, ARTCI) | 10 M FCFA | 15 M FCFA | 20 M FCFA |
| Design UX + recherche | 15 M FCFA | 10 M FCFA | 10 M FCFA |
| **Total CAPEX** | **125 M FCFA** | **205 M FCFA** | **280 M FCFA** |

### 4.2 Coûts opérationnels (OPEX annuels — R3.0)

| Poste | Coût annuel |
|-------|-------------|
| Équipe maintenance + évolutions | 200 M FCFA |
| Hébergement souverain CI | 60 M FCFA |
| SMS (Orange, MTN, Moov) | 40 M FCFA |
| FCM/APNs (notifs) | 5 M FCFA |
| Audits annuels (sécu + ARTCI) | 20 M FCFA |
| Support utilisateurs (helpdesk) | 50 M FCFA |
| Communication / marketing | 25 M FCFA |
| Frais administratifs | 30 M FCFA |
| Provisions / réserves | 30 M FCFA |
| **Total OPEX R3.0** | **460 M FCFA / an** |

### 4.3 Coût marginal par école (R3.0)

```
OPEX 460 M / 500 écoles = ~920 000 FCFA / école / an
```

À comparer aux revenus modèle mixte :
- 60% État × 460 M = 276 M → ~552 000 FCFA / école
- 25% écoles × 460 M = 115 M → ~230 000 FCFA / école
- 15% services pro = 69 M

→ **Équilibre atteignable** sous modèle mixte.

## 5. Business Model Canvas (Osterwalder)

```
┌──────────────┬──────────────────┬──────────────┬─────────────────┬──────────────┐
│ Partenaires  │ Activités clés   │ Proposition  │ Relation        │ Segments     │
│              │                  │ de valeur    │ client          │ client       │
│ - MENET-FP   │ - Dev produit    │              │                 │              │
│ - DREN/IEPP  │ - Hébergement    │ ENT scolaire │ - Auto-service  │ - Parents    │
│ - DECO       │ - Support N1-N3  │ souverain CI │ - Référents     │ - Enseignants│
│ - ARTCI      │ - Formation      │ qui connecte │ - Communauté    │ - Direction  │
│ - Hébergeurs │ - Conformité     │ parents,     │ - Helpdesk      │ - DREN/IEPP  │
│ - SMS opér.  │ - Communication  │ écoles et    │                 │ - Ministère  │
│ - Mobile     ├──────────────────┤ ministère    ├─────────────────┤ - DISI       │
│   Money      │ Ressources clés  │ temps réel   │ Canaux          │              │
│ - Intégrat.  │                  │              │                 │              │
│              │ - Équipe         │              │ - Top-down      │              │
│              │ - Infra          │              │ - Bottom-up     │              │
│              │ - Données        │              │ - Communauté    │              │
│              │ - Sponsor        │              │ - Référents     │              │
│              │ - Marque         │              │ - Médias        │              │
├──────────────┴──────────────────┼──────────────┴─────────────────┴──────────────┤
│ Structure de coûts              │ Sources de revenus                            │
│                                 │                                               │
│ - Salaires équipe (60%)         │ - Subvention État (50-60%)                    │
│ - Infrastructure (15%)          │ - Cotisation écoles (25-30%)                  │
│ - SMS/notifs (10%)              │ - Services pro (10-15%)                       │
│ - Support (10%)                 │ - Partenaires intégrateurs (5-10%)            │
│ - Conformité (5%)               │                                               │
└─────────────────────────────────┴───────────────────────────────────────────────┘
```

## 6. Métriques financières clés (KPI)

| KPI | Définition | Cible 2030 |
|-----|-----------|-----------|
| **CAC** (Customer Acquisition Cost) | Coût d'acquisition par école | < 200 000 FCFA |
| **LTV** (Lifetime Value) | Valeur d'une école sur 5 ans | > 1 M FCFA |
| **LTV/CAC** | Ratio rentabilité | > 5 |
| **Coût marginal par école** | OPEX / nb écoles | < 1 M FCFA/an |
| **Taux de rétention école** | Renouvellement annuel | > 90% |
| **NPS direction** | Promoteurs - détracteurs | > +50 |
| **Marge brute** | (Revenus - coûts directs) / Revenus | > 30% |

## 7. Open-source ou propriétaire ?

### 7.1 Option A — Propriétaire
- ✅ Contrôle total
- ✅ Modèle économique simple
- ❌ Pas de communauté contribution
- ❌ Risque "boîte noire" perçu par MENET

### 7.2 Option B — Open-source (recommandé)
- ✅ Aligné mission service public
- ✅ Communauté possible (Afrique francophone)
- ✅ Transparence renforce confiance ARTCI
- ✅ Auditabilité publique
- ❌ Risque réutilisation gratuite par concurrents
- ❌ Modèle économique sur services (formation, hébergement, support) plutôt que licence

**→ RECOMMANDATION : Open-source (licence type AGPL ou EUPL)** avec modèle économique sur **services managés** et **support pro**.

## 8. Plan de viabilité financière

### 8.1 Phase pilote (2026)
- 100% subvention sponsor + financements externes
- Pas de revenus
- Objectif : prouver la valeur

### 8.2 Phase extension (2027-2028)
- Co-financement État + écoles volontaires (R1.5 → R2.0)
- Premiers contrats DREN
- Objectif : couverture 50% OPEX

### 8.3 Phase scaling (2028-2030)
- Modèle mixte établi
- 50-60% État + 25-30% écoles + 10-15% services
- Objectif : équilibre financier

### 8.4 Phase pérennité (2030+)
- Diversification (partenaires, marketplace)
- Extension régionale possible (Afrique de l'Ouest)
- Objectif : autofinancement complet + investissement R&D

## 9. Décisions à acter (Sponsor + COPIL)

| # | Décision | Échéance | Owner |
|---|---------|----------|-------|
| 1 | Modèle économique cible (A/B/C/D) | T3 2026 | COPIL |
| 2 | Open-source ou propriétaire | T3 2026 | COPIL |
| 3 | Statut juridique de Donisô (association ? SAS ? GIE MENET ?) | T4 2026 | Sponsor |
| 4 | Tarification cotisation écoles (R1.5+) | T1 2027 | Sponsor + COPIL |
| 5 | Stratégie commerciale (équipe dédiée ?) | T2 2027 | Sponsor |
| 6 | Politique données anonymisées (réutilisation ?) | T1 2027 | DPO + Sponsor |
| 7 | Extension Afrique de l'Ouest (post-2030) | 2029 | COPIL |

## 10. Liens

- [VISION_PRODUIT](VISION_PRODUIT.md)
- [STRATEGIE_PRODUIT](STRATEGIE_PRODUIT.md)
- [BENCHMARK_CONCURRENCE](BENCHMARK_CONCURRENCE.md)
- [CHARTE_PROJET](../00-pilotage-projet/CHARTE_PROJET.md)
- [STAKEHOLDERS](../00-pilotage-projet/STAKEHOLDERS.md)
- [REGISTRE_DECISIONS](../00-pilotage-projet/REGISTRE_DECISIONS.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
