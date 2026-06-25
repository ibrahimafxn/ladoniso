---
id: ROADMAP_2027
titre: Roadmap Donisô 2027 — De R1.5 à R2.0
version: 1.0
date: 2026-05-29
owner: PO + Sponsor
horizon: 2027 (calendaire)
référentiel: Now/Next/Later + OKR cascadé
---

# 🗺️ Roadmap 2027 — De R1.5 à R2.0

> Suite de [ROADMAP_2026](ROADMAP_2026.md). Vue narrative de l'année 2027, axée sur l'**extension** et **l'industrialisation pré-nationale**.

## 1. Vision 2027 en une phrase

> **2027 = l'année où Donisô passe de pilote (1 école) à preuve à l'échelle d'une région (10 DREN volontaires) avec un produit industrialisé.**

## 2. Contexte d'entrée (fin 2026)

Hypothèses (à valider à fin 2026 — M5 bilan pilote) :
- ✅ R1.0 stable en production école Yamoussoukro
- ✅ Récépissé ARTCI obtenu
- ✅ Adoption ≥ 70% parents pilote
- ✅ SUS ≥ 70, NPS ≥ +30
- ✅ Validation officielle MENET-FP du pilote
- ✅ Référent école formé, ambassadeurs identifiés

→ Décision GO R1.5 (M6) — extension 3 écoles supplémentaires.

## 3. Calendrier macro 2027

```mermaid
gantt
    title Roadmap 2027 — Donisô
    dateFormat YYYY-MM-DD
    section R1.5 — Extension
    Sélection 3 écoles      :done, e1, 2026-12-15, 4w
    Préparation R1.5        :crit, e2, after e1, 4w
    Hyper-care R1.5         :crit, e3, 2027-03-01, 4w
    Stabilisation R1.5      :e4, after e3, 8w
    section R1.5 - Modules
    Service ML (US-IA-01)   :ml1, 2027-01-15, 6w
    Capacitor Android       :ml2, 2027-01-15, 8w
    Bulletins DECO complet  :ml3, 2027-02-01, 6w
    Mobile Money            :ml4, 2027-02-01, 6w
    Validation DECO bulletins :crit, ml5, after ml3, 4w
    section R2.0 — DREN
    Préparation R2.0        :r2p, 2027-04-01, 12w
    API SIGE live           :crit, sige, 2027-05-01, 16w
    App iOS Capacitor       :ios, 2027-06-01, 10w
    Dark mode + a11y boost  :dark, 2027-06-15, 8w
    Sharding préparé        :shard, 2027-07-01, 6w
    Audit Pen Test annuel   :crit, audit, 2027-08-15, 4w
    Lancement R2.0 10 DREN  :crit, launch20, 2027-09-30, 1w
    Hyper-care R2.0         :crit, hc20, after launch20, 6w
    section Communication
    Communiqué public R1.5  :2027-04-01, 1d
    Communiqué public R2.0  :2027-10-01, 1d
    section Bilan
    Bilan annuel 2027       :crit, 2027-12-15, 2w
```

## 4. Now / Next / Later (vue agile)

### 🟢 NOW (Q1 2027 — R1.5)
- Hyper-care R1.5 sur 4 écoles
- Service ML léger (US-IA-01 absences anormales)
- App Android Capacitor
- Bulletins DECO complets (validation officielle DECO)
- Paiements Mobile Money (Wave, Orange, MTN)
- T-008 (santé PAI) — activation conditionnée AIPD validée

### 🟡 NEXT (Q2-Q3 2027 — R2.0)
- API SIGE v1 live (consommée par ≥ 1 système DPS)
- App iOS Capacitor (Apple App Store)
- Dark mode + mode lecture simple
- Audio i18n langues vernaculaires (dioula, baoulé)
- Sharding MongoDB préparé
- Détection décrochage scolaire (US-IA-02)
- 10 DREN volontaires déployées

### ⚪ LATER (Q4 2027 — pré-R2.5)
- Bilan annuel et orientation 2028
- Préparation R2.5 industrialisation (50+ écoles)
- Marketplace de modules envisagée
- Auto-onboarding école

## 5. R1.5 — Extension 3 écoles (Q1 2027)

### 5.1 Objectif principal
**Démontrer que Donisô fonctionne au-delà du pilote**, sur 4 écoles totales avec hétérogénéité (taille, géographie, cycle).

### 5.2 Périmètre fonctionnel ajouté

#### App Android native (Capacitor)
- Wrapper Capacitor sur la base Angular PWA
- Publication Play Store (compte développeur Google anticipé Q4 2026)
- Plugins natifs : FCM, scanner QR caméra native, biométrie (option), secure storage
- Cible adoption : 50%+ utilisateurs parents préfèrent l'app native vs PWA

#### Détection absences anormales (US-IA-01)
- Service ML séparé (Python + FastAPI — cf. [ADR-007](../06-conception/adr/ADR-007-service-ml-separe.md))
- Modèle simple (seuil + saisonnalité + features de présence)
- Génération d'alertes "suggérées" pour direction + IEPP
- Humain dans la boucle obligatoire (cf. RGPD art. 22)
- Métrique cible : < 15% faux positifs

#### Bulletins DECO complets
- Validation officielle DECO (M7)
- Format conforme arrêté DECO (cf. [DECO_MENA](../10-conformite/DECO_MENA.md))
- Génération PDF + QR code authenticité
- Workflow validation conseil de classe

#### Paiements Mobile Money
- Wave, Orange Money, MTN Money
- Cas d'usage : scolarité, cantine
- Réconciliation quotidienne avec opérateurs
- Reçus PDF automatiques

#### Données santé PAI (T-008)
- Activation conditionnée à validation AIPD-008 + ARTCI
- Accès strict (médecin scolaire, direction, ATSEM)
- Audit log systématique
- Mesures M1-M12 (cf. [AIPD-008](../10-conformite/templates/aipd-AIPD-008-sante-pai.md))

### 5.3 Périmètre technique ajouté
- Service ML Python + FastAPI déployé
- Cluster API multi-instances (scaling horizontal)
- Redis cluster production
- Monitoring renforcé (alerts SLO)
- CI/CD mobile (build IPA / AAB)

### 5.4 Critères de sortie R1.5 (M7 — 2027-03-31)
- [ ] 4 écoles en production
- [ ] App Android publiée Play Store
- [ ] DECO valide les bulletins
- [ ] AIPD-008 validée (si activation T-008)
- [ ] Tests intrusion externe annuels OK
- [ ] Service ML en production
- [ ] NPS stable ou en hausse

### 5.5 Risques R1.5
| Risque | P | I | Mitigation |
|--------|---|---|-----------|
| Refus officiel DECO bulletins | 2 | 5 | Co-construction continue avec pédagogue DECO depuis 2026 |
| Adoption Capacitor faible | 2 | 3 | PWA reste opérationnelle (fallback) |
| Bug T-008 (santé) | 1 | 5 | Mesures M1-M12 + audit + procédure |
| Coûts SMS explosent (4 écoles) | 3 | 3 | Multi-opérateur + quota école |
| Tests intrusion révèlent faille | 2 | 5 | Hotfix < 48h + revue avec auditeur |

## 6. R2.0 — Extension 10 DREN (Q3 2027)

### 6.1 Objectif principal
**Élargir Donisô à 10 DREN volontaires** et **mettre en service l'API SIGE en production** (interopérabilité MENET-FP).

### 6.2 Périmètre fonctionnel ajouté

#### API SIGE v1 production (cf. [ADR-008](../06-conception/adr/ADR-008-versionning-api-sige.md))
- OpenAPI 3.0 figé v1
- OAuth2 client_credentials
- Documentation Swagger publique
- Rate-limiting par clé API
- Premier consommateur DPS opérationnel

#### App iOS Capacitor
- Compte développeur Apple anticipé Q1 2027
- Validation App Store (cycle 1-2 semaines)
- Plugins iOS natifs (APNs, caméra, biométrie iOS)

#### Dark mode + mode lecture simple
- Tokens Design System dupliqués (cf. [DESIGN_SYSTEM §7](../07-design-ux/DESIGN_SYSTEM.md))
- Mode "lecture simple" pour accessibilité cognitive
- Respect `prefers-color-scheme`

#### Audio i18n langues vernaculaires
- Messages clés enregistrés en dioula et baoulé
- Inclusion parents illettrés
- TTS optionnel

#### Détection décrochage scolaire (US-IA-02)
- Modèle ML plus avancé (gradient boosting sur historique)
- Suivi multi-trimestres
- Alertes IEPP + DREN

### 6.3 Périmètre technique ajouté
- Sharding MongoDB préparé (post-1000 écoles)
- CDN local CI si fournisseur disponible
- Scaling horizontal testé à 5 000 RPS (load test)
- Audit annuel ARTCI passé

### 6.4 Critères de sortie R2.0 (M8 — 2027-09-30)
- [ ] 10 DREN en production
- [ ] API SIGE consommée par ≥ 1 système DPS officiel
- [ ] App iOS publiée App Store
- [ ] Validation MENET-FP extension
- [ ] Load testing 5 000 RPS OK
- [ ] Audit ARTCI annuel passé
- [ ] Conformité confirmée par audit tiers

### 6.5 Risques R2.0
| Risque | P | I | Mitigation |
|--------|---|---|-----------|
| Spec DPS pas finalisée | 3 | 4 | Stub côté Donisô + relance Sponsor + comité DPS-Donisô trimestriel |
| Refus App Store iOS | 1 | 3 | Conformité guidelines vérifiée en amont |
| Coût infra 10 DREN sous-évalué | 3 | 4 | Monitoring continu + provision budget |
| Adoption DREN faible | 3 | 4 | Identification champions par DREN + accompagnement |

## 7. KPI cibles 2027

| KPI | Fin 2026 | Mi-2027 (R1.5) | Fin 2027 (R2.0) |
|-----|---------|----------------|------------------|
| Écoles actives | 1 | 4 | 13 (4 + 10 DREN sample) |
| Élèves actifs hebdo | 400 | 2 000 | 50 000 |
| Parents adoptants | 280 | 1 500 | 30 000 |
| Enseignants actifs | 25 | 100 | 2 000 |
| Volume API SIGE / mois | 0 | 0 | 1 000+ |
| Uptime | 99,5% | 99,7% | 99,8% |
| SUS | 70 | 73 | 75 |
| NPS | +30 | +35 | +40 |
| Coût marginal par école | — | suivi | ~150K FCFA/an |

## 8. OKR 2027 proposés (à valider)

> Voir [OKR_2026](../01-vision-strategie/OKR_2026.md) pour le modèle. Les OKR 2027 seront finalisés Q4 2026.

### O1 — Étendre Donisô à 10 DREN sans dégradation
- KR1 : 13 écoles en production fin 2027
- KR2 : SUS stable ou en hausse (≥ 73 mi-2027, ≥ 75 fin 2027)
- KR3 : Aucun incident sécu critique

### O2 — Industrialiser le déploiement
- KR1 : Procédure auto-onboarding école < 1 semaine
- KR2 : Coût marginal par école < 200K FCFA/an
- KR3 : Documentation auto-onboarding publiée

### O3 — Officialiser auprès du ministère
- KR1 : API SIGE consommée officiellement par DPS
- KR2 : Bulletins reconnus DECO
- KR3 : Citation Donisô dans communication officielle MENET

### O4 — Démontrer la valeur métier
- KR1 : Réduction absentéisme mesurée > 15% sur écoles équipées
- KR2 : Étude d'impact tiers initiée
- KR3 : Communiqué public KPI métier

### O5 — Préparer R2.5 / R3.0
- KR1 : Décision modèle économique actée (Sponsor + COPIL)
- KR2 : Sharding MongoDB testé en environnement de pré-prod
- KR3 : Marketplace de modules cadrée

## 9. Communication 2027

### 9.1 Calendrier communication
- **Q1 2027** : communiqué R1.5 (4 écoles) — presse régionale
- **Q2 2027** : présentation salon Education Africa (si disponible)
- **Q3 2027** : annonce officielle MENET-FP R2.0 — presse nationale
- **Q4 2027** : bilan annuel + projection 2028

### 9.2 Cibles communication
- **Internes** : équipe, école pilote, DREN, MENET
- **Sponsors** : MENET-FP, partenaires institutionnels
- **Médias** : presse CI, agences AFP/Reuters Afrique
- **Communauté** : ambassadeurs, référents, parents pilote

## 10. Décisions clés à prendre en 2027

| Décision | Échéance | Owner |
|---------|----------|-------|
| Modèle économique pérenne (Modèle D mixte ?) | Q1 2027 | Sponsor + COPIL |
| Open-source vs propriétaire | Q1 2027 | Sponsor + COPIL |
| Statut juridique Donisô | Q2 2027 | Sponsor + Légal |
| Stratégie commerciale (équipe dédiée ?) | Q2 2027 | Sponsor |
| Politique données anonymisées | Q1 2027 | DPO + Sponsor |
| Pricing cotisation écoles | Q2 2027 | Sponsor + COPIL |

## 11. Liens

- [ROADMAP_2026](ROADMAP_2026.md)
- [RELEASE_PLAN](RELEASE_PLAN.md)
- [JALONS_LIVRABLES](JALONS_LIVRABLES.md)
- [DEPENDENCY_MAP](DEPENDENCY_MAP.md)
- [VISION_PRODUIT](../01-vision-strategie/VISION_PRODUIT.md)
- [STRATEGIE_PRODUIT](../01-vision-strategie/STRATEGIE_PRODUIT.md)
- [BUSINESS_MODEL](../01-vision-strategie/BUSINESS_MODEL.md)
- [OKR_2026](../01-vision-strategie/OKR_2026.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
- [PLAN_DEPLOIEMENT](../11-deploiement-exploitation/PLAN_DEPLOIEMENT.md)
