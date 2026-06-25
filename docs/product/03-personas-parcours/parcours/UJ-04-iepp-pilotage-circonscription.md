---
id: UJ-04
titre: User Journey — IEPP consolide les indicateurs de sa circonscription
persona: PERSONA-06-iepp-dren (Mamadou Bamba, IEPP Aboisso 35 écoles)
contexte: Bureau IEPP, lundi 10h, ordinateur + smartphone, semaine de remontée mensuelle DREN
version: 1.0
date: 2026-05-28
---

# UJ-04 — IEPP consolide les indicateurs de sa circonscription

## Storyline

> Lundi matin, Mamadou prépare sa remontée mensuelle à la DREN. Avant Donisô, cela prenait 2 semaines de coups de téléphone et tableaux Excel reçus à des formats hétérogènes. Aujourd'hui, il ouvre Donisô, sélectionne sa circonscription et son rapport est prêt en 30 minutes.

## Étapes du parcours

| # | Phase | Action | Pensée | Système | Friction |
|---|-------|--------|--------|---------|----------|
| 1 | **Connexion** | Login IEPP + MFA | "Routine" | Auth + redirection vue IEPP | < 10s |
| 2 | **Dashboard circonscription** | Vue d'ensemble 35 écoles | "Toutes ont-elles remonté ?" | Carte : 32 vertes, 2 jaunes (retard), 1 rouge (silence radio) | Indicateur clair |
| 3 | **Identification écoles à relancer** | Tape "Écoles en retard" | "Quelles écoles ?" | Liste : nom, dernière saisie, contact directeur | Filtrage instantané |
| 4 | **Relance directeur** | Tape "Envoyer rappel" | "Message officiel" | Email + push directeur avec délai | Modèle pré-rempli |
| 5 | **Drill-down école** | Sur école "rouge" | "Que se passe-t-il ?" | Vue école : effectifs, présences, alertes, vue dossier | 1 clic |
| 6 | **Contact direct** | Tape "Appeler directeur" | "Échanger" | Numéro affiché + bouton appel | 1 tap |
| 7 | **Vue KPI circonscription** | Tape "KPI mensuel" | "Tendances ?" | Graphes : présences, abandon, performances comparées | Lisibles |
| 8 | **Comparaison écoles** | Filtre "Performance" | "Lesquelles décrochent ?" | Classement anonyme + détaillé pour IEPP | Visualisation claire |
| 9 | **Détection anomalie** | Voit école avec absentéisme +30% vs mois N-1 | "Bizarre" | Alerte automatique IA + diagnostic suggéré | Suggestions actionnables |
| 10 | **Action IEPP** | Programmer visite école | "Voir sur place" | Création RDV agenda + notif directeur | Workflow simple |
| 11 | **Export DREN** | Tape "Générer rapport mensuel" | "5 minutes au lieu de 2 semaines" | PDF avec tous les indicateurs, signé IEPP | Auto-rempli |
| 12 | **Envoi DREN** | Tape "Envoyer DREN" | "C'est fait" | Email auto à DREN + copie Sponsor | 1 clic |
| 13 | **Archivage** | Rapport classé | "Historique conservé" | Rapport dans archives IEPP | Auto |

## Carte d'empathie

| **Voit** | **Entend** | **Pense** | **Fait** |
|---------|-----------|----------|----------|
| Carte interactive | Bureau calme | "Vue d'ensemble" | Scanne, identifie |
| Rouge / vert / jaune | Téléphone IEPP | "Action prioritaire" | Cible les rouges |
| Graphes comparatifs | — | "On progresse ?" | Compare avec N-1 |
| Suggestions IA | — | "Confirmer ?" | Décide après validation humaine |
| Export PDF | — | "Travail fini" | Envoie DREN |

## Critères de succès

| Critère | Avant Donisô | Cible Donisô |
|---------|--------------|--------------|
| Délai consolidation mensuelle | 2 semaines | < 30 min |
| Taux écoles remontant à temps | ~60% | ≥ 95% |
| Délai détection anomalie | 1-3 mois | < 1 semaine |
| Taux visites ciblées (utiles) | suivi | ≥ 80% |
| Satisfaction IEPP | enquête | ≥ 4/5 |

## Points critiques

- **Vue géographique** : carte des 35 écoles essentielle (mémoire visuelle).
- **Statut clair** : code couleur 3 niveaux maximum.
- **Drill-down structuré** : du global au détail école sans surcharge.
- **Suggestions humanisées** : l'IA suggère, l'IEPP décide.
- **Workflow officiel** : email auto à DREN avec format standard.
- **Sécurité accès** : IEPP voit SA circonscription, pas autre.
- **Historique** : comparaisons N vs N-1 et N-2 indispensables.
- **Cloisonnement RBAC** : strict (NFR-SEC + R-007).

## Variantes

### Variante A — Grosse circonscription (> 100 écoles)
Filtrage par zone (urbain/rural), par cycle, par taille. Vue carte zoomable.

### Variante B — Crise (épidémie, conflit local)
Vue "crise" déclenchée par DREN ou IEPP. Indicateurs réactivité, statut écoles en temps réel.

### Variante C — Remontée trimestrielle CEPE/BEPC
Vue dédiée examens : taux d'inscrits, taux de réussite, comparaison.

## Anti-patterns à éviter

- ❌ Vue "ministère light" (IEPP n'est pas ministre, vue dédiée)
- ❌ Données nationales (cloisonnement strict)
- ❌ Décisions automatiques sans humain
- ❌ Reporting Excel à reconstituer manuellement
- ❌ Comparaisons stigmatisantes publiques (rangs publics anonymes seulement)

## Liens

- [PERSONA-06-iepp-dren](../personas/PERSONA-06-iepp-dren.md)
- [US-TB-02 — Vue DREN](../../04-backlog/user-stories/US-TB-02-vue-dren.md)
- [US-IA-01 — Absences anormales](../../04-backlog/user-stories/US-IA-01-absences-anormales.md)
- [KPI_METIER](../../09-kpi-pilotage/KPI_METIER.md)
- [DECO_MENA](../../10-conformite/DECO_MENA.md)
