---
id: CER-REFINEMENT-TEMPLATE
titre: Template Backlog Refinement (Grooming)
version: 1.0
date: 2026-05-28
type: cérémonie
durée_max: 10% capacité sprint (recommandation Scrum Guide)
fréquence: 1-2 sessions / sprint, en milieu de sprint
participants: [PO (obligatoire), SM, Équipe Dev (sous-ensemble), QA, UX (si besoin)]
---

# 🔍 Backlog Refinement — YYYY-MM-DD

## 1. Méta

| Champ | Valeur |
|-------|--------|
| **Sprint courant** | S-NN |
| **Sprint cible** | S-NN+1 (et au-delà) |
| **Durée** | 1h30 |
| **Animateur** | PO |

## 2. Objectifs de la session

- Clarifier les stories candidates pour les 1-2 sprints suivants
- Estimer les stories non encore chiffrées (Planning Poker)
- Découper les stories > 13 pts
- Vérifier la **Definition of Ready** sur les top items
- Identifier les dépendances inter-stories

## 3. Stories à raffiner

### US-XX-YY — Titre
- **Source** : Backlog ranking #4
- **Persona** : …
- **Statut DoR avant** : 6/11 critères

#### Discussion
- Spec floue : … → clarification PO
- Architecture impactée : … → consultation Lead Dev
- Dépendance externe : … → identifiée

#### Découpage (si > 13 pts)
| Sous-story | Périmètre | Estimation |
|-----------|-----------|-----------|
| US-XX-YY-A | Lecture seule | 5 pts |
| US-XX-YY-B | Édition | 8 pts |
| US-XX-YY-C | Export PDF | 3 pts |

#### Estimation Planning Poker
- Voix : 5, 8, 8, 13, 8 → consensus **8 pts**
- Justification cas extrêmes (5 et 13) : …

#### Critères d'acceptation Gherkin (rédigés en séance)
```gherkin
Étant donné un enseignant connecté à sa classe
Quand il publie un message au journal de vie
Alors le message est visible aux parents de la classe (et seulement eux)
Et une notification push est envoyée aux parents avec opt-in actif
```

#### DoR finale
- [x] Valeur métier exprimée
- [x] Persona ciblé identifié
- [x] Critères Gherkin rédigés
- [x] Estimation faite
- [x] Dépendances identifiées
- [x] Maquette UX dispo (ou note "non requis")
- [x] NFR applicables listés
- [x] Risque sécurité évalué
- [ ] Cas d'erreur listés ← **action PO**
- [x] Données de test définies
- [x] Définition de "done" partagée

## 4. Synthèse session

| US | Estimée | Découpée | DoR ✓ | Prête pour S+1 |
|----|--------|----------|-------|----------------|
| US-XX-YY | 8 | Oui (3 sous-stories) | Partielle | À finir J+2 |
| US-XX-ZZ | 5 | Non | ✅ | ✅ |
| US-XX-AA | 13 | À découper | ❌ | Reporté |

## 5. Actions de sortie

| # | Action | Owner | Échéance |
|---|--------|-------|----------|
| 1 | Compléter DoR US-XX-YY (cas d'erreur) | PO | J+2 |
| 2 | Faire un spike technique sur US-XX-AA avant découpage | BE-01 | J+3 |
| 3 | Demander maquette UX pour US-XX-BB | UX | J+5 |

## 6. Métriques refinement

| Indicateur | Cible | Constaté |
|-----------|-------|----------|
| Stories raffinées | 4-6 / session | … |
| Stories DoR ✓ après session | ≥ 80% | …% |
| Vélocité prête pour S+1 | ≥ 1.5 × vélocité moyenne | … pts |

## Anti-patterns à éviter

- ❌ Refinement utilisé comme "design review" technique → c'est un autre meeting
- ❌ PO seul face à un mur d'équipe — refinement est collaboratif
- ❌ Estimation sans découpage des stories > 13 pts
- ❌ Session > 2h sans pause

## Historique

| Date | Stories raffinées | Pts ajoutés ready |
|------|-------------------|-------------------|
| YYYY-MM-DD | …, …, … | … |
