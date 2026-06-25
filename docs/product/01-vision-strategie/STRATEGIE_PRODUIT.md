---
id: STRATEGIE_PRODUIT
titre: Stratégie produit Donisô
version: 1.0
date: 2026-05-29
horizon: 2026-2030
owner: PO + Sponsor
référentiels: [Wardley Map, BCG Matrix, Crossing the Chasm (Moore), Product-Market Fit (Rachleff)]
---

# 🎯 Stratégie produit Donisô

> Document stratégique encadrant les décisions PO/Sponsor : positionnement, segmentation, modèle de croissance, avantages compétitifs.

## 1. Positionnement

### 1.1 Énoncé de positionnement (Moore)

> **Pour** les ministères de l'Éducation, les directions d'école et les familles ivoiriennes,
> **qui** manquent d'un système numérique unifié pour suivre la vie scolaire au quotidien,
> **Donisô** est un Espace Numérique de Travail souverain
> **qui** connecte parents, enseignants, direction et ministère en temps réel autour d'indicateurs fiables et de communications mobiles efficaces.
> **Contrairement à** des outils étrangers fragmentés (Pronote, Klassroom, Edmodo) ou des solutions papier hétérogènes,
> **notre produit** est conçu pour le contexte ivoirien (3G, mobile-first, illettrisme partiel, multi-langues, souveraineté, intégration ministérielle).

### 1.2 Catégorie produit
- **Catégorie** : ENT (Espace Numérique de Travail) scolaire multi-tenant.
- **Sous-catégorie** : Souverain africain / mobile-first / institutionnel.
- **Nouveauté** : 1er ENT conçu pour le contexte CI (et africain) qui couvre **tous les niveaux** (préscolaire → lycée) et **tous les acteurs** (parent → ministère) dans un même produit.

## 2. Segmentation & ciblage

### 2.1 Marchés cibles (TAM/SAM/SOM)

| Niveau | Définition | Volume estimé |
|--------|-----------|---------------|
| **TAM** (Total Addressable Market) | Tous les ENT scolaires d'Afrique francophone | ~140 M élèves |
| **SAM** (Serviceable Available Market) | ENT primaire + secondaire CI | ~5 M élèves CI |
| **SOM** (Serviceable Obtainable Market 2030) | Donisô R3.0 | ~1 M élèves CI |

### 2.2 Segments prioritaires (Crossing the Chasm)

| Phase | Segment | Caractéristiques | Priorité |
|-------|---------|------------------|----------|
| **Innovators** (R1.0) | École pilote Yamoussoukro + cabinet MENET | Volontaires, tolèrent les bugs, motivés impact | 🔴 |
| **Early Adopters** (R1.5) | 3 écoles supplémentaires + IEPP volontaires | Cherchent un avantage différenciant | 🟠 |
| **Early Majority** (R2.0-R2.5) | 10 DREN + 50 écoles | Adoptent quand le produit est éprouvé | 🟢 |
| **Late Majority** (R3.0+) | 500+ écoles + ministère officiel | Adoptent quand c'est la norme | 🟢 |
| **Laggards** (post-R3) | Écoles très rurales / hostiles numérique | Adoptent quand contraintes | ⚪ |

### 2.3 Personas prioritaires (cf. [INDEX personas](../03-personas-parcours/INDEX.md))

Priorisation produit centrée sur :
1. **P1 Parent (Aminata)** — mobile-first, illettrisme partiel
2. **P2 Enseignant (Kouamé)** — gain de temps quotidien
3. **P3 Direction (Adama)** — pilotage école
4. **P7 Cabinet ministère** — légitimation politique

P4 ATSEM, P5 Élève, P6 IEPP, P8 DISI = importants mais servis par les flux principaux.

## 3. Proposition de valeur

### 3.1 Valeur par persona

| Persona | Valeur cœur | Métrique de succès |
|---------|-------------|---------------------|
| Parent | "Je sais où est mon enfant et comment il va, sans payer de data" | Délai d'info < 30s, < 50 Mo/mois |
| Enseignant | "Je passe moins de temps en admin, plus avec mes élèves" | Temps appel < 5 min |
| Direction | "Je pilote mon école en temps réel, pas avec des rapports périmés" | Tableau de bord à jour < 24h |
| IEPP / DREN | "Je consolide en 30 minutes ce qui prenait 2 semaines" | Délai consolidation /20× |
| Cabinet | "J'ai des chiffres fiables et temps réel sur l'éducation nationale" | Délai info /×100 |

### 3.2 Hypothèses de valeur à valider (pilote)

| Hypothèse | Cible mesure | Validation |
|-----------|--------------|-----------|
| Les parents IVOIRIENS adoptent une app scolaire | Adoption ≥ 70% à J+90 | Pilote Yamoussoukro |
| Le gain de temps enseignant est réel | -10 min/jour vs avant | Mesure pré/post |
| Le tableau de bord change le pilotage direction | NPS direction ≥ +50 | Enquête trim. |
| Le ministère utilise vraiment les données | ≥ 5 sessions cabinet/sem | Analytics |

## 4. Avantages compétitifs (positionnement défensible)

### 4.1 Moats (douves stratégiques)

| Moat | Force | Difficulté à copier |
|------|-------|---------------------|
| **Souveraineté CI** (hébergement, ARTCI) | 🔴 Très forte | Très difficile (politique + infra) |
| **Intégration SIGE/DECO** (contrats officiels) | 🔴 Très forte | Très difficile (institutionnel) |
| **Adaptation contexte CI** (3G, illettrisme, mobile, Mobile Money) | 🟠 Forte | Possible mais coûteux |
| **Multi-tenant + RBAC 11 rôles** | 🟢 Standard | Possible (mais complexe à bien faire) |
| **Sponsor MENET-FP** | 🔴 Très forte | Très difficile à reproduire |
| **Données accumulées** (à terme) | 🟠 Forte | Croît avec l'usage |
| **Communauté + référents** (à terme) | 🟢 Standard | Réplicable |

### 4.2 Risques compétitifs

| Concurrent potentiel | Menace | Mitigation |
|---------------------|--------|-----------|
| Google Classroom (gratuit) | Pénétration massive | Souveraineté + spécificité CI |
| ENT français étendus à CI | Politique + tech | Sponsor MENET en first |
| Startup africaine concurrente | Agilité | Vitesse exécution + officialisation |
| Pivot vers Microsoft Teams Education | Gratuit + Microsoft | Souveraineté + données scolaires |
| Vendeur SIGE classique avec extension | Présence historique | Co-construction MENET |

## 5. Modèle de croissance

### 5.1 Phase 1 — Validation (2026-2027 : R1.0 → R1.5)
- **Objectif** : prouver la valeur sur 1 école pilote puis 3 écoles.
- **Stratégie** : top-down (sponsor MENET) + adoption directe école pilote.
- **Métrique clé** : NPS pilote ≥ +30, validation officielle MENET.
- **Investissement** : intensif sur produit + UX + accompagnement.

### 5.2 Phase 2 — Expansion (2027-2028 : R2.0 → R2.5)
- **Objectif** : déploiement 10 DREN volontaires, industrialisation.
- **Stratégie** : top-down ministère + bottom-up DREN volontaires.
- **Métrique clé** : 50+ écoles actives, coût marginal maîtrisé.
- **Investissement** : industrialisation, formation, support.

### 5.3 Phase 3 — Domination (2028-2030 : R3.0)
- **Objectif** : devenir l'ENT national CI.
- **Stratégie** : officialisation politique + extension Afrique de l'Ouest possible.
- **Métrique clé** : 500+ écoles, statut "ENT officiel CI".
- **Investissement** : performance, scaling, gouvernance.

### 5.4 Vision 2030+ (optionnelle)
- Extension Afrique de l'Ouest (Sénégal, Burkina, Mali, Togo, Bénin) en SaaS souverain par pays.
- Plateforme partenaires (intégrateurs locaux).
- Marketplace de modules.

## 6. Wardley Map (composantes par maturité)

```
Valeur ↑
         │  ┌─────────────────────────────────────┐
         │  │ NSM Élèves actifs hebdomadaires    │
         │  └────────────────┬────────────────────┘
         │                   │
Visible  │  ┌────────────┐ ┌─▼──────────┐ ┌──────────────┐
         │  │ App parent │ │ Dashboard  │ │ App        │
         │  │  mobile    │ │ ministère  │ │ enseignant │
         │  └──────┬─────┘ └─────┬──────┘ └─────┬──────┘
         │         │             │              │
         │  ┌──────▼─────────────▼──────────────▼─────┐
         │  │  API NestJS + RBAC + TenantGuard       │
         │  └────────────────┬───────────────────────┘
         │                   │
Caché    │  ┌────────────┐ ┌─▼──────────┐ ┌──────────┐
         │  │ MongoDB    │ │ Notifs FCM/│ │ MinIO    │
         │  │ multi-tnt  │ │ SMS         │ │ photos   │
         │  └────────────┘ └────────────┘ └──────────┘
         │
Plateforme└──────────────────────────────────────────→
         Genesis → Custom → Product → Commodity
                   (innover)   (industrialiser)  (acheter)
```

### Implications stratégiques (Wardley)
- **Genesis / Custom** : Multi-tenant + RBAC + intégration SIGE → notre **différenciation R&D**.
- **Product** : API, dashboard, mobile → industrialiser (vélocité d'équipe).
- **Commodity** : SMS, FCM, hébergement → acheter (ne pas réinventer).

## 7. Roadmap stratégique macro

| Année | Focus | Objectif clé |
|-------|-------|--------------|
| 2026 | **Build & Pilote** | R1.0 sur école pilote + récépissé ARTCI |
| 2027 | **Validate & Extend** | R1.5 (4 écoles) + R2.0 (10 DREN + API SIGE live) |
| 2028 | **Scale & Industrialize** | R2.5 → R3.0 (50 → 500 écoles) |
| 2029 | **Dominate & Open** | Officialisation ENT national CI + plateforme partenaires |
| 2030 | **Expand** | Extension Afrique de l'Ouest (optionnel) |

## 8. Décisions stratégiques structurantes

### 8.1 Décisions actées (ADRs)
- Souveraineté CI (ADR-001, ADR-004)
- Stack NestJS + Angular (ADR-002)
- Auth JWT natif (ADR-003)
- Mobile Capacitor (R1.5+) (ADR-005)
- Offline-first (ADR-006)
- ML séparé Python (ADR-007)
- API SIGE versionnée (ADR-008)

### 8.2 Décisions à prendre (Sponsor)
- Modèle économique pérenne post-pilote (cf. [BUSINESS_MODEL](BUSINESS_MODEL.md))
- Open-source ou propriétaire ?
- Stratégie d'officialisation MENET (timing, contractualisation)
- Extension Afrique de l'Ouest (post-R3.0)

## 9. KPI stratégiques

| KPI | 2026 | 2027 | 2028 | 2030 |
|-----|------|------|------|------|
| Écoles actives | 1 | 13 (R1.5+R2.0) | 50-500 (R2.5-R3.0) | 1000+ (CI) ou 5000 (étendu) |
| Élèves actifs hebdo | 400 | 50 000 | 250 000 | 1 M+ |
| Parents adoptants | 400 | 30 000 | 200 000 | 800 000+ |
| API SIGE — appels DPS | 0 | 1 000 / mois | 10 000 / mois | 100 000+ / mois |
| NPS | +30 | +40 | +50 | +60 |
| Statut officiel MENET | En cours | Confirmé pilote | Reconnu | Standard national |

## 10. Risques stratégiques

| Risque | Probabilité | Impact | Mitigation |
|--------|-------------|--------|-----------|
| Changement de gouvernement (politique) | 3 | 5 | Sponsor cabinet permanent + co-construction administration |
| Refus officialisation MENET | 2 | 5 | Pilote convaincant + IEPP/DREN alliés |
| Concurrence Google/Microsoft offre gratuite | 4 | 4 | Souveraineté + spécificité CI |
| Échec adoption parents | 3 | 5 | Investir UX + accompagnement + audio |
| Coût opération sous-évalué | 3 | 4 | Suivi EVM rigoureux |
| ARTCI ne donne pas récépissé | 2 | 5 | Dépôt anticipé + AIPD solides |

## 11. Liens

- [VISION_PRODUIT](VISION_PRODUIT.md)
- [OKR_2026](OKR_2026.md)
- [BUSINESS_MODEL](BUSINESS_MODEL.md)
- [BENCHMARK_CONCURRENCE](BENCHMARK_CONCURRENCE.md)
- [ROADMAP_2026](../05-roadmap/ROADMAP_2026.md)
- [RELEASE_PLAN](../05-roadmap/RELEASE_PLAN.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [REGISTRE_RISQUES](../00-pilotage-projet/REGISTRE_RISQUES.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
