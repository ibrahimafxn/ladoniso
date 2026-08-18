---
id: BACKLOG-INDEX
titre: Index du backlog produit Doniso
version: 1.2
date: 2026-08-15
total_epics: 19
total_stories: 113
total_points: 859
---

# 📋 Backlog produit — Doniso

> Backlog organisé en **Épics → User Stories**. Format INVEST, critères d'acceptation Gherkin, story points en Fibonacci.

## Note de réconciliation 2026-06-25

Une comparaison avec l'état actuel de l'application a été intégrée au backlog. Les statuts distinguent volontairement :

- **Fait** : livré et vérifié sur le périmètre de la story.
- **Fait partiel** : socle livré mais critères majeurs encore ouverts.
- **En recette** : code présent, validation fonctionnelle/réglementaire ou contrat externe à finaliser.
- **En cours** : implémentation engagée, pas prête à considérer livrée.

Le module EWS/décrochage est identifié comme présent localement mais non versionné Git au 2026-06-25 ; il reste donc en cours jusqu'à commit, tests et validation DOB Connect.

## Note SNPE 2026-07-11

La feuille d'état [SNPE — État réel et roadmap](SNPE_ETAT_ET_ROADMAP.md)
cartographie la vision nationale en 9 phases avec l'état réel du code :
pilotage national, missions, remontée quotidienne, EWS, objectifs
ministériels, centre de crise, IA, indicateurs stratégiques et ouverture
inter-ministérielle. Elle sert de référence backlog pour distinguer ce qui
est livré, partiel ou à construire avant présentation MENA / ARTCI.

## 📊 Vue d'ensemble

| Épic                                    | Code                                                          | Stories | Points  | Priorité globale | Statut                   |
| --------------------------------------- | ------------------------------------------------------------- | ------- | ------- | ---------------- | ------------------------ |
| 🟦 Tableau de bord national (Ministère) | [EPIC-TB](epics/EPIC-TB-tableau-bord-national.md)             | 3       | 26      | 🔴 Haute         | En cours                 |
| 🟩 Interopérabilité SIGE                | [EPIC-SIGE](epics/EPIC-SIGE-interoperabilite.md)              | 8       | 50      | 🔴 Critique      | En cours                 |
| 🟧 Présences numériques                 | [EPIC-PR](epics/EPIC-PR-presences-numeriques.md)              | 4       | 31      | 🔴 Critique      | En cours (US-PR-02 fait) |
| 🟨 Journal de vie pédagogique           | [EPIC-JV](epics/EPIC-JV-journal-vie.md)                       | 3       | 11      | 🟠 Moyenne       | En cours                 |
| 🟫 Carnet numérique                     | [EPIC-CN](epics/EPIC-CN-carnet-numerique.md)                  | 3       | 16      | 🟠 Moyenne       | En recette               |
| 🟥 IA & Analyses avancées               | [EPIC-IA](epics/EPIC-IA-analyses-avancees.md)                 | 11      | 88      | 🔴 Haute         | En cours                 |
| 🧑‍🏫 UX enseignant quotidienne            | [EPIC-ENS](epics/EPIC-ENS-ux-enseignant.md)                   | 6       | 39      | 🔴 Haute         | En cours                 |
| 🏛️ Profils institutionnels MENANET      | [EPIC-GOV](epics/EPIC-GOV-profils-institutionnels-menanet.md) | 4       | 31      | 🔴 Haute         | En cours                 |
| 🗺️ Cartographie & infrastructures       | [EPIC-CART](epics/EPIC-CART-cartographie-infrastructures.md)  | 3       | 29      | 🔴 Haute         | À démarrer               |
| 🎙️ Messagerie vocale inclusive parents  | [EPIC-MVOC](epics/EPIC-MVOC-messagerie-vocale-inclusive.md)   | 6       | 34      | 🔴 Haute         | En cours                 |
| 🔔 Notifications push PWA               | [EPIC-PUSH](epics/EPIC-PUSH-notifications-pwa.md)             | 7       | 50      | 🔴 Haute         | En cours                 |
| 🛠️ Console administration plateforme     | [EPIC-ADM](epics/EPIC-ADM-console-administration-plateforme.md) | 8       | 63      | 🔴 Haute         | En cours                 |
| 🟪 Sécurité & ARTCI                     | [EPIC-SEC](epics/EPIC-SEC-securite-artci.md)                  | 7       | 55      | 🔴 Critique      | En cours                 |
| 🟦 Mobile                               | [EPIC-MOB](epics/EPIC-MOB-mobile.md)                          | 3       | 34      | 🔴 Haute         | En cours                 |
| 🎨 Design System & Ergonomie unifiée    | [EPIC-UX](epics/EPIC-UX-design-system-ergonomie.md)           | 8       | 76      | 🔴 Haute         | En cours                 |
| 🧭 Parcours utilisateur parfait         | [EPIC-PAR](epics/EPIC-PAR-parcours-utilisateur-parfait.md)    | 8       | 71      | 🔴 Haute         | En cours                 |
| 📅 Calendrier scolaire (congés/vacances) | [EPIC-CAL](epics/EPIC-CAL-calendrier-scolaire.md)             | 1       | 8       | 🟠 Moyenne       | En cours                 |
| 🖼️ Galerie enrichie                     | [EPIC-GAL](epics/EPIC-GAL-galerie-enrichie.md)                 | 6       | 34      | 🟠 Moyenne       | Fait                     |
| 📋 Inscription & réinscription           | [EPIC-INS](epics/EPIC-INS-inscription-reinscription.md)       | 19      | 153     | 🔴 Critique      | En cours (lots 1-3 et 5 faits ; reste le paiement) |
| **Total**                               | —                                                             | **113** | **859** | —                | —                        |

## 🎯 Priorités principales (priorité × valeur business)

| Rang | Story                                                                                                | Épic | Priorité    | Points |
| ---- | ---------------------------------------------------------------------------------------------------- | ---- | ----------- | ------ |
| 1    | [US-SEC-03 Chiffrement données](user-stories/US-SEC-03-chiffrement-donnees.md)                       | SEC  | 🔴 Critique | 13     |
| 2    | [US-SEC-01 Consentement image](user-stories/US-SEC-01-consentement-image.md)                         | SEC  | 🔴 Critique | 8      |
| 3    | [US-PR-03 Alertes parents](user-stories/US-PR-03-alertes-parents.md)                                 | PR   | 🔴 Critique | 13     |
| 4    | [US-SIGE-01 Export normalisé](user-stories/US-SIGE-01-export-normalise.md)                           | SIGE | 🔴 Critique | 13     |
| 5    | [US-MOB-03 Mode hors-ligne](user-stories/US-MOB-03-mode-hors-ligne.md)                               | MOB  | 🔴 Critique | 13     |
| 6    | [US-SIGE-02 Authentification API SIGE](user-stories/US-SIGE-02-api-sige.md)                          | SIGE | 🔴 Critique | 5      |
| 7    | [US-SIGE-04 Endpoints lecture SIGE](user-stories/US-SIGE-04-endpoints-lecture.md)                    | SIGE | 🔴 Critique | 5      |
| 8    | [US-SIGE-05 Commandes SIGE établissements](user-stories/US-SIGE-05-commandes-sync-etablissements.md) | SIGE | 🔴 Critique | 5      |
| 9    | [US-TB-01 Tableau de bord national](user-stories/US-TB-01-tableau-bord-national.md)                  | TB   | 🔴 Haute    | 13     |
| 10   | [US-IA-01 Absences anormales](user-stories/US-IA-01-absences-anormales.md)                           | IA   | 🔴 Haute    | 13     |
| 11   | [US-MOB-01 App parent](user-stories/US-MOB-01-app-parent.md)                                         | MOB  | 🔴 Haute    | 13     |
| 12   | [US-GOV-04 Vues métier par direction](user-stories/US-GOV-04-vues-metier-directions.md)              | GOV  | 🔴 Haute    | 13     |
| 13   | [US-IA-03 Diagnostic pédagogique personnalisé](user-stories/US-IA-03-diagnostic-pedagogique.md)      | IA   | 🔴 Haute    | 8      |
| 14   | [US-IA-05 Espace parent Aide maison](user-stories/US-IA-05-espace-parent-aide-maison.md)             | IA   | 🔴 Haute    | 8      |
| 15   | [US-GOV-02 RBAC institutionnel par mission](user-stories/US-GOV-02-rbac-institutionnel.md)           | GOV  | 🔴 Haute    | 8      |
| 16   | [US-TB-02 Vue DREN](user-stories/US-TB-02-vue-dren.md)                                               | TB   | 🔴 Haute    | 8      |

### Ajouts 2026-08-15 — EPIC-INS

Le lot 1 (US-INS-01 à 04) corrige des **pertes de données déjà en production** — dont deux informations de sécurité de l'enfant — et ne dépend d'aucun arbitrage : il a été traité immédiatement, hors classement de priorité ci-dessus.

| Rang | Story                                                                                            | Épic | Priorité    | Points |
| ---- | ------------------------------------------------------------------------------------------------ | ---- | ----------- | ------ |
| 1    | [US-INS-01 Persister les champs perdus](user-stories/US-INS-01-persister-champs-perdus-dossier.md) | INS  | 🔴 Critique | 8      |
| 2    | [US-INS-02 Fiche médicale complète](user-stories/US-INS-02-fiche-medicale-complete.md)           | INS  | 🔴 Critique | 5      |
| 3    | [US-INS-05 Dossier de scolarité](user-stories/US-INS-05-dossier-scolarite-machine-etats.md)      | INS  | 🔴 Critique | 13     |
| 4    | [US-INS-09 Pièces justificatives](user-stories/US-INS-09-pieces-justificatives.md)               | INS  | 🔴 Critique | 13     |
| 5    | [US-INS-12 Engagement financier](user-stories/US-INS-12-engagement-financier-echeancier.md)      | INS  | 🔴 Critique | 13     |

## 📐 Conventions

- **Priorité** : Critique (bloquant légal/sécurité) > Haute (valeur business forte) > Moyenne > Basse.
- **Estimation** : Fibonacci — 1, 2, 3, 5, 8, 13, 21.
- **Découpe** : toute story > 13 pts doit être découpée.
- **Statut** : À démarrer / En cours / En recette / Fait partiel / Fait / Bloqué.
- **DoR / DoD** : voir [DOR_DOD.md](DOR_DOD.md).

## 🔗 Sous-dossiers

Plan d'exécution lié : [PLAN_SPRINTS_V2_MINISTERIEL](../05-roadmap/PLAN_SPRINTS_V2_MINISTERIEL.md).

- [epics/](epics/) — 20 fiches épic détaillées
- [features/](features/) — découpages intermédiaires (à venir si besoin)
- [user-stories/](user-stories/) — 117 fiches user story
- [bugs/](bugs/) — défauts détectés
- [techniques/](techniques/) — dette technique, refactoring
- [\_TEMPLATE_epic.md](_TEMPLATE_epic.md) / [\_TEMPLATE_story.md](_TEMPLATE_story.md) — templates
