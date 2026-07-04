---
id: BUG_TRIAGE
titre: Processus de triage des bugs Donisô
version: 1.0
date: 2026-05-29
owner: QA Lead + PO
référentiel: ITIL Incident Management + Bug Bash methodology
---

# 🐛 Processus de triage des bugs

> Définit le cycle de vie complet d'un bug, du signalement à la clôture.

## 1. Cycle de vie d'un bug

```mermaid
stateDiagram-v2
    [*] --> NEW : Signalement
    NEW --> TRIAGE : Reçu par QA
    TRIAGE --> CONFIRMED : Reproduit
    TRIAGE --> NOT_REPRODUCED : Non reproductible
    TRIAGE --> DUPLICATE : Doublon
    TRIAGE --> NOT_A_BUG : Comportement attendu
    CONFIRMED --> ASSIGNED : Affecté à dev
    ASSIGNED --> IN_PROGRESS : Dev démarre
    IN_PROGRESS --> CODE_REVIEW : PR créée
    CODE_REVIEW --> READY_TO_TEST : Mergée
    READY_TO_TEST --> RE_OPENED : Test échoue
    RE_OPENED --> ASSIGNED
    READY_TO_TEST --> VERIFIED : Test OK
    VERIFIED --> CLOSED : Déployé prod + vérifié
    NOT_REPRODUCED --> CLOSED
    DUPLICATE --> CLOSED
    NOT_A_BUG --> CLOSED
    CLOSED --> [*]
```

## 2. Sévérité (4 niveaux)

| Sévérité | Définition | Exemple | SLA réponse | SLA résolution |
|----------|-----------|---------|-------------|----------------|
| **P1 Critique** | Service down ou fuite données / sécurité critique | Plantage app, login impossible, fuite cross-tenant | < 1h (24/7) | < 4h (hotfix) |
| **P2 Majeur** | Feature critique cassée, contournement possible | Présences impossibles QR, alerte non envoyée | < 4h (jours ouvrés) | < 1 sprint |
| **P3 Mineur** | Bug fonctionnel sans blocage | Erreur affichage, lent sur edge case | < 24h ouvré | < 3 sprints |
| **P4 Cosmétique** | Esthétique, typo, désalignement | Texte coupé, couleur incorrecte | < 1 semaine | best effort |

### 2.1 Critères de classification P1

Un bug est **P1** si **au moins un** des critères :
- Service totalement indisponible
- Perte de données utilisateur (effective ou risque)
- Fuite cross-tenant (école A voit école B)
- Faille de sécurité exploitable (auth contournée, élévation privilèges)
- Non-conformité légale immédiate (RGPD, ARTCI)
- Bug affecte > 50% utilisateurs

### 2.2 Critères de classification P2

Un bug est **P2** si :
- Feature critique cassée mais service global up
- Bug affecte 10-50% utilisateurs
- Contournement existe mais coûteux pour utilisateur
- Performance dégradée significativement

## 3. Sources de signalement

| Source | Volume estimé | Priorité de traitement |
|--------|--------------|------------------------|
| Monitoring auto (Grafana alert) | ~30% | Immédiate (P1/P2 souvent) |
| Helpdesk ticket utilisateur | ~40% | Standard |
| Test QA interne | ~15% | Selon sprint |
| Bug bash ad-hoc | ~5% | Selon sprint |
| Audit sécu / chercheur | ~5% | Évaluation cas par cas |
| Retour pilote / formation | ~5% | Standard |

## 4. Workflow de triage

### 4.1 Réception (état NEW)
- Auto-création depuis monitoring (Grafana → Jira webhook)
- Création manuelle helpdesk
- Auto-routage à QA Lead

### 4.2 Phase TRIAGE (par QA Lead)
**Délai cible : < 4h ouvré pour P1/P2, < 24h pour P3/P4.**

QA Lead vérifie :
- [ ] **Reproductibilité** : reproduit en local / staging
- [ ] **Doublon** : recherche dans Jira (titre + tags)
- [ ] **Sévérité** : classification selon §2
- [ ] **Périmètre impact** : combien utilisateurs / écoles ?
- [ ] **Module** : Auth, Présences, JV, etc.
- [ ] **Contexte** : version, navigateur, OS, role user
- [ ] **Logs / traces** : récupérer Grafana / Loki

### 4.3 Ticket Jira complet

```markdown
**Titre** : [MODULE] courte description impact utilisateur

**Sévérité** : P1/P2/P3/P4
**Module** : Auth / Présences / JV / etc.
**Version** : R0.9, R1.0
**Environnement** : prod / staging / dev
**Découvert le** : YYYY-MM-DD par <source>

## Description
[Description claire du problème observé]

## Étapes de reproduction
1. ...
2. ...
3. ...

## Résultat attendu
[Ce que devrait faire l'application]

## Résultat observé
[Ce qui se passe réellement]

## Périmètre impact
- Utilisateurs touchés : <nombre> / <pourcentage>
- Rôles concernés : ...
- Écoles concernées : ...
- Contournement disponible : Oui/Non — <description>

## Logs / pièces jointes
- Trace ID : ...
- Logs : <lien Grafana / Loki>
- Screenshot : ...

## Hypothèse de cause (initiale)
[Si déjà identifiée]

## Tickets liés
- Stories : US-XX-NN
- Bugs liés : BUG-XXX
```

### 4.4 Phase ASSIGNED
- PO + QA Lead arbitrent priorisation
- P1/P2 → sprint courant (interruption possible)
- P3/P4 → sprint futur, mis dans le backlog

### 4.5 Phase IN_PROGRESS → CODE_REVIEW → READY_TO_TEST
- Branche feature `bugfix/BUG-XXX-titre-court`
- Tests unitaires + intégration ajoutés (anti-régression)
- PR review obligatoire (+ revue sécu si applicable)
- Merge sur main

### 4.6 Phase VERIFIED
- QA reproduit le scénario initial
- Vérifie correction effective
- Vérifie absence de régression (tests E2E associés)

### 4.7 Phase CLOSED
- Déployé en production
- Surveillance 7j post-déploiement
- PV de clôture

## 5. Politique d'escalade

### 5.1 P1 Critique
- Activation immédiate astreinte
- Slack #ops-incidents
- War room si > 1h
- Sponsor informé si > 4h
- Communication utilisateurs si visible
- Post-mortem obligatoire (cf. [RUNBOOK §6](../11-deploiement-exploitation/RUNBOOK.md))

### 5.2 P2 Majeur
- Notification équipe + PO
- Hotfix sprint ou patch rapide
- Communication ciblée si impact perçu

### 5.3 Re-prioritisation
Un bug peut être ré-évalué si :
- Volume utilisateurs touchés augmente
- Nouveau cas d'usage problématique découvert
- Décision PO basée sur impact business

## 6. Bug bashes périodiques

### 6.1 Bug bash interne
- **Fréquence** : 1× / trimestre
- **Participants** : équipe + 2-3 utilisateurs métier
- **Durée** : 2-4 heures
- **Objectif** : trouver bugs avant utilisateurs réels

### 6.2 Bug bash pilote
- **Fréquence** : pré-déploiement R0.9 et R1.5
- **Participants** : école pilote (direction + 5 enseignants)
- **Durée** : 1 journée
- **Récompenses** : reconnaissance + crédits formation

## 7. Anti-patterns à éviter

| Anti-pattern | Pourquoi éviter |
|-------------|----------------|
| ❌ Fermer "Cannot Reproduce" sans investigation | Frustre utilisateur, ne corrige rien |
| ❌ P1 systématique pour pression interne | Banalise P1, fatigue équipe |
| ❌ Bug ouvert > 90 jours sans action | Dette qualité, perte de confiance |
| ❌ Pas de test de régression ajouté | Re-régression future |
| ❌ Fix sans investigation cause racine | Patches superficiels |
| ❌ Fermeture sans vérification utilisateur | Bug peut persister côté user |
| ❌ Pas de communication retour signaleur | Perte de loop |

## 8. Métriques de pilotage

Voir [METRIQUES_QUALITE](METRIQUES_QUALITE.md). Top métriques bugs :

| KPI | Cible |
|-----|-------|
| Délai TRIAGE moyen P1/P2 | < 4h |
| Délai résolution P1 | < 4h |
| Délai résolution P2 | < 1 sprint |
| % bugs avec test de régression | 100% |
| Taux d'évasion (escape rate) | < 10% |
| Taux de réouverture | < 5% |
| Bugs ouverts > 30j | < 10 |
| Délai feedback signaleur | < 24h |

## 9. Outillage

| Outil | Usage |
|-------|-------|
| Jira (ou alternative open-source) | Gestion bugs |
| Grafana | Détection auto |
| Loki | Logs |
| Sentry / GlitchTip | Crash reporting front |
| Slack #ops-incidents | Communication temps réel |
| Confluence / Notion | Documentation |
| Helpdesk Zammad | Tickets utilisateurs |

## 10. Cas spéciaux

### 10.1 Bug sécurité signalé responsablement
- Ne pas créer de ticket public détaillé
- Canal dédié : `security@doniso.ci`
- Acknowledge < 24h
- Cf. [POLITIQUE_SECURITE §3.10](../10-conformite/POLITIQUE_SECURITE.md) et [RUNBOOK §3.10](../11-deploiement-exploitation/RUNBOOK.md)

### 10.2 Bug RGPD / données personnelles
- DPO informé immédiat
- Évaluation si notification ARTCI obligatoire (cf. [template](../10-conformite/templates/notif-violation-ARTCI.md))
- Procédure spéciale (audit, AIPD impact)

### 10.3 Bug accessibilité
- Évaluation niveau WCAG (cf. [ACCESSIBILITE_WCAG](../07-design-ux/ACCESSIBILITE_WCAG.md))
- Priorisation selon impact (souvent P3 sauf bloquant clavier)

## 11. Liens

- [STRATEGIE_TESTS](STRATEGIE_TESTS.md)
- [PLAN_TESTS](PLAN_TESTS.md)
- [CAS_DE_TESTS](CAS_DE_TESTS.md)
- [METRIQUES_QUALITE](METRIQUES_QUALITE.md)
- [TEST_AUTOMATION](TEST_AUTOMATION.md)
- [RUNBOOK §6 post-mortem](../11-deploiement-exploitation/RUNBOOK.md)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
