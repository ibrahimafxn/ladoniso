# scripts/ux — Audits ergonomie Donisô

Scripts locaux sans dépendances pour piloter la dette UX à partir du code.

## Audit des boutons

```bash
node --experimental-strip-types scripts/ux/audit-buttons.ts
node --experimental-strip-types scripts/ux/audit-buttons.ts --format=json
node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md
node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md --check
```

Le script scanne `frontend/src/app/**/*.html`, recense les contrôles cliquables
et les classe par intention métier : création, sauvegarde, validation,
suppression, retour, envoi, paiement, etc.

Le rapport Markdown inclut aussi les recommandations par intention : hiérarchie
UI, comportement mobile-first et garde-fou produit.

Règles :

- Utiliser `dnActionButton="save"` ou l'intention adaptée sur les boutons métier.
- Utiliser `data-button-action-ignore` pour pagination, onglets, choix segmentés,
  navigation pure, média, switchs et contrôles de vue.
- Relancer le rapport après chaque vague de migration design system.

La taxonomie doit rester alignée avec
`frontend/src/app/shared/action-button/action-button.util.ts`.
