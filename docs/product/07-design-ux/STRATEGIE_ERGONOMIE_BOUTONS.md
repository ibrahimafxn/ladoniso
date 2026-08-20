---
id: STRATEGIE_ERGONOMIE_BOUTONS
titre: Stratégie ergonomie des boutons
version: 1.0
date: 2026-08-20
owner: UX Lead + Lead Front
statut: REVIEW
backlog: US-UX-09
---

# Stratégie ergonomie des boutons

## Objectif

Standardiser les boutons Donisô par intention métier, avec une approche
mobile-first prioritaire pour les espaces parents, enseignants, élèves et
étudiants. L'objectif n'est pas de changer toutes les classes en une seule PR,
mais de rendre la migration mesurable et continue.

## Source de vérité

- Taxonomie runtime : `frontend/src/app/shared/action-button/action-button.util.ts`.
- Directive Angular : `dnActionButton`.
- Styles globaux : `frontend/src/styles.scss`, classes `btn-action--*`.
- Rapport généré : [AUDIT_BOUTONS_ACTIONS](AUDIT_BOUTONS_ACTIONS.md).
- Story backlog : [US-UX-09](../04-backlog/user-stories/US-UX-09-audit-boutons-actions.md).
- Script : [`scripts/ux/audit-buttons.ts`](../../../scripts/ux/audit-buttons.ts).

## Taxonomie produit

| Intention  | Usage                                          |
| ---------- | ---------------------------------------------- |
| `new`      | Créer ou ajouter un objet métier               |
| `save`     | Enregistrer un formulaire ou une saisie        |
| `validate` | Valider, confirmer, accepter                   |
| `reject`   | Refuser ou rejeter                             |
| `delete`   | Supprimer ou réinitialiser une donnée sensible |
| `cancel`   | Annuler, fermer ou abandonner une saisie       |
| `back`     | Revenir dans un parcours                       |
| `view`     | Consulter un détail sans mutation              |
| `open`     | Ouvrir un espace, module ou document           |
| `send`     | Envoyer, transmettre, notifier                 |
| `pay`      | Payer, encaisser, enregistrer un versement     |
| `import`   | Importer des données ou fichiers               |
| `export`   | Exporter CSV, Excel, PDF ou document           |
| `filter`   | Filtrer une liste ou un tableau                |
| `load`     | Charger, actualiser, vérifier ou analyser      |

## Recommandations par catégorie

| Intention  | Hiérarchie recommandée                     | Mobile-first                                                  | Garde-fou                                           |
| ---------- | ------------------------------------------ | ------------------------------------------------------------- | --------------------------------------------------- |
| `new`      | Primaire si création centrale, sinon outil | Pleine largeur ou FAB, icône `+` générée par `dnActionButton` | Ne pas utiliser pour une sauvegarde                 |
| `save`     | Action principale de formulaire            | Accessible au pouce, pleine largeur ou centrée en bas de bloc | Loading explicite, pas de couleur succès            |
| `validate` | Validation métier positive                 | Principal si l'écran vise une validation                      | Ne pas utiliser pour un brouillon                   |
| `reject`   | Décision négative, moins forte que delete  | Séparé de `validate`                                          | Motif requis si impact famille/dossier              |
| `delete`   | Danger fort, destructive                   | Éloigné des actions positives                                 | Confirmation obligatoire                            |
| `cancel`   | Secondaire neutre                          | Sous l'action principale ou dans l'appbar                     | Ne doit pas dominer `save` ou `validate`            |
| `back`     | Navigation, pas action métier              | Appbar, cible tactile stable                                  | Ne pas styliser comme CTA principal                 |
| `view`     | Consultation discrète                      | Lien ou bouton secondaire                                     | Ne doit pas ouvrir un mode édition                  |
| `open`     | Accès à un module/document                 | Principal seulement si c'est le prochain geste naturel        | Destination explicite                               |
| `send`     | Transmission                               | Bouton principal du bloc d'envoi, état `Envoi…`               | Confirmation si envoi externe ou irréversible       |
| `pay`      | Action financière distincte                | Montant et contexte visibles près du bouton                   | Ne pas confondre avec `validate`                    |
| `import`   | Action administrative secondaire           | Dans zone outils ou menu si l'espace manque                   | Ne pas concurrencer le formulaire                   |
| `export`   | Sortie de données non destructive          | Compact ou menu d'actions                                     | Format visible si plusieurs exports                 |
| `filter`   | Ajustement de vue                          | Bottom sheet si plusieurs filtres                             | Onglets/segments non métier à ignorer explicitement |
| `load`     | Rechargement, vérification, analyse        | Compact, spinner ou libellé court                             | Désactivé pendant l'opération                       |

## Priorité de migration

1. Sécuriser les actions à risque : `delete`, `reject`, `pay`.
2. Stabiliser les formulaires : `save`, `validate`, `cancel`.
3. Harmoniser les actions de volume : `new`, `send`, `import`, `export`.
4. Clarifier les parcours : `back`, `view`, `open`.
5. Marquer les contrôles non métier : `filter`, onglets, pagination, segments,
   switchs, lecteurs média.

## Règles mobile-first

- Sur mobile, le bouton principal d'un formulaire occupe la ligne complète ou
  une largeur centrée stable.
- Les actions destructrices ne doivent jamais être le premier bouton au pouce
  sauf dans une confirmation explicite.
- Les boutons d'une même intention gardent la même couleur, quel que soit le
  rôle utilisateur.
- Les libellés longs doivent se replier ou être raccourcis sans débordement.
- Les boutons icône ont un `aria-label` explicite.
- Pagination, onglets, segments, switchs et lecteurs média sont exclus de la
  taxonomie métier via `data-button-action-ignore`.

## Méthode de migration

1. Générer l'audit.
2. Classer les contrôles non reconnus : ajouter `dnActionButton="..."` ou
   `data-button-action-ignore`.
3. Remplacer les familles locales quand l'écran est repris : `dos-btn`,
   `md-btn`, `np-btn`, `ed-btn`, `mini-btn`, etc.
4. Vérifier l'écran sur mobile avant desktop.
5. Relancer l'audit et suivre la baisse du nombre de contrôles non classés.

Commande de référence :

```bash
node --experimental-strip-types scripts/ux/audit-buttons.ts --output=docs/product/07-design-ux/AUDIT_BOUTONS_ACTIONS.md
```

## Definition of Done

- Aucun nouveau bouton métier sans `dnActionButton` ou classification automatique fiable.
- Aucun bouton technique non métier sans `data-button-action-ignore`.
- Les actions `delete`, `reject` et `pay` restent visuellement distinctes.
- L'audit est régénéré si un template Angular est modifié dans une vague UX.
- Les tests du composant concerné et `check-docs-coherence.ts` passent.
