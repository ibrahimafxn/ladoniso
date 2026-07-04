---
id: CER-RETRO-TEMPLATE
titre: Template Sprint Retrospective
version: 1.0
date: 2026-05-28
type: cérémonie
durée_max: 1h30 (sprint 2 semaines) / 3h (sprint 4 semaines)
participants: [SM, Équipe Dev, PO (selon climat équipe)]
confidentialité: Équipe uniquement — verbatim non communiqué hors équipe
---

# 🔄 Sprint Retrospective — Sprint N

## 1. Méta

| Champ | Valeur |
|-------|--------|
| **Sprint** | S-NN |
| **Animateur** | SM (rotation possible) |
| **Format choisi** | Start/Stop/Continue \| Mad/Sad/Glad \| 4L \| Sailboat |
| **Climat équipe (ROTI 1-5)** | … |

## 2. Set the stage (5 min)

- Rappel objectif : **« Inspect and Adapt »** sur le processus, pas sur les personnes.
- Règle d'or : *Norman Kerth's Prime Directive* — _« Quel que soit ce que nous découvrirons, nous comprenons et croyons sincèrement que chacun a fait du mieux qu'il pouvait. »_

## 3. Collecter les données (15-20 min)

### Format Start / Stop / Continue

| 🟢 START (à commencer) | 🔴 STOP (à arrêter) | 🟡 CONTINUE (à conserver) |
|------------------------|---------------------|--------------------------|
| Pair programming sur les guards | Reviews PR > 24h | Démos internes mi-sprint |
| … | … | … |

### Métriques objectives (alimentation des discussions)

| Indicateur | Sprint N-2 | Sprint N-1 | Sprint N | Tendance |
|-----------|-----------|-----------|---------|----------|
| Vélocité engagée vs livrée | …/… | …/… | …/… | … |
| Bugs ouverts en sprint | … | … | … | … |
| Stories terminées sans rework | …% | …% | …% | … |
| Couverture tests | …% | …% | …% | … |
| Daily commencé à l'heure | …% | …% | …% | … |

## 4. Générer des insights (15-20 min)

Question facilitée : **« Pourquoi ? »** (5 Whys) sur chaque point STOP majeur.

| Symptôme | Cause racine identifiée | Catégorie |
|---------|------------------------|-----------|
| Reviews PR > 24h | Pas de plage dédiée + interruptions support | Processus |
| Stories non terminées | DoR pas appliquée (specs floues) | Discipline |
| Friction PO ↔ équipe | Réunions intercurrentes nuisent à dispo PO | Organisationnel |

## 5. Décider quoi faire (10-15 min)

> Maximum **3 actions** par retro (sinon on dilue). SMART : Specific, Measurable, Achievable, Relevant, Time-bound.

| # | Action | Owner | Échéance | Mesure de succès |
|---|--------|-------|----------|-----------------|
| A1 | Instaurer un slot "PR review" 16h-17h chaque jour | SM | Sprint N+1 J1 | 100% PR < 24h |
| A2 | Renforcer DoR : checklist gate à l'entrée du sprint | PO | Sprint N+1 | 0 story sans DoR validée |
| A3 | Limiter à 2 réunions/jour pour le PO | SM | Immédiat | Dispo PO ≥ 5h/jour |

## 6. Suivi des actions des retros précédentes

| # | Action prise | Sprint | Statut | Effet observé |
|---|-------------|--------|--------|---------------|
| A1@S-N-1 | … | S-N-1 | ✅ Fait / 🔄 En cours / ❌ Abandonnée | … |

## 7. Clôture (5 min)

- ROTI (Return On Time Invested) : chaque participant lève 1 à 5 doigts.
- Remerciements / kudos : « Je remercie [nom] pour … »
- Engagement écrit des actions A1-A3.

## 8. Confidentialité

- Le verbatim et les noms ne sortent **pas** de l'équipe.
- Seules les **actions agrégées** peuvent être partagées au management (sans noms).
- Le SM est garant de la confidentialité.

## 9. Anti-patterns à éviter

- ❌ Retro qui dérive en "blame game" personnel
- ❌ Retro sans actions de sortie
- ❌ Actions de la retro non suivies → désengagement progressif
- ❌ Même format à chaque sprint → ennui (varier : Mad/Sad/Glad, 4L, Sailboat, KALM…)
- ❌ Présence du sponsor → casse la liberté de parole

## Historique

| Date | Sprint | Format | ROTI | Actions sortantes |
|------|--------|--------|------|-------------------|
| YYYY-MM-DD | S-NN | … | …/5 | A1, A2, A3 |
