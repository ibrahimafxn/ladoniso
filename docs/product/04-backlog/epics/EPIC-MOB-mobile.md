---
id: EPIC-MOB
titre: Mobile
priorité: Haute
statut: En cours
owner: PO Doniso + Lead Mobile (à recruter/désigner)
date_creation: 2026-05-27
date_cible: 2027-06-30
stories_count: 3
points_total: 34
---

# 🟦 [EPIC-MOB] Mobile

## Description

Déploiement de Doniso en mobilité : app parent et enseignant natives (iOS + Android) sur stores, mode hors-ligne pour les zones à faible connectivité. Critique pour l'adoption en Côte d'Ivoire (taux smartphone élevé, infrastructure réseau hétérogène).

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md) (mobile-first absolu)
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)

## Objectifs métier

- Atteindre 70%+ des connexions parents via mobile.
- Permettre l'usage enseignant en zone sans réseau (campagne).
- Présence sur Google Play et App Store.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| % sessions mobile parents | ≥ 70% | Analytics |
| Note moyenne stores (Google Play + App Store) | ≥ 4.2 | Stores |
| Time-to-interactive mobile | < 3 s | Lighthouse |
| Taux saisie offline réussie | ≥ 98% | Logs sync |
| % parents avec app installée | ≥ 60% | Stores |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-MOB-01](../user-stories/US-MOB-01-app-parent.md) | App parent | 🔴 Haute | 13 | En cours |
| [US-MOB-02](../user-stories/US-MOB-02-app-enseignant.md) | App enseignant | 🟠 Moyenne | 8 | En cours |
| [US-MOB-03](../user-stories/US-MOB-03-mode-hors-ligne.md) | Mode hors-ligne | 🔴 Critique | 13 | À démarrer (à découper) |

## Dépendances

- **Techniques** : choix wrapper (Capacitor / Tauri / Flutter / natif), comptes développeurs Apple + Google, signature.
- **Internes** : PWA stable, API consolidée, sync offline-first.

## Risques

- R-002 (faible connectivité) — adressé par US-MOB-03.
- Validation stores (Apple peut refuser).
- Coût comptes développeurs (Apple 99 USD/an, Google 25 USD one-shot).

## Notes

Aligné sur V2-61, V2-62, V2-63, V2-64 du backlog V2. PWA actuelle = base solide.

Réconciliation 2026-06-25 : parcours parent/enseignant mobile-first présents côté web/PWA. Les apps natives store, packaging Capacitor/FCM/APNs et le mode hors-ligne restent à finaliser.
