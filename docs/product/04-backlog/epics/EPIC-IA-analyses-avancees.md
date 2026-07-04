---
id: EPIC-IA
titre: IA & Analyses avancées
priorité: Haute
statut: En cours
owner: PO Doniso + Data Scientist (à recruter)
date_creation: 2026-05-27
date_cible: 2027-09-30
stories_count: 11
points_total: 88
---

# 🟥 [EPIC-IA] IA & Analyses avancées

## Description

Apport d'intelligence sur les données collectées : détection automatique d'anomalies, analyse prédictive et accompagnement pédagogique des familles. L'IA Doniso doit rester explicable, contrôlée par l'école et orientée apprentissages fondamentaux : elle aide les directions et enseignants à transformer les acquis, évaluations et observations en guides simples pour les parents, sans décision automatique défavorable sur l'élève.

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-06 IEPP/DREN](../../03-personas-parcours/personas/PERSONA-06-iepp-dren.md)
- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)

## Objectifs métier

- Détecter 80% des situations à risque avant qu'elles ne s'aggravent.
- Réduire le taux de décrochage de 5 points sur les écoles pilotes.
- Outiller la décision préventive (Ministère, DREN).
- Renforcer le lien école-famille en envoyant aux parents des activités courtes, contextualisées et validées par l'école.
- Soutenir les apprentissages fondamentaux à la maison, y compris pendant les vacances et en zones à faible connectivité.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Précision détection absences anormales | ≥ 85% | Validation manuelle |
| Faux positifs | < 10% | Retour terrain |
| Score F1 modèle prédictif décrochage | ≥ 0.75 | ML monitoring |
| % alertes traitées par direction | ≥ 70% | Workflow |
| % recommandations pédagogiques validées avant envoi | 100% | Journal de validation |
| % parents consultant au moins 1 guide/mois | ≥ 60% pilote | Analytics parent |
| % activités maison déclarées réalisées | ≥ 35% pilote | Feedback parent |
| Progression post-guide sur compétence ciblée | +10 pts en 8 semaines | Acquis/évaluations |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-IA-01](../user-stories/US-IA-01-absences-anormales.md) | Absences anormales | 🔴 Haute | 13 | En cours |
| [US-IA-02](../user-stories/US-IA-02-analyse-predictive.md) | Analyse prédictive | 🟠 Moyenne | 13 | En cours |
| [US-IA-03](../user-stories/US-IA-03-diagnostic-pedagogique.md) | Diagnostic pédagogique personnalisé | 🔴 Haute | 8 | En cours |
| [US-IA-04](../user-stories/US-IA-04-guides-valides-direction.md) | Guides maison validés par la direction | 🔴 Haute | 5 | À démarrer |
| [US-IA-05](../user-stories/US-IA-05-espace-parent-aide-maison.md) | Espace parent Aide maison | 🔴 Haute | 8 | En cours |
| [US-IA-06](../user-stories/US-IA-06-impact-partenaires-education.md) | Mesure d'impact partenaires éducation | 🟠 Moyenne | 5 | À démarrer |
| [US-IA-07](../user-stories/US-IA-07-interface-enseignant-aide-maison.md) | Interface enseignant Aide maison | 🔴 Haute | 5 | En cours |
| [US-IA-08](../user-stories/US-IA-08-file-validation-direction-aide-maison.md) | File de validation direction Aide maison | 🔴 Haute | 5 | En cours |
| [US-IA-09](../user-stories/US-IA-09-bibliotheque-guides-maison-staff.md) | Bibliothèque staff de guides maison | 🔴 Haute | 5 | En cours |
| [US-IA-10](../user-stories/US-IA-10-assistant-ia-staff-transversal.md) | Assistant IA staff transversal | 🔴 Haute | 8 | En cours |
| [US-IA-11](../user-stories/US-IA-11-ews-decrochage-dob-connect.md) | EWS décrochage interopérable DOB Connect | 🔴 Haute | 13 | En recette |

## Découpage agile proposé

| Incrément | Objectif | Stories | Sortie démontrable |
|-----------|----------|---------|--------------------|
| IA-P1 | Détecter les difficultés et proposer un guide existant | US-IA-03, US-IA-04 | Direction voit les recommandations candidates et les valide. |
| IA-P2 | Activer le parcours parent mobile-first | US-IA-05 | Parent reçoit, consulte et marque les activités réalisées. |
| IA-P3 | Prouver l'impact et préparer organismes partenaires | US-IA-06 | Tableau anonymisé adoption/progression/équité. |
| IA-P4 | Étendre aux signaux prédictifs institutionnels | US-IA-01, US-IA-02 | Alertes explicables direction/DREN/Ministère. |

## Dépendances

- **Données** : ≥ 6 mois d'historique présences requis avant entraînement.
- **Externes** : validation éthique IA, conformité ARTCI sur traitement profilage.
- **Ressources** : Data Scientist à intégrer à l'équipe.
- **Pédagogie** : bibliothèque de guides maison validée par la direction et alignée avec le référentiel CI.
- **Produit** : parcours parent mobile-first et notifications opérationnels.
- **Conformité** : information parent sur l'usage de l'IA, minimisation des données et validation humaine obligatoire.

## Risques

- R-014 (conformité ARTCI sur profilage automatisé d'élèves).
- Biais algorithmique (à auditer).
- Acceptabilité sociale des prédictions de décrochage.
- Conseils IA perçus comme un jugement sur le parent ou l'enfant : libellés positifs, non stigmatisants et validés par l'école.
- Fracture numérique : prévoir SMS court, audio, téléchargement léger et mode hors-ligne pour les guides.

## Notes

Stories à 13 pts → à découper. Aligné sur V2-41, V2-42 et le nouveau module "Aide à la maison" attendu pour différencier Doniso auprès des partenaires investis dans l'éducation en Afrique.

Réconciliation 2026-06-25 : modules `aide-maison` et assistant staff présents ; prototype local EWS détecté dans l'espace de travail mais non versionné Git. Les stories prédictives restent en cours, pas faites, jusqu'à commit, tests, contrat DOB Connect et registre IA validés.
