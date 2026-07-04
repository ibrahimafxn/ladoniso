---
id: EPIC-GOV
titre: Profils institutionnels MENANET
priorité: Haute
statut: En cours
owner: PO Doniso + Référent MENET-FP
date_creation: 2026-06-05
date_cible: 2027-06-30
stories_count: 4
points_total: 31
---

# 🏛️ [EPIC-GOV] Profils institutionnels MENANET

## Description

Structurer Doniso pour les directions centrales et régionales du Ministère de l'Éducation Nationale, de l'Alphabétisation et de l'Enseignement Technique. L'objectif est de créer des profils fonctionnels institutionnels, des comptes de démonstration, des périmètres d'accès et des vues adaptées aux missions réelles des directions, sans exposer inutilement les données nominatives des élèves.

Sources de cadrage :
- Directions centrales MENET-FP : https://www.education.gouv.ci/index.php/Direction/directions
- Directions régionales : https://www.education.gouv.ci/index.php/Direction/regionale
- Exemple mission DRH : https://www.education.gouv.ci/index.php/Direction/details/7

## Personas impactés

- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
- [PERSONA-08 DISI](../../03-personas-parcours/personas/PERSONA-08-disi.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)

## Principes produit

- Créer des **comptes fonctionnels de démonstration**, pas des comptes nominatifs issus du site public.
- Appliquer le **moindre privilège** : chaque direction voit uniquement les données nécessaires à sa mission.
- Privilégier les données agrégées pour les profils nationaux et régionaux.
- Journaliser les consultations sensibles, exports et changements de périmètre.
- Distinguer les rôles institutionnels centraux des rôles école.

## Référentiel initial des profils et comptes

| Code | Profil Doniso | Missions à couvrir dans Doniso | Compte de démonstration |
|------|---------------|--------------------------------|--------------------------|
| DRH | Direction des Ressources Humaines | Effectifs personnels, postes, besoins RH, formation, mouvements administratifs, déontologie. | `drh@doniso.demo` |
| DAFP | Direction des Affaires Financières et du Patrimoine | Budget, patrimoine scolaire, équipements, besoins d'infrastructure et suivi des acquisitions. | `dafp@doniso.demo` |
| DESPS | Direction des Études, des Stratégies, de la Planification et des Statistiques | Carte scolaire, statistiques sectorielles, planification, indicateurs nationaux, projections. | `desps@doniso.demo` |
| DPFC | Direction de la Pédagogie et de la Formation Continue | Référentiels pédagogiques, qualité de l'enseignement, formation continue, guides pédagogiques. | `dpfc@doniso.demo` |
| DECO | Direction des Examens et Concours | Examens, concours, bulletins, référentiels d'évaluation, conformité des résultats. | `deco@doniso.demo` |
| DELC | Direction des Écoles, Lycées et Collèges | Suivi administratif et pédagogique des établissements, projets d'établissement, encadrement. | `delc@doniso.demo` |
| DOB | Direction de l'Orientation et des Bourses | Orientation, affectation, bourses, parcours élèves, transitions sixième/seconde. | `dob@doniso.demo` |
| DMOSS | Direction de la Mutualité et des Œuvres Sociales en milieu scolaire | Santé scolaire, actions sociales, élèves vulnérables, inclusion, appui aux élèves en difficulté. | `dmoss@doniso.demo` |
| DVS | Direction de la Vie Scolaire | Vie scolaire, activités éducatives, culturelles, sociales, sportives, coopératives. | `dvs@doniso.demo` |
| DTSI | Direction des Technologies et des Systèmes d'Information | SI, sécurité, interopérabilité, référentiels, supervision technique, audit des flux. | `dtsi@doniso.demo` |
| DREN | Direction Régionale de l'Éducation Nationale | Pilotage régional, écoles, statistiques, alertes, inspections, remontées terrain. | `dren.{region}@doniso.demo` |

Comptes DREN pilotes seedés : `dren.abidjan1@doniso.demo`, `dren.bouake1@doniso.demo`, `dren.yamoussoukro@doniso.demo`.

Règle mot de passe démonstration : valeur fournie par `INSTITUTIONAL_DEMO_PASSWORD` ; si absente, `backend/scripts/seed-institutional-users.ts` génère un mot de passe temporaire affiché uniquement en console. Aucun mot de passe fixe ne doit être committé.

## Objectifs métier

- Rendre Doniso présentable comme outil institutionnel multi-directions.
- Réduire le risque de sur-exposition des données en remplaçant le rôle ministère unique par des profils de mission.
- Préparer des démonstrations ciblées : RH, statistiques, pédagogie, examens, santé scolaire, SI, DREN.
- Accélérer les ateliers avec les directions centrales grâce à une matrice de responsabilités claire.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Profils institutionnels référencés | 11 profils initiaux | Référentiel Doniso |
| Comptes de démonstration créés | 100% des profils | Script seed |
| Écrans accessibles par rôle | 100% couverts par matrice RBAC | Tests d'autorisation |
| Fuites cross-scope | 0 | Tests E2E et audit |
| Exports sensibles journalisés | 100% | Journal d'audit |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-GOV-01](../user-stories/US-GOV-01-referentiel-directions-menanet.md) | Référentiel des directions MENANET | 🔴 Haute | 5 | En recette |
| [US-GOV-02](../user-stories/US-GOV-02-rbac-institutionnel.md) | RBAC institutionnel par mission | 🔴 Haute | 8 | En recette |
| [US-GOV-03](../user-stories/US-GOV-03-comptes-demo-institutionnels.md) | Comptes de démonstration institutionnels | 🔴 Haute | 5 | En recette |
| [US-GOV-04](../user-stories/US-GOV-04-vues-metier-directions.md) | Vues métier par direction | 🔴 Haute | 13 | En cours |

## Découpage agile proposé

| Incrément | Objectif | Stories | Sortie démontrable |
|-----------|----------|---------|--------------------|
| GOV-P1 | Cadrer les directions et comptes | US-GOV-01, US-GOV-03 | Référentiel + comptes demo seedés. |
| GOV-P2 | Sécuriser les accès | US-GOV-02 | Matrice RBAC testée, aucun rôle ne voit hors mission. |
| GOV-P3 | Démontrer la valeur métier | US-GOV-04 | Portail institutionnel avec widgets par direction. |

## Dépendances

- **Épics** : EPIC-TB, EPIC-SIGE, EPIC-CART, EPIC-SEC, EPIC-IA.
- **Données** : écoles, effectifs, présences, évaluations, infrastructures, référentiels, logs.
- **Conformité** : validation DPO/ARTCI sur les données accessibles par profil.
- **Métier** : atelier avec un point focal MENET-FP ou DREN pilote.

## Risques

- Confondre comptes de démonstration et personnes réelles publiées sur le site officiel.
- Donner trop de droits aux directions centrales par simplicité technique.
- Afficher des données nominatives là où des agrégats suffisent.
- Créer des rôles institutionnels sans écrans utiles, donc sans valeur en démonstration.

## Notes

Le terme "MENANET" est utilisé comme libellé produit interne pour les profils institutionnels MENET-FP dans Doniso. Les noms et comptes restent fonctionnels et démonstratifs tant qu'une convention officielle n'est pas signée.
