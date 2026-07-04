---
id: UJ-03
titre: User Journey — Directeur consulte son tableau de bord et valide un journal de vie
persona: PERSONA-03-directeur (Adama Ouattara, 420 élèves Yamoussoukro)
contexte: Bureau direction, 14h00, ordinateur portable + smartphone
version: 1.0
date: 2026-05-28
---

# UJ-03 — Directeur consulte son tableau de bord et valide une publication

## Storyline

> Il est 14h00. Adama termine son déjeuner et passe en revue sa matinée. Elle ouvre son ordinateur, se connecte à Donisô avec son MFA. Elle veut s'assurer que tous les enseignants ont validé l'appel matinal, vérifier les absences anormales, et valider les publications du journal de vie en attente.

## Étapes du parcours

| # | Phase | Action | Pensée | Système | Friction |
|---|-------|--------|--------|---------|----------|
| 1 | **Connexion** | Login + TOTP MFA | "Vite, j'ai 20 min" | Auth sécurisée | < 10s |
| 2 | **Dashboard école** | Vue d'ensemble s'affiche | "Voyons" | Cards : présents/absents, alertes, JV pending, messages | Doit charger < 2s |
| 3 | **Vérif appels** | Tape "Appels du jour" | "Tout est validé ?" | Liste classes : 12/13 validées, 1 en retard (Mme Konaté) | Indicateur visuel rouge sur retard |
| 4 | **Relance** | Tape "Relancer Mme Konaté" | "Discrètement" | Notif privée envoyée à enseignante | Pas d'esclandre public |
| 5 | **Absences anormales** | Voit "3 alertes IEPP" | "Inquiétant" | Liste élèves en absences répétées | Alertes proactives |
| 6 | **Drill-down élève** | Tape sur 1 élève | "Pourquoi ?" | Profil élève : présences, contacts parent, notes | 1 clic |
| 7 | **Action** | Tape "Contacter parent" | "Appel direct" | Numéro parent + bouton appel + bouton message | 1 tap |
| 8 | **Journal de vie** | Tape "À valider (5)" | "Pas le temps de tout lire en détail" | Liste publications pending avec preview | Preview clair |
| 9 | **Validation rapide** | Pour pub conforme : tape "Valider" | "OK celle-ci" | Publication → push parents classe + log audit | Pas de friction |
| 10 | **Modération** | Pour pub borderline : tape "Demander modification" | "Cette photo, attention au consentement" | Renvoyée à l'enseignant avec commentaire | Boucle constructive |
| 11 | **Vérif KPI** | Onglet "KPI école" | "On est où sur les présences ?" | Graph présences hebdo + comparaison N-1 | Lisible visuel |
| 12 | **Export DREN** | Tape "Exporter rapport mensuel" | "Pour IEPP, le 5 du mois" | PDF généré + envoi auto à DREN/IEPP | Automatisé |
| 13 | **Déconnexion** | Tape "Déconnexion" | "Pas de risque, je travaille en sécu" | Session fermée + tokens révoqués | Habit |

## Carte d'empathie

| **Voit** | **Entend** | **Pense** | **Fait** |
|---------|-----------|----------|----------|
| Dashboard clair | Calme bureau | "Vue d'ensemble" | Scanne rapidement |
| Alertes prioritaires | — | "Que dois-je traiter ?" | Trie par priorité |
| Photos enfants | — | "Conformité image OK ?" | Vérifie consentements |
| Stats école | — | "Tendance positive ?" | Compare avec N-1 |
| Boutons actions | — | "1 action, 1 clic" | Tape, valide, modère |

## Critères de succès

| Critère | Mesure | Cible |
|---------|--------|-------|
| Temps session matinale | login → logout | < 15 min pour les tâches courantes |
| Délai validation JV moyen | publication → décision direction | < 24h ouvré |
| Délai traitement alerte absence anormale | détection → action direction | < 1 jour |
| % publications validées sans modification | val direct / total | ≥ 80% |
| Adoption hebdo direction | sessions / semaine | ≥ 5 sessions |
| Satisfaction direction | enquête trim. | ≥ 4/5 |

## Points critiques

- **Sécurité élevée** : MFA obligatoire, déconnexion explicite, audit logs.
- **Dashboard lisible en 30s** : tout l'essentiel sur 1 écran.
- **Drill-down sans surcharge** : 1 clic par niveau de détail.
- **Modération constructive** : pas de "rejet brutal" sans contexte.
- **Indicateurs comparatifs** : N vs N-1, école vs DREN moyenne (anonymisée).
- **Export automatisé** : pas de manipulation manuelle Excel.
- **Pas de surcharge cognitive** : alertes vraiment prioritaires uniquement.

## Variantes

### Variante A — Petite école (< 100 élèves)
Dashboard épuré. Cumul classes en 1 vue.

### Variante B — Mobile-only (en déplacement)
Vue mobile compacte avec accès aux fonctions clés (alertes, validation rapide). Suffisant.

### Variante C — Fin de trimestre (forte charge bulletins)
Mode "bulletins" : flux dédié validation conseil classe + génération PDF.

### Variante D — Gestion crise
Si incident (accident, fugue) : alertes croisées + protocole crise (à documenter).

## Anti-patterns à éviter

- ❌ Trop d'alertes (banalisation)
- ❌ Drill-down profond (> 3 niveaux)
- ❌ Données techniques en façade (logs bruts)
- ❌ Confusion droits (voir des choses hors école)
- ❌ Validation en lot sans détail (perte de vigilance)
- ❌ Modération "anonyme" (l'enseignant doit savoir qui a modéré et pourquoi)
- ❌ Pas de comparatif (pas de sens à 80% présence sans contexte)

## Liens

- [PERSONA-03-directeur](../personas/PERSONA-03-directeur.md)
- [US-TB-03 — Vue école](../../04-backlog/user-stories/US-TB-03-vue-ecole.md)
- [US-JV-02 — Validation direction](../../04-backlog/user-stories/US-JV-02-validation-direction.md)
- [DESIGN_PRINCIPLES](../../07-design-ux/DESIGN_PRINCIPLES.md)
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
