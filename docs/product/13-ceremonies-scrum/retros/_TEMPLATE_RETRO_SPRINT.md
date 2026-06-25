---
id: RETRO-SPRINT-TEMPLATE
titre: Template — Retrospective sprint (fichier de PV)
version: 1.0
date: 2026-05-29
owner: Scrum Master
usage: instancier en `RETRO-S<NN>-YYYY-MM-DD.md` à chaque rétro
confidentialité: équipe uniquement — verbatim non diffusé
---

# 🔁 Rétrospective Sprint S`NN` — `YYYY-MM-DD`

> Instance du template [RETRO_TEMPLATE](../RETRO_TEMPLATE.md). Renommer en `RETRO-S<NN>-YYYY-MM-DD.md`.
> **Confidentialité** : verbatim équipe — seules les actions agrégées sont communicables hors équipe.

## 1. Méta

| Champ | Valeur |
|-------|--------|
| **Sprint** | S-`NN` (`YYYY-MM-DD` → `YYYY-MM-DD`) |
| **Sprint goal** | `<rappel du goal>` |
| **Animateur** | SM |
| **Format choisi** | Start/Stop/Continue \| Mad/Sad/Glad \| 4L \| Sailboat \| KALM \| autre |
| **Participants** | … |
| **Durée** | … min |
| **ROTI moyen (1-5)** | `X / 5` |

## 2. Métriques objectives

| Indicateur | Sprint N-2 | Sprint N-1 | Sprint N | Tendance |
|-----------|:---------:|:---------:|:--------:|:--------:|
| Vélocité engagée vs livrée | …/… | …/… | …/… | … |
| % stories terminées sans rework | …% | …% | …% | … |
| Bugs ouverts en sprint | … | … | … | … |
| Couverture tests | …% | …% | …% | … |
| Daily commencé à l'heure | …% | …% | …% | … |
| Lead time PR → merge | … j | … j | … j | … |

## 3. Set the stage (5 min)

- Rappel objectif : Inspect and Adapt sur le processus, pas sur les personnes.
- Prime Directive (Norman Kerth) : "Quel que soit ce que nous découvrirons, nous comprenons et croyons sincèrement que chacun a fait du mieux qu'il pouvait."

## 4. Collecter les données

### Format `<format choisi>`

| `<colonne 1>` | `<colonne 2>` | `<colonne 3>` |
|---------------|---------------|---------------|
| `<item>` | `<item>` | `<item>` |
| … | … | … |

## 5. Générer des insights (5 Whys sur points STOP majeurs)

| Symptôme | Cause racine identifiée | Catégorie |
|---------|------------------------|-----------|
| … | … | Processus / Discipline / Organisationnel / Technique |
| … | … | … |

## 6. Décider quoi faire (max 3 actions SMART)

| # | Action | Owner | Échéance | Mesure de succès |
|---|--------|-------|----------|-----------------|
| A1 | … | … | Sprint N+1 | … |
| A2 | … | … | Sprint N+1 | … |
| A3 | … | … | Sprint N+1 | … |

## 7. Suivi des actions des retros précédentes

| Action | Sprint d'origine | Statut | Effet observé |
|--------|------------------|:------:|---------------|
| A`<X>`@S-`N-1` | S-`N-1` | ✅ Fait / 🔄 En cours / ❌ Abandonnée | … |
| … | … | … | … |

## 8. Clôture

### 8.1 ROTI individuel (anonyme)
- … / 5
- … / 5
- … / 5
- **Moyenne** : `X / 5`

### 8.2 Kudos / remerciements
- "Je remercie `<nom>` pour `<raison>`."
- "Je remercie `<nom>` pour `<raison>`."
- …

### 8.3 Confidentialité confirmée
- [x] Verbatim équipe uniquement
- [x] Seules les actions agrégées remontées en COPIL si pertinent

## 9. Communication post-rétro

- [ ] Slack équipe : récapitulatif actions (sans noms)
- [ ] Actions reportées dans le board Jira
- [ ] PV signé / archivé

## Liens

- [RETRO_TEMPLATE (méthodologie)](../RETRO_TEMPLATE.md)
- [INDEX cérémonies](../INDEX.md)
- [DoR / DoD](../../04-backlog/DOR_DOD.md)
- [KPI_PROJET](../../09-kpi-pilotage/KPI_PROJET.md)
