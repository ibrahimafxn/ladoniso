---
id: KPI-METIER
titre: KPI métier — impact éducatif Donisô
version: 1.0
date: 2026-05-28
audience: Sponsor, MENET-FP, DGPE, DREN
fréquence: trimestriel (rapport public) + mensuel (interne)
---

# 🎓 KPI métier (impact éducatif)

## 1. Outcomes — Impact macro (au service du ministère)

| KPI | Référence nationale | Cible Donisô pilote | Source |
|-----|-------------------|-------------------|--------|
| Taux d'absentéisme élève | 12% (estimation MENET) | -20% sur écoles équipées | Statistiques internes |
| Taux d'abandon scolaire | 5% primaire | -10% sur écoles équipées | DECO + Donisô |
| Délai de remontée effectifs DPS | 4-6 semaines | < 24h | API SIGE |
| % écoles ayant tableau de bord à jour | < 10% | 100% écoles équipées | Donisô |

## 2. Outcomes — Engagement parents-école

| KPI | Cible R1.0 | Mesure |
|-----|-----------|--------|
| % parents informés présence enfant le jour J | ≥ 90% | Logs notifications |
| % parents communiquant avec école / mois | ≥ 50% | Messagerie |
| Délai moyen réponse école → parent | < 24h ouvré | Messagerie |
| Taux de participation parents évènements école | suivi | Agenda + RSVP |
| Nb interactions parent-enseignant / trimestre | ≥ 3 | Messagerie + Carnet |

## 3. Outcomes — Productivité enseignants

| KPI | Avant Donisô | Cible avec Donisô |
|-----|-------------|------------------|
| Temps appel matinal (classe 40 élèves) | ~15 min | < 5 min |
| Temps saisie trimestrielle compétences | 2h | 30 min |
| Temps génération rapport mensuel direction | 1 jour | < 30 min |
| Temps remontée effectifs vers DREN | 1 semaine | Automatisé |

## 4. Outcomes — Pilotage école / direction

| KPI | Cible |
|-----|-------|
| Délai de remontée d'alerte absence anormale | < 1h |
| Temps de production bulletin de fin de trimestre | < 1j (auto) |
| Visibilité des indicateurs école en temps réel | 24/7 |
| Délai d'export pour autorités | < 5 min (auto) |

## 5. Outcomes — Politique éducative (MENET-FP)

| KPI | Périmètre |
|-----|-----------|
| Taux d'écoles équipées par DREN | suivi par DREN |
| Délai de consolidation nationale | < 24h (vs semaines) |
| % cycles avec données comparables | augmentation continue |
| Pourcentage d'élèves traçables nationalement | augmentation |
| Capacité ministère à publier statistiques | trimestriel (vs annuel) |

## 6. Outcomes — Conformité éducative

| KPI | Cible |
|-----|-------|
| % écoles conformes format DECO bulletins | 100% via Donisô |
| % données scolaires sécurisées (chiffrement) | 100% |
| % consentements parentaux tracés | 100% |
| Délai notification incident parent (RGPD) | < 72h |

## 7. Mesure des outcomes

### 7.1 Études d'impact pilote

- **Baseline (T0)** : mesure avant déploiement Donisô (école pilote, écoles témoins).
- **T+6 mois** : 1ère mesure d'impact.
- **T+12 mois** : étude longitudinale comparative.
- **T+24 mois** : étude d'impact externe (cabinet indépendant ou universitaire).

### 7.2 Méthodologie d'évaluation

- **Quantitatif** : analytics produit + données SIGE + enquêtes structurées.
- **Qualitatif** : entretiens semi-directifs (parents, enseignants, directeurs, DREN).
- **Comparatif** : écoles équipées vs écoles témoins (mêmes profils socio-éco).

### 7.3 Indicateurs anti-effets pervers

- Pas de surveillance abusive enfants → 0 plainte ARTCI
- Pas d'exclusion numérique → taux d'usage parents non-smartphone (canal SMS) ≥ 95%
- Pas de stigmatisation absentéisme → entretiens directeurs

## 8. Reporting public

Tableau de bord public (anonymisé, données agrégées) accessible sur portail Donisô :
- Top KPI affichés : nb écoles, nb élèves, nb interactions
- Mise à jour mensuelle
- Validation MENET-FP avant publication
- Conformité statistique DPS

## Liens

- [VISION_PRODUIT](../01-vision-strategie/VISION_PRODUIT.md)
- [OKR_2026](../01-vision-strategie/OKR_2026.md)
- [KPI_PRODUIT](KPI_PRODUIT.md)
- [Persona MINISTERE](../03-personas-parcours/personas/PERSONA-07-ministere.md)
- [Persona IEPP/DREN](../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
