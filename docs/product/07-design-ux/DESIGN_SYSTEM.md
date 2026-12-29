---
id: DESIGN_SYSTEM
titre: Design System DONISO
version: 1.2
date: 2026-12-09
référence: [Material 3, Tokens DS]
owner: UX Lead + Lead Front
statut: REVIEW
---

# 🧩 Design System DONISO
Voir la [feuille de route UX/UI](../05-roadmap/ROADMAP_UX_UI.md) pour le contrat des pages et la migration multi-école.

## Identité de la plateforme

Le nom public de l'application est **DONISO**, « la maison du savoir » en
bambara. Son logo source est le fichier
[doniso-logo.jpg](../../../frontend/src/assets/icons/doniso-logo.jpg).

Chaque école utilise ce logo par défaut. Un logo téléversé dans les paramètres
de l'établissement devient prioritaire pour sa connexion, sa navigation et
son manifeste PWA. Un logo personnalisé indisponible revient au logo DONISO.
Le nom et le logo configurés d'une école ne sont pas remplacés par ceux d'une
autre école lors d'un changement de session.

Les paramètres montrent le logo par défaut avant tout téléversement. La photo
de profil d'un utilisateur et le visuel de fond de connexion sont des images
distinctes du logo de l'établissement.

### Bibliothèque de styles par école

Les palettes de marque sont des presets partagés définis dans
`frontend/src/app/core/services/school-theme-catalog.ts`. La supervision peut
ajouter un preset au pack d'une école et en choisir le défaut ; seuls les
presets activés sont proposés aux utilisateurs du tenant. Les droits du pack
sont administrés par `SUPER_ADMIN`, sans rapprochement par nom ou slug.
`DS Dabo` utilise une identité rouge signature, bleu nuit et or, avec des
neutres dérivés de cette palette.

Les icônes web/PWA, favicons, icônes natives et écrans de lancement sont dérivés
du même fichier source avec `node frontend/scripts/sync-brand-assets.mjs`,
depuis la racine du dépôt, après installation des dépendances backend
(`sharp`). Les identifiants des applications natives et des PWA restent stables.

Les adresses des services déployés et les slugs existants des établissements
conservent leurs valeurs ; un renommage de marque ne constitue pas une
migration de domaine ou de données.

## 1. Tokens (Design Tokens W3C-like)

### 1.1 Couleurs

```css
:root {
  /* Primary — Bleu Donisô */
  --color-primary-50:  #E3F2FD;
  --color-primary-100: #BBDEFB;
  --color-primary-200: #90CAF9;
  --color-primary-300: #64B5F6;
  --color-primary-400: #42A5F5;
  --color-primary-500: #2196F3; /* base */
  --color-primary-600: #1E88E5;
  --color-primary-700: #1976D2; /* CTA hover */
  --color-primary-800: #1565C0;
  --color-primary-900: #0D47A1;

  /* Sémantique */
  --color-success: #2E7D32;     /* présent */
  --color-warning: #ED6C02;     /* retard */
  --color-danger:  #D32F2F;     /* absent / alerte */
  --color-info:    #0288D1;     /* notification */

  /* Neutres */
  --color-neutral-0:   #FFFFFF;
  --color-neutral-50:  #FAFAFA;
  --color-neutral-100: #F5F5F5;
  --color-neutral-200: #EEEEEE;
  --color-neutral-300: #E0E0E0;
  --color-neutral-400: #BDBDBD;
  --color-neutral-500: #9E9E9E;
  --color-neutral-600: #757575;
  --color-neutral-700: #616161;
  --color-neutral-800: #424242;
  --color-neutral-900: #212121;

  /* Backgrounds */
  --color-bg-default: var(--color-neutral-50);
  --color-bg-paper:   var(--color-neutral-0);
  --color-bg-disabled:var(--color-neutral-200);
}
```

### 1.1.1 Boutons d'action métier

Le frontend maintient une grammaire couleur par intention d'action pour éviter que deux boutons portant le même rôle visuel changent de couleur selon la page. Les classes `btn-action--*` s'ajoutent aux primitives existantes `btn-primary`, `btn-secondary` ou `btn`.

Depuis le 18 juillet 2026, le modèle appliqué est la directive Angular standalone `ActionButtonDirective` avec l'attribut `dnActionButton`. Chaque composant déclarant des boutons métier doit importer la directive puis poser `dnActionButton="new"`, `dnActionButton="save"`, `dnActionButton="delete"`, etc. Quand l'intention est évidente dans le libellé, `dnActionButton` sans valeur active le mode automatique.

Les boutons de navigation, pagination, sélection, lecture média ou changement de vue qui ne portent pas une action métier doivent être marqués `data-button-action-ignore`. Le shell Angular ne scanne plus le DOM : il n'y a plus de `MutationObserver` global pour recolorer les boutons après navigation. Cette stratégie rend le comportement déterministe, réduit le bundle initial et évite les boucles de mutation.

La stratégie de migration est détaillée dans
[`STRATEGIE_ERGONOMIE_BOUTONS.md`](STRATEGIE_ERGONOMIE_BOUTONS.md). L'inventaire
reproductible des boutons est généré dans
[`AUDIT_BOUTONS_ACTIONS.md`](AUDIT_BOUTONS_ACTIONS.md) par
`scripts/ux/audit-buttons.ts`. Il sert de backlog opérationnel pour réduire les
classes locales (`dos-btn`, `md-btn`, `np-btn`, `ed-btn`...) et détecter les
boutons à classifier explicitement.

| Intention | Classe | Couleur de référence | Usage |
|-----------|--------|----------------------|-------|
| Nouveau / Nouvelle / Nouvel | `btn-action--new` | dégradé primaire → accent ; thème Ladonisô : jaune `#FFD600` → `#F0AD00` | création d'un nouvel objet métier |
| Importer | `btn-action--import` | bleu clair `#EEF6FF`, texte `#135C96` | chargement de données externes |
| Exporter | `btn-action--export` | vert clair `#F0FDF4`, texte `#166534` | extraction CSV, Excel, PDF |
| Enregistrer | `btn-action--save` | primaire Donisô | sauvegarde de formulaire |
| Modifier | `btn-action--edit` | orange clair `#FFF7ED`, texte `#9A3412` | édition d'une donnée existante |
| Supprimer | `btn-action--delete` | danger `--color-danger` | suppression irréversible ou sensible |
| Valider | `btn-action--validate` | succès `--color-success` | validation pédagogique, administrative ou paiement |
| Refuser | `btn-action--reject` | rouge clair `#FEF2F2`, texte `#991B1B` | refus administratif, rejet de justificatif ou décision négative |
| Annuler | `btn-action--cancel` | neutre clair `#F8FAFC`, texte `#475569` | abandon de saisie ou retour d'état |
| Retour | `btn-action--back` | neutre clair `#F8FAFC`, texte `#334155` | retour de navigation dans un parcours |
| Voir / consulter | `btn-action--view` | bleu très clair `#F0F9FF`, texte `#075985` | consultation de détail sans mutation |
| Ouvrir / accéder | `btn-action--open` | bleu clair `#EEF6FF`, texte `#135C96` | ouverture de module, document ou espace |
| Envoyer / transmettre | `btn-action--send` | vert très clair `#ECFDF5`, texte `#047857` | envoi de message, document ou identifiants |
| Payer / encaisser | `btn-action--pay` | ambre clair `#FFFBEB`, texte `#92400E` | paiement, encaissement ou versement |
| Filtrer | `btn-action--filter` | violet clair `#F5F3FF`, texte `#5B21B6` | filtres et segments de vue |
| Charger / Actualiser | `btn-action--load` | bleu clair `#EFF6FF`, texte `#1D4ED8` | rechargement de liste ou synchronisation |

Règle d'icône : tout bouton libellé `Nouveau`, `Nouvelle` ou `Nouvel` doit afficher une icône `+` avant le texte. Cette icône est générée par `ActionButtonDirective`; les templates ne doivent pas ajouter manuellement `btn-action__icon`. Si le bouton bascule vers `Annuler`, l'icône `+` disparaît automatiquement.

Exemples :

```html
<button class="btn-primary" dnActionButton="new">Nouvel événement</button>
<button class="btn-secondary" dnActionButton="export">Export CSV</button>
<button class="btn-primary" [dnActionButton]="editing() ? 'save' : 'new'">
  {{ editing() ? 'Enregistrer' : 'Nouveau dossier' }}
</button>
<button class="pg-btn" data-button-action-ignore>2</button>
```

Pour l'école Ladonisô, les actions de création dans les bandeaux premium et les boutons `btn-action--new` utilisent le jaune premium de marque. Cette règle garantit l'hégémonie visuelle demandée pour les boutons de même genre tout en conservant les couleurs de danger, validation, import et export.

### 1.2 Typographie

```css
:root {
  --font-family-base: 'Inter', system-ui, -apple-system, sans-serif;
  --font-family-mono: 'JetBrains Mono', monospace;

  /* Échelle */
  --font-size-overline: 0.75rem;  /* 12 */
  --font-size-caption:  0.875rem; /* 14 */
  --font-size-body:     1rem;     /* 16 */
  --font-size-title:    1.125rem; /* 18 */
  --font-size-headline: 1.5rem;   /* 24 */
  --font-size-display:  2rem;     /* 32 */

  /* Poids */
  --font-weight-regular:  400;
  --font-weight-medium:   500;
  --font-weight-semibold: 600;
  --font-weight-bold:     700;

  /* Line-height */
  --line-height-tight:   1.2;
  --line-height-normal:  1.5;
  --line-height-relaxed: 1.75;
}
```

### 1.3 Espacements (échelle 4px)

```css
:root {
  --space-0: 0;
  --space-1: 0.25rem;  /* 4  */
  --space-2: 0.5rem;   /* 8  */
  --space-3: 0.75rem;  /* 12 */
  --space-4: 1rem;     /* 16 */
  --space-5: 1.25rem;  /* 20 */
  --space-6: 1.5rem;   /* 24 */
  --space-8: 2rem;     /* 32 */
  --space-10: 2.5rem;  /* 40 */
  --space-12: 3rem;    /* 48 */
  --space-16: 4rem;    /* 64 */
}
```

### 1.4 Rayons / élévations

```css
:root {
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-full: 9999px;

  --shadow-1: 0 1px 2px rgba(0,0,0,0.06), 0 1px 1px rgba(0,0,0,0.04);
  --shadow-2: 0 2px 6px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04);
  --shadow-3: 0 6px 16px rgba(0,0,0,0.10), 0 2px 4px rgba(0,0,0,0.06);
  --shadow-4: 0 12px 24px rgba(0,0,0,0.12), 0 4px 8px rgba(0,0,0,0.06);
}
```

### 1.5 Animations / motion

```css
:root {
  --motion-fast:   150ms;
  --motion-normal: 250ms;
  --motion-slow:   400ms;
  --motion-ease-out: cubic-bezier(0, 0, 0.2, 1);
  --motion-ease-in:  cubic-bezier(0.4, 0, 1, 1);
}
```

### 1.6 Breakpoints responsive

```css
:root {
  --bp-xs: 0;
  --bp-sm: 600px;
  --bp-md: 900px;
  --bp-lg: 1200px;
  --bp-xl: 1536px;
}
```

## 2. Bibliothèque de composants

### 2.1 Inventaire (Angular Components)

| Composant | Statut | Variantes |
|-----------|--------|-----------|
| `dn-button` | ✅ | primary, secondary, text, danger |
| `dn-input` | ✅ | text, email, password, tel, search |
| `dn-textarea` | ✅ | autoexpand |
| `dn-select` | ✅ | single, multi, search |
| `dn-checkbox` | ✅ | — |
| `dn-radio` | ✅ | — |
| `dn-switch` | ✅ | — |
| `dn-card` | ✅ | elevated, outlined |
| `dn-badge` | ✅ | success, warning, danger, info |
| `dn-avatar` | ✅ | image, initials, fallback |
| `dn-list-item` | ✅ | clickable, swipeable |
| `dn-tabs` | ✅ | scrollable mobile |
| `dn-modal` | ✅ | confirm, form |
| `dn-bottom-sheet` | ✅ | mobile-only |
| `dn-toast` | ✅ | success/error/info |
| `dn-skeleton` | ✅ | text, avatar, card |
| `dn-empty-state` | ✅ | — |
| `dn-app-bar` | ✅ | top, bottom |
| `dn-fab` | ✅ | mini, regular |
| `dn-data-table` | ⏳ | desktop |
| `dn-chart` | ⏳ | bar, line, donut (dashboards) |

### 2.2 Composants métier Donisô

| Composant | Rôle |
|-----------|------|
| `dn-presence-cell` | Cellule P/A/R/J avec couleur + icône |
| `dn-eleve-card` | Carte élève (photo, classe, statut) |
| `dn-classe-summary` | Synthèse classe (effectif, présent du jour) |
| `dn-alerte-card` | Card alerte avec sévérité |
| `dn-bulletin-pdf-viewer` | Visualiseur PDF bulletin |
| `dn-consent-toggle` | Toggle de consentement (audit) |
| `dn-qr-scanner` | Scanner QR mobile |
| `dn-audio-recorder` | Enregistreur message vocal |

## 3. Documentation des composants

Hébergée dans **Storybook** :
- URL interne : `storybook.doniso.internal`
- Chaque composant = stories : default, variants, edge cases, a11y.
- Tests visuels (Chromatic ou équivalent open-source).

## 4. Versionning

- Versionning SemVer du DS (ex: `@doniso/ds@1.4.2`).
- Changelog tenu.
- Breaking changes : migration documentée.

## 5. Gouvernance

- **Owner** : UX Lead + Lead Front
- **Contributeurs** : tous les développeurs (PR welcome)
- **Process** :
  1. Proposition (issue Storybook ou doc)
  2. Validation Owner + 1 dev senior
  3. Implémentation + tests + a11y
  4. Documentation Storybook
  5. Release

## 6. Internationalisation (i18n)

- Bibliothèque : `@ngx-translate/core`
- Langues v1 : `fr-CI` (français Côte d'Ivoire)
- Langues v2 (R2.0) : à définir (dioula, baoulé en audio)
- Pluriels, dates, nombres : formatage local (Intl)

## 7. Dark mode (R1.5)

- Tokens dupliqués `--color-bg-default-dark`, etc.
- Switch utilisateur dans préférences.
- Respect du `prefers-color-scheme` au premier chargement.

## 8. Accessibilité (résumé — détail dans ACCESSIBILITE_WCAG.md)

- Tous composants WCAG 2.2 AA
- Tests axe-core en CI
- Documentation a11y dans Storybook
- Tailles tactiles ≥ 44×44px
- Focus visible obligatoire

## 9. Performance composants

- Tree-shaking activé (composants importés à la demande)
- Lazy-load des composants lourds (data-table, chart)
- Bundle DS isolé (< 50 KB gzip core)

## 10. Roadmap DS

| Version | Contenu | Date cible |
|--------|---------|-----------|
| v1.0 | Composants core + tokens | 2026-07 |
| v1.1 | Composants métier Donisô | 2026-09 |
| v1.2 | Charts pour dashboards | 2026-10 |
| v1.5 | Dark mode | 2026-12 |
| v2.0 | i18n multi-langues | 2027 |

## Liens

- [DESIGN_PRINCIPLES](DESIGN_PRINCIPLES.md)
- [ACCESSIBILITE_WCAG](ACCESSIBILITE_WCAG.md)
- [WIREFRAMES](WIREFRAMES.md)
- Storybook (à publier) : TBD
