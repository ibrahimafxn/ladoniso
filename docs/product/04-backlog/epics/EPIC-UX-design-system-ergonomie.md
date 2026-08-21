---
id: EPIC-UX
titre: Design System & Ergonomie unifiée
priorité: Haute
statut: En cours
owner: Ibrahima (PO)
date_creation: 2026-06-07
date_cible: 2026-09-30
stories_count: 9
points_total: 81
---

# 🎨 [EPIC-UX] Design System & Ergonomie unifiée

## Description

> L'application Doniso présente aujourd'hui une UI hétérogène : `RoleUiService` repeint
> toute l'interface selon le rôle via 7 palettes `data-accent` (famille en violet, enseignant
> en teal, ministère en vert, territoire en bleu…), un `styles.scss` monolithique de
> 13 341 lignes, ~15 classes de boutons ad-hoc redondantes et 54/89 composants à styles inline.
> Cet épic instaure un **design system factorisé à source unique** : mêmes couleurs pour les
> mêmes boutons et les mêmes panels **quel que soit le rôle**, le rôle n'étant plus signalé par
> la couleur mais par un **bandeau de contexte non-coloré** et la densité. Objectif : cohérence
> visuelle, accessibilité AA, maintenabilité et vitesse de développement des écrans à venir.

## Personas impactés

- Tous les personas — [Index personas](../../03-personas-parcours/INDEX.md)
- Parents, Enseignants/ATSEM, Direction école, DREN/IEPP, Ministère, Super-admin (toutes audiences `RoleUiService`)

## Parti pris produit (arbitrages validés 2026-06-07)

- **Uniformité des composants** : une seule palette de marque (palette ivoirienne `:root`).
  Boutons, panels, surfaces, sémantiques danger/succès/alerte **identiques pour tous les rôles**.
- **Différenciation rôle = non-colorée** : un bandeau/badge de contexte (« Espace famille »,
  « Direction », « DREN »…) dans le header + la densité (`simple`/`balanced`/`dense`).
  **Aucune couleur de composant ne change selon le rôle.**
- **Base technique** : factorisation du SCSS maison (tokens CSS + ITCSS + primitives `shared/ui`).
  Pas d'introduction d'Angular Material ni de Tailwind. Zéro réécriture des 89 composants en bloc.

## Objectifs métier

- Garantir une charte unique : 100 % des boutons primaires/secondaires/danger pilotés par des tokens (0 hex en dur dans les composants).
- Supprimer la divergence visuelle inter-rôles : les 7 `data-accent` couleur ramenés à 1 palette.
- Réduire la dette : découper `styles.scss` (13 341 lignes) en couches ITCSS budgétées et migrer les styles inline.
- Accélérer la production d'écrans via une librairie de primitives réutilisables.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Couleurs codées en dur (hex) dans `src/app/**` (hors tokens) | 0 | `stylelint` + grep CI |
| Palettes de couleurs distinctes selon le rôle | 1 (vs 7) | revue `styles.scss` |
| Classes de boutons publiques | 1 base + variants fermés (≤ 8) | inventaire SCSS |
| Composants à styles inline migrés | 100 % (54/54) | grep `styles:` / `styleUrls` |
| Contraste texte/fond des composants | AA (≥ 4.5:1) | audit a11y automatisé |
| Taille du plus gros fichier SCSS | < 1 500 lignes/couche | `wc -l` par couche ITCSS |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-UX-01](../user-stories/US-UX-01-tokens-canoniques.md) | Couche de tokens canonique unique (settings layer) | 🔴 Haute | 8 | Fait |
| [US-UX-02](../user-stories/US-UX-02-boutons-factorises.md) | Système de boutons factorisé (`.btn` + variants fermés) | 🔴 Haute | 8 | En cours |
| [US-UX-03](../user-stories/US-UX-03-uniformisation-cross-roles.md) | Uniformisation cross-rôles (suppression des 7 `data-accent` couleur) | 🔴 Haute | 8 | Fait |
| [US-UX-04](../user-stories/US-UX-04-bandeau-contexte-role.md) | Bandeau de contexte rôle non-coloré + densité conservée | 🟠 Moyenne | 5 | À démarrer |
| [US-UX-05](../user-stories/US-UX-05-primitives-shared-ui.md) | Librairie de primitives `shared/ui` | 🔴 Haute | 13 | À démarrer |
| [US-UX-06](../user-stories/US-UX-06-decoupage-itcss.md) | Découpage ITCSS de `styles.scss` | 🟠 Moyenne | 13 | À démarrer |
| [US-UX-07](../user-stories/US-UX-07-gouvernance-garde-fous.md) | Gouvernance & garde-fous | 🔴 Haute | 8 | À démarrer |
| [US-UX-08](../user-stories/US-UX-08-migration-styles-inline.md) | Migration des composants à styles inline | 🟠 Moyenne | 13 | À démarrer |
| [US-UX-09](../user-stories/US-UX-09-audit-boutons-actions.md) | Audit automatisé des boutons d'action | 🔴 Haute | 5 | En cours |

### Détail des critères d'acceptation (Gherkin)

**US-UX-01 — Couche de tokens canonique**
```
Étant donné le triple système actuel --color-* / --ui-* / --ios-*
Quand on consolide en une couche `_tokens.scss` à source unique (sémantique)
Alors chaque token de surface/texte/bordure/intent a une seule définition de référence
Et les anciens noms restent disponibles en alias dépréciés le temps de la migration.
```

**US-UX-02 — Système de boutons factorisé**
```
Étant donné les ~15 classes ad-hoc (.btn-bulk, .btn-plus, .btn-niveau-choice, .btn-delete…)
Et .btn-danger défini deux fois (lignes 1055 et 4345)
Quand on instaure `.btn` + variants fermés (--primary/--secondary/--ghost/--danger/--success, tailles --sm/--lg, --icon, --block)
Alors chaque variant mappe exclusivement des tokens d'intent
Et les classes ad-hoc sont remplacées ou aliasées vers le système unique.
```

**US-UX-03 — Uniformisation cross-rôles**
```
Étant donné les 7 blocs html[data-accent='…'] qui repeignent --color-primary, --ui-primary, --color-nav-bg…
Quand on ramène toutes les audiences à la palette de marque unique
Alors un même bouton/panel a la même couleur pour un parent, un enseignant, un directeur, une DREN
Et le conflit d'écriture root.dataset['accent'] entre RoleUiService et PreferencesService est résolu (une seule source de vérité).
```

**US-UX-04 — Bandeau de contexte non-coloré**
```
Étant donné qu'on supprime la signalétique couleur par rôle
Quand un utilisateur est connecté
Alors un badge/bandeau header affiche son contexte ("Espace famille", "Direction", "DREN"…) sans changer aucune couleur de composant
Et la densité (simple/balanced/dense) reste pilotée par data-role-density.
```

**US-UX-07 — Gouvernance**
```
Étant donné le design system en place
Quand un développeur écrit une couleur hex en dur dans un composant
Alors stylelint échoue en CI
Et une page de référence (galerie des primitives + tokens) documente l'usage
Et le contraste des composants est vérifié AA automatiquement.
```

**US-UX-09 — Audit boutons**
```gherkin
Étant donné les familles historiques de boutons dispersées dans les templates Angular
Quand l'audit boutons est lancé
Alors un rapport recense les contrôles par intention métier
Et les boutons non classés deviennent une liste de migration priorisée.
```

## Dépendances

- **Internes** : `RoleUiService` (`src/app/core/services/role-ui.service.ts`), `PreferencesService`
  (`src/app/core/services/preferences.service.ts`, `preferences-panel`), `styles.scss`,
  `shared/` (nav, hero, bottom-nav, toast, pagination…).
- **Transverse** : touche tous les épics front (EPIC-ENS, EPIC-MVOC, EPIC-MOB, EPIC-PUSH…) → à séquencer tôt pour éviter la double-migration.
- **Externes** : aucune (pas de nouvelle dépendance UI).

## Risques

- **Régression visuelle de masse** : la suppression des accents touche tout l'écran de chaque rôle → migrer par vagues, screenshots de référence avant/après.
- **Angle mort CI** : le job front ne compile pas les templates (`ng build` absent en CI) → erreurs de template non détectées ; lancer `ng build` en local après chaque vague (cf. mémoire `ci-gap-frontend-build`).
- **Churn du lint backend/SCSS** : `eslint --fix`/`stylelint --fix` peuvent reformater large → ne stager que les fichiers concernés (cf. mémoire `backend-lint-fix-churn`).
- **Perte du repère « où suis-je »** : compensé par le bandeau de contexte US-UX-04.
- **Régression mobile-first** : préserver `styles-mobile-first-implementation.scss` et les heroes parents/staff.

## Notes

- Mobile-first prioritaire : parents/enseignants/élèves utilisent surtout leur téléphone.
- Séquencement recommandé : US-UX-01 → US-UX-02 → US-UX-03 → US-UX-05 (socle), puis US-UX-04/07 (signalétique + garde-fous), puis US-UX-06/08 (refactor de fond, en continu).
- Code factorisé de référence (tokens, `.btn`, `role-ui` sans repaint, structure ITCSS, primitive `UiButton`) cadré au lancement de l'épic.
