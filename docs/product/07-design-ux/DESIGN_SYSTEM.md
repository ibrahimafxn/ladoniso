---
id: DESIGN_SYSTEM
titre: Design System Donisô
version: 1.0
date: 2026-05-28
référence: [Material 3, Tokens DS]
owner: UX Lead + Lead Front
statut: REVIEW
---

# 🧩 Design System Donisô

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
