---
id: KPI-PRODUIT
titre: KPI produit Donisô
version: 1.0
date: 2026-05-28
fréquence: hebdo (PO) + mensuel (COPIL)
référentiels: [HEART (Google), AARRR, North Star Metric]
---

# 📈 KPI produit

## 1. North Star Metric (NSM)

> **NSM : Nombre d'élèves actifs hebdomadaires sur Donisô (WAU élèves indirect)**
>
> Mesure indirecte via le nombre de **présences QR scannées / semaine** ou **interactions parent-école / semaine**, qui reflète la valeur produite globalement (présence numérique réelle).

**Cible R1.0 (école pilote)** : ≥ 80% des élèves de l'école pilote actifs chaque semaine.
**Cible R2.0 (national)** : ≥ 60% des élèves de Côte d'Ivoire actifs chaque semaine.

## 2. Cadre HEART (Google)

| Dimension | KPI | Cible R1.0 |
|-----------|-----|-----------|
| **Happiness** | NPS parent | ≥ +30 |
| **Happiness** | SUS enseignant | ≥ 70 |
| **Engagement** | Sessions / utilisateur / semaine | ≥ 3 (parent) |
| **Engagement** | Temps moyen / session | 2-5 min (parent), 5-10 min (enseignant) |
| **Adoption** | % parents inscrits / parents éligibles | ≥ 70% |
| **Retention** | Taux d'utilisateurs revenant sem N+1 | ≥ 80% |
| **Task success** | % parents lisant ≥ 1 notif / semaine | ≥ 70% |
| **Task success** | % enseignants saisissant présences quotidiennement | ≥ 95% |

## 3. Funnel AARRR (Pirate metrics)

| Étape | KPI | Cible |
|-------|-----|-------|
| **Acquisition** | Comptes créés / mois | suivi |
| **Activation** | % comptes ayant complété onboarding (3 actions clés) | ≥ 60% |
| **Retention** | % MAU revenant à M+1 | ≥ 70% |
| **Referral** | % parents invitant un autre parent | ≥ 10% |
| **Revenue** | Si modèle freemium : taux conversion premium | (post-pilote) |

## 4. KPI par module (top features)

### Présences (F4)
- Taux d'écoles utilisant le QR (vs manuel uniquement) : ≥ 50%
- Taux d'alertes parent envoyées avec succès : ≥ 98%
- Délai moyen alerte parent : < 30s après détection retard

### Carnet de compétences (F5)
- Taux d'enseignants utilisant le carnet ≥ 1×/semaine : ≥ 80%
- Taux parents consultant le carnet ≥ 1×/mois : ≥ 60%
- Taux d'export PDF / trimestre : ≥ 30%

### Journal de vie (F6)
- Publications / classe / semaine : ≥ 2
- Taux de lecture parent : ≥ 70%
- Taux validation direction < 24h : ≥ 90%

### Mobile (F15)
- % accès mobile / desktop : > 70%
- % installation PWA / utilisateurs : ≥ 40%
- % sessions offline avec sync réussie : ≥ 95%

### Messagerie (F7)
- Messages échangés / utilisateur / semaine : ≥ 2
- Délai moyen réponse école → parent : < 24h ouvré

## 5. KPI segmentés par persona

| Persona | KPI clé | Cible |
|---------|---------|-------|
| Aminata Koné (parent commerçant) | Notification présence lue dans la journée | ≥ 90% |
| Kouamé N'Dri (enseignant CM1 64 élèves) | Temps d'appel matinal | < 5 min |
| Adama Ouattara (directrice 420 élèves) | Temps de génération rapport mensuel | < 5 min |
| Fatou Diabaté (ATSEM) | Temps de saisie repas/sieste/santé | < 30s par enfant |
| Yann Koffi (élève 3ème) | Consultation devoir / semaine | ≥ 5× |
| Mamadou Bamba (IEPP) | Temps consolidation 35 écoles | < 30 min |
| Cabinet MENET-FP | Tableau de bord temps réel disponible | 99,9% |

## 6. KPI conformité produit

| KPI | Cible |
|-----|-------|
| % traitements conformes ARTCI | 100% |
| % données chiffrées au repos | 100% PII |
| % comptes avec MFA (rôles sensibles) | 100% (ADMIN, DIRECTEUR, MINISTRE) |
| Délai notification incident données (RGPD/ARTCI) | < 72h |

## 7. Mesure & instrumentation

- **Web Analytics** : Plausible self-hosted (RGPD-friendly)
- **Product analytics** : PostHog self-hosted ou solution équivalente
- **Logs applicatifs** : Loki + Grafana
- **Enquêtes utilisateur** : trimestriel (NPS) + semestriel (SUS) — Tally ou équivalent
- **Tag plan** : maintenu par PO + Data — voir `docs/product/09-kpi-pilotage/TAG_PLAN.md` (à créer)

## 8. Revue produit

- **Hebdo (15 min)** : PO regarde dashboard, alerte si dérive
- **Mensuel (1h)** : revue produit avec Sponsor + COPIL
- **Trimestriel (3h)** : revue OKR + ajustement roadmap

## Liens

- [OKR 2026](../01-vision-strategie/OKR_2026.md)
- [Vision produit](../01-vision-strategie/VISION_PRODUIT.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [Métriques qualité](../08-qualite-tests/METRIQUES_QUALITE.md)
- [DASHBOARD_PILOTAGE](DASHBOARD_PILOTAGE.md)
