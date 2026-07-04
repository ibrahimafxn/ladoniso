---
id: UJ-05
titre: User Journey — Cabinet ministériel consulte le tableau de bord national
persona: PERSONA-07-ministere (Cabinet MENET-FP)
contexte: Cabinet ministre, mardi 09h, préparation conseil des ministres
version: 1.0
date: 2026-05-28
---

# UJ-05 — Cabinet ministériel consulte le tableau de bord national

## Storyline

> Mardi matin 9h. La conseillère technique du ministre prépare la note pour le Conseil des Ministres de l'après-midi. Sujet : "État de l'éducation primaire — premier trimestre". Avant Donisô, il fallait 3 jours pour rassembler les données auprès des DREN. Aujourd'hui, elle ouvre Donisô et compose la note en 30 minutes.

## Étapes du parcours

| # | Phase | Action | Pensée | Système | Friction |
|---|-------|--------|--------|---------|----------|
| 1 | **Connexion** | Login Cabinet + MFA renforcé | "Sécurité maximale" | Auth + audit log "Conseiller cabinet" | < 10s |
| 2 | **Dashboard national** | Vue d'ensemble CI | "État global ?" | KPI temps réel : effectifs nationaux, taux scolarisation, présences hebdo, alertes | < 2s |
| 3 | **Vue par cycle** | Tape "Primaire" | "Focus primaire" | KPI primaire : effectifs, présences, ratio enseignant/élève | Filtrage instantané |
| 4 | **Drill-down DREN** | Carte CI cliquable | "Quelles DREN à risque ?" | Heatmap DREN avec indicateurs | Visuel clair |
| 5 | **Drill-down IEPP** | Clic DREN Bouaké | "IEPP les plus en difficulté ?" | Liste IEPP avec KPI comparés | Lisible |
| 6 | **Drill-down école** | Clic IEPP Aboisso | "Quelles écoles ?" | Liste écoles + indicateur diff vs moyenne | Données fiables |
| 7 | **Indicateurs sociaux** | Tape "Inclusion" | "Filles/garçons, handicap" | KPI inclusion : parité, taux scolarisation filles, élèves PAI | Données ventilées |
| 8 | **Comparaison historique** | Tape "Année N-1" | "On progresse ?" | Graphes comparatifs annuels | Tendances claires |
| 9 | **Alertes nationales** | Section "Alertes" | "Y a-t-il des urgences ?" | Alertes IA : DREN en chute, anomalies, incidents | Hiérarchie sévérité |
| 10 | **Export pour note** | Tape "Exporter cards pour rapport" | "PDF pour la note" | PDF mise en page institutionnelle | Auto-formaté |
| 11 | **Q&R rapide** | Recherche "taux d'abandon CM2 Sud-Comoé" | Précis | Recherche full-text + drill-down | Instantané |
| 12 | **Note ministère** | Récupère chiffres-clés | "Cite Donisô" | Sources tracées + horodatées | Transparent |
| 13 | **Déconnexion** | Tape "Déconnexion" | "Sécurité" | Session fermée | Habitude renforcée |

## Carte d'empathie

| **Voit** | **Entend** | **Pense** | **Fait** |
|---------|-----------|----------|----------|
| KPI nationaux | Cabinet calme | "Données fiables ?" | Vérifie sources |
| Carte interactive CI | Téléphone politique | "Où agir ?" | Identifie zones |
| Comparaisons | — | "Progrès ?" | Tendance + analyse |
| Alertes proactives | — | "Crise potentielle ?" | Évalue impact |
| Sources tracées | — | "Crédibilité" | Cite Donisô |

## Critères de succès

| Critère | Avant Donisô | Cible Donisô |
|---------|--------------|--------------|
| Délai accès statistiques nationales | semaines | temps réel |
| Délai consolidation rapport ministériel | 3-7 jours | < 1h |
| Taux d'écoles couvertes (national) | partiel | objectif 100% post-R2.0 |
| Délai détection crise éducative | mois | < 1 semaine |
| Adoption cabinet ministère (sessions/sem) | nul | ≥ 5 |
| Citations Donisô comme source officielle | nul | suivi |

## Points critiques

- **Souveraineté visible** : badge "Hébergé en CI" + ARTCI (rassurance politique).
- **Source de vérité** : données tracées, horodatées, vérifiables.
- **Lecture politique** : KPI compréhensibles par non-techniciens.
- **Comparaisons honnêtes** : éviter les manipulations statistiques.
- **Drill-down responsable** : éviter de stigmatiser publiquement.
- **Export institutionnel** : PDF aux couleurs MENET, signé.
- **Audit log strict** : qui a vu quoi, quand.
- **Latence faible** : on n'attend pas un ministre.
- **Disponibilité 99,9%+** : pas d'erreur 500 en démo Conseil des Ministres.

## Variantes

### Variante A — Communication présidentielle
Vue dédiée "État de l'Éducation Nationale" : indicateurs synthétiques, narration possible.

### Variante B — Réponse à une polémique
Mode "fact-check" : recherche rapide d'un chiffre cité dans la presse, sources affichées.

### Variante C — Conférence internationale
Données comparées avec autres pays (à terme — API externes).

### Variante D — Crise (épidémie, conflit, catastrophe)
Mode crise : indicateurs réactivité, écoles ouvertes/fermées, élèves localisés (anonymisé).

## Anti-patterns à éviter

- ❌ Données floues / non sourcées
- ❌ Comparaisons hors contexte (sortir une école sans le contexte)
- ❌ Privacy fail : voir des noms d'élèves nominatifs sans justification
- ❌ Indicateurs trafiqués / arrangés
- ❌ Vue "ministre" identique à "directeur" (cibles différentes)
- ❌ Pas d'audit log (impossible de tracer qui a vu quoi)
- ❌ Performance dégradée pour les vues de cabinet

## Conformité spécifique

- Audit log strict : tout accès cabinet tracé 5 ans.
- Données affichées : agrégées par défaut, nominatif possible avec justification.
- Souveraineté : aucune donnée transitant hors CI.
- Auditabilité ARTCI : Donisô doit pouvoir démontrer la conformité du dashboard.

## Liens

- [PERSONA-07-ministere](../personas/PERSONA-07-ministere.md)
- [US-TB-01 — Tableau de bord national](../../04-backlog/user-stories/US-TB-01-tableau-bord-national.md)
- [EPIC-TB](../../04-backlog/epics/EPIC-TB-tableau-bord-national.md)
- [KPI_METIER](../../09-kpi-pilotage/KPI_METIER.md)
- [ARTCI](../../10-conformite/ARTCI.md)
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
