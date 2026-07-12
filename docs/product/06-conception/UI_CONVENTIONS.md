# Conventions UI — Doniso ENT

> Référence courte pour que toute nouvelle page naisse conforme.
> Objectif : chaque école voit SON identité (thème) sur TOUTES les pages,
> avec les mêmes largeurs, en-têtes et composants de base.

## 1. Couleurs : tokens obligatoires, jamais de hex en dur

Les thèmes par école (Ladonisô, JIN-A, Hills View…) et par audience
(école / enseignant / famille) surchargent les variables CSS globales
(`styles.scss`, `app.scss`). Toute couleur codée en dur casse ce système.

| Usage                       | Token                                                        |
| --------------------------- | ------------------------------------------------------------ |
| Accent de marque            | `--color-primary` / `-dark` / `-light`                       |
| Accent secondaire           | `--color-secondary`, `--color-accent`                        |
| Succès / alerte / danger    | `--color-success` / `--color-warning` / `--color-danger`     |
| Texte / texte secondaire    | `--color-text` / `--color-text-light`                        |
| Fonds                       | `--color-bg` (page), `--color-surface` (carte), `--color-surface-alt`, `--color-surface-strong` |
| Bordures                    | `--color-border`                                             |
| Ombres                      | `--shadow`, `--shadow-md`                                    |

Pattern recommandé dans un composant (alias locaux → tokens) :

```scss
:host {
  /* Palette alignée sur le thème de l'école (tokens globaux). */
  --brand: var(--color-primary);
  --muted: var(--color-text-light);
  --border: var(--color-border);
  --radius: 14px;
}
```

Nuances intermédiaires : `color-mix(in srgb, var(--color-text) 72%, var(--color-text-light))`.

**Exceptions légitimes** (identité propre, ne pas thémer) : pilotage
national / carte scolaire (couleurs institutionnelles CI), carnet
numérique ministériel, pages légales/marketing, portails de connexion.
Les accents *différenciants* (types d'événements agenda, genre élève,
statuts présence cantine/bleu…) restent des couleurs dédiées.

## 2. Largeurs de page

- Flux vertical (formulaires, listes simples) : `max-width: var(--page-max-width-narrow)` (820 px).
- Pages larges (tableaux, dashboards) : `max-width: var(--page-max-width)` (1180 px).
- Jamais de largeur en dur (900px, 720px…). Les modales/médias gardent leurs contraintes propres.

## 3. En-têtes de page — deux conventions reconnues

1. `premium-page-header` (+ `data-page-icon="…"`) — pages de gestion.
2. Shell mobile-first `np-appbar` + héro (`np-large-title premium-page-header`) — parcours quotidiens (présences, pointage, sorties, bulletins…).

Ne pas inventer de troisième motif. Cible long terme : convergence vers le
shell mobile-first (utilisateurs majoritairement sur téléphone).

## 4. Composants récurrents

- Carte/section : fond `--color-surface`, bordure `--color-border`, rayon 14–18 px, ombre `--shadow-md`.
- Champs de formulaire : label au-dessus (petites capitales, `--color-text-light`), focus `--color-primary` + halo `color-mix(… 18%, transparent)`.
- Boutons primaires : fond `--color-primary`, hover `--color-primary-dark`, états `:disabled` explicites.
- États vides : message + action, jamais un panneau muet.

## 5. Langue

- Textes utilisateur via i18n (`fr/en/ar.json`) — le français est correctement
  accentué (audit juillet 2026 : conforme). Pas de chaînes UI en dur dans les
  templates hors interpolations.

## 6. Année scolaire

- Toute page dépendante de la période utilise `AnneeScolaireActiveService`
  (année ACTIVE configurée de l'école, repli contexte) — jamais
  `currentSchoolYear()` seul, jamais d'année en dur.
