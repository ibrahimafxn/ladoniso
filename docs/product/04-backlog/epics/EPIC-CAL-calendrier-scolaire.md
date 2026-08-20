---
id: EPIC-CAL
titre: Calendrier scolaire (congés & vacances)
priorité: Moyenne
statut: En cours
owner: PO Doniso
date_creation: 2026-07-26
date_cible: —
stories_count: 1
points_total: 8
---

# 📅 [EPIC-CAL] Calendrier scolaire (congés & vacances)

## Description

Permettre à la directrice de saisir sur l'agenda les périodes de congés/vacances/fermetures de son école, comme source de vérité structurée consommée par les autres modules (météo de l'école, présences, futures alertes) — au lieu de déduire un jour férié de l'absence de saisie.

## Personas impactés

- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md) (consommateur : présences non comptées un jour fermé)
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md) (consommateur : agenda, météo de l'école)

## Objectifs métier

- Fiabiliser la météo de l'école et les taux de présence en s'appuyant sur un calendrier explicite plutôt qu'une heuristique.
- Réduire les alertes d'absence erronées un jour de fermeture à 0.
- Préparer sans réécriture l'import futur du calendrier scolaire officiel malien (R2.0+).

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Alertes d'absence erronées un jour fermé | 0 | Logs `NotificationRulesService` |
| Taux de présence faussé par jour férié isolé | 0% d'écart | Comparaison `PresencesService` avant/après |
| Délai de saisie d'une période de congé | < 30 s | Logs UI directrice |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-CAL-01](../user-stories/US-CAL-01-configuration-conges-vacances.md) | Configuration des congés/vacances scolaires | 🟠 Moyenne | 8 | En recette (backend + écran directeur livrés, reconduction annuelle UI restante) |

## Dépendances

- **Internes** : module `agenda` (projection `Evenement(type=CONGE)`), module `presences` (exclusion des jours fermés), `MeteoEcoleComponent` (filtrage sur calendrier réel plutôt qu'heuristique `total > 0`).
- **Décision d'architecture** : [ADR-013](../../06-conception/adr/ADR-013-calendrier-scolaire-conges.md).

## Risques

- Désynchronisation entre `PeriodeFermeture` (source de vérité) et sa projection `Evenement` si la suppression/mise à jour n'est pas propagée — couvert par les critères d'acceptation de US-CAL-01.
- Nouvelle collection multi-tenant : à couvrir par le `TenantGuard` et la matrice cross-tenant dès la première PR (cf. [[tenantguard-angle-mort-id]]).

## Notes

Épic créé suite à validation du modèle de données par le CdP le 2026-07-26. Ne fait pas partie de la stratégie d'attaque V2 actuelle (RBAC en cours, puis V2-22 Carnet numérique) — à planifier après ces jalons.
