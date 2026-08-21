---
id: US-UX-09
titre: Audit automatisé des boutons d'action
epic: EPIC-UX
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-08
created: 2026-08-20
updated: 2026-08-20
---

# [US-UX-09] Audit automatisé des boutons d'action

## Story

**En tant que** équipe produit et développement,
**Je veux** recenser automatiquement les boutons par intention métier,
**Afin de** piloter la migration ergonomique sans inventaire manuel fragile.

## Contexte & valeur

L'application contient plusieurs familles historiques de boutons (`btn-primary`,
`dos-btn`, `md-btn`, `np-btn`, `ed-btn`, boutons d'icône, onglets, pagination).
Sans audit reproductible, la standardisation se fait écran par écran sans vision
d'ensemble. Cette story transforme la discussion ergonomique en backlog mesurable.

## Critères d'acceptation

### Scénario 1 : Inventaire reproductible

```gherkin
Given les templates Angular de frontend/src/app
When l'équipe lance le script d'audit boutons
Then un rapport Markdown recense les boutons par intention métier
And le rapport indique le nombre de boutons non classés
And les familles de classes locales les plus fréquentes sont listées.
```

### Scénario 2 : Taxonomie d'action exploitable

```gherkin
Given un bouton métier existant
When il porte dnActionButton ou un libellé reconnaissable
Then il est classé dans une intention fermée : new, save, validate, delete, reject,
back, view, open, send, pay, filter, load, import ou export.
```

### Scénario 3 : Migration mobile-first

```gherkin
Given un écran parent, enseignant, élève ou étudiant repris en migration UX
When ses boutons sont standardisés
Then le bouton principal est accessible au pouce sur mobile
And les actions secondaires ne concurrencent pas l'action principale
And suppression, refus et paiement restent visuellement distincts.
```

### Scénario 4 : Priorisation des catégories

```gherkin
Given le rapport d'audit des boutons
When l'équipe planifie une vague de migration
Then les actions à risque delete, reject et pay sont traitées en premier
And les formulaires save, validate et cancel sont harmonisés ensuite
And les contrôles non métier sont marqués data-button-action-ignore.
```

## Dépendances

- [US-UX-02](US-UX-02-boutons-factorises.md) — système de boutons factorisé.
- [US-UX-07](US-UX-07-gouvernance-garde-fous.md) — garde-fous design system.
- [AUDIT_BOUTONS_ACTIONS](../../07-design-ux/AUDIT_BOUTONS_ACTIONS.md).
- [STRATEGIE_ERGONOMIE_BOUTONS](../../07-design-ux/STRATEGIE_ERGONOMIE_BOUTONS.md).

## Notes techniques

- Script : [`scripts/ux/audit-buttons.ts`](../../../../scripts/ux/audit-buttons.ts).
- Documentation script : [`scripts/ux/README.md`](../../../../scripts/ux/README.md).
- Taxonomie runtime : `frontend/src/app/shared/action-button/action-button.util.ts`.
- Directive runtime : `frontend/src/app/shared/action-button/action-button.directive.ts`.
- Rapport cible : `docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md`.

## Exigences non-fonctionnelles

| NFR            | Cible                                                             |
| -------------- | ----------------------------------------------------------------- |
| Maintenabilité | Script Node TypeScript sans dépendances externes                  |
| Accessibilité  | Les styles standardisés conservent focus visible et état disabled |
| Mobile         | Contrôles tactiles lisibles dès 360 px                            |
| Gouvernance    | Rapport régénérable localement et vérifiable en CI si activé      |

## Plan de tests

- [x] Test unitaire `ActionButtonDirective` pour les nouvelles intentions.
- [x] Génération locale du rapport Markdown.
- [ ] Intégration du mode `--check` dans CI UX/design system.
- [ ] Migration par vagues des boutons non classés ou ignorés explicitement.
