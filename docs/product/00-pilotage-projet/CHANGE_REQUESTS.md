---
id: CHANGE_REQUESTS
titre: Registre des demandes de changement (Change Requests)
version: 1.0
date: 2026-05-29
référentiel: PMBOK (Integrated Change Control)
owner: CdP
fréquence: au fil + revue COPIL mensuelle
---

# 🔁 Registre des demandes de changement (CR)

> Toute demande de changement structurante du périmètre, du planning, du budget, des ressources ou de la qualité est tracée ici avant validation COPIL.
> Référence méthodologique : [PLAN_MANAGEMENT_PROJET](PLAN_MANAGEMENT_PROJET.md).

## 1. Workflow d'une CR

```
SUBMITTED → ANALYZED → APPROVED / REJECTED / DEFERRED → IMPLEMENTED → CLOSED
```

| Étape | Owner | Délai cible |
|-------|-------|-------------|
| **SUBMITTED** | Demandeur (PO, Sponsor, équipe…) | — |
| **ANALYZED** | CdP + PO + Lead Dev | < 5 jours |
| **APPROVED / REJECTED / DEFERRED** | COPIL ou Sponsor (selon scope) | < 1 mois |
| **IMPLEMENTED** | Équipe Dev (si APPROVED) | selon sprints |
| **CLOSED** | CdP | post-implémentation |

## 2. Critères d'analyse (impact)

| Dimension | Évaluation |
|-----------|-----------|
| Périmètre (in / out) | À documenter |
| Coût (€/FCFA) | Estimation EVM |
| Planning (impact jalons) | + / - jours sur jalons |
| Qualité (NFR) | Impact SLO, sécurité, conformité |
| Risques (R-NNN affectés) | Liste |
| Parties prenantes | Communication nécessaire |

## 3. Comité de décision selon impact

| Impact | Décideur |
|--------|----------|
| Mineur (intra-sprint, < 5 jours, < 5 pts) | PO |
| Moyen (multi-sprint, < 20 pts, sans jalon affecté) | PO + CdP |
| Majeur (impact jalon, > 20 pts ou conformité) | COPIL |
| Stratégique (vision, modèle économique) | Sponsor |

## 4. Registre

> Format ID : `CR-NNN`. Sévérité : Mineur / Moyen / Majeur / Stratégique.

| CR | Date | Demandeur | Titre | Sévérité | Statut | Décision | Échéance | Lien |
|----|------|-----------|-------|----------|--------|----------|----------|------|
| _Aucune CR enregistrée à ce jour_ |

### Template d'entrée détaillée

```markdown
## CR-NNN — [Titre court]

**Date** : YYYY-MM-DD
**Demandeur** : [Nom + rôle]
**Sévérité** : Mineur / Moyen / Majeur / Stratégique
**Statut** : SUBMITTED / ANALYZED / APPROVED / REJECTED / DEFERRED / IMPLEMENTED / CLOSED

### Contexte
[Description du besoin / problème]

### Demande de changement
[Description précise de ce qui doit changer]

### Justification
[Pourquoi ce changement]

### Impact estimé
- Périmètre : …
- Coût : …
- Planning : … (jalons affectés : M-XX)
- Qualité : …
- Risques : … (R-NNN)
- Stories impactées : US-XX-NN…
- ADRs à mettre à jour : ADR-NNN…

### Alternatives évaluées
1. Ne rien faire
2. Option A
3. Option B (retenue)

### Décision
- **Comité** : [PO seul / PO+CdP / COPIL / Sponsor]
- **Date** : YYYY-MM-DD
- **Décision** : APPROVED / REJECTED / DEFERRED
- **Justification** : …

### Plan d'implémentation
| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| 1 | … | … | YYYY-MM-DD | … |
```

## 5. Anti-patterns à éviter

- ❌ Modification du périmètre sans CR
- ❌ CR sans estimation d'impact
- ❌ Décision sans le bon comité
- ❌ Pas de traçabilité (US affectées, ADRs, jalons)
- ❌ CR rétroactive (changement déjà fait, formalisation après)

## 6. Liens

- [PLAN_MANAGEMENT_PROJET](PLAN_MANAGEMENT_PROJET.md)
- [REGISTRE_DECISIONS](REGISTRE_DECISIONS.md)
- [REGISTRE_RISQUES](REGISTRE_RISQUES.md)
- [JALONS_LIVRABLES](../05-roadmap/JALONS_LIVRABLES.md)
- [DEPENDENCY_MAP](../05-roadmap/DEPENDENCY_MAP.md)
