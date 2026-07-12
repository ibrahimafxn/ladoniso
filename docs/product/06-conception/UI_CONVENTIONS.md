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

## 2. Largeur de page — UNIQUE et mobile-first

- **Une seule largeur pour toutes les pages du router-outlet** :
  `max-width: var(--page-max-width)` (1180 px). `--page-max-width-narrow`
  n'est plus qu'un alias de compatibilité — ne plus l'utiliser.
- **Mobile-first** : ne jamais fixer de largeur de base — les pages font
  100 % de la largeur disponible ; le token n'agit que comme plafond sur
  grands écrans. Les media queries s'écrivent en `min-width` (base =
  mobile), pas en `max-width`.
- Jamais de largeur en dur (900px, 772px, 58rem…). Les modales, images et
  widgets internes gardent leurs contraintes propres.

## 3. En-têtes de page — convergence vers le shell mobile-first

Cible : le shell `np-appbar` + héro (`np-large-title premium-page-header`),
défini dans `src/native.scss`. Ne pas inventer d'autre motif.

### Recette de migration (validée sur bulletin-trimestre, inscriptions, sections, utilisateurs)

```html
<div class="page-container np-page">
  <header class="np-appbar no-print">
    <div class="np-appbar__row">
      <button type="button" class="np-appbar__back" (click)="goBack()">
        {{ ts.t('common.back') }}
      </button>
      <h1 class="np-appbar__title">{{ ts.t('xxx.title') }}</h1>
      <span class="np-appbar__action"></span>
    </div>
  </header>

  <!-- Héro : garder `page-header` si l'en-tête portait des actions -->
  <div class="np-large-title premium-page-header no-print" data-page-icon="…">
    <h1>{{ ts.t('xxx.title') }}</h1>
    <!-- <p>sous-titre</p> / actions éventuelles -->
  </div>

  <div class="xxx-contenu"><!-- ancien conteneur (garde ses paddings/largeur) -->
    … contenu existant inchangé …
  </div>
</div>
```

Côté TS : `private location = inject(Location);` (+ import `@angular/common`)
et `goBack(): void { this.location.back(); }`.

Points de vigilance : équilibrer les `</div>` après ajout du wrapper ; si le
composant stylait `.page-container` localement, renommer ce sélecteur (le
cadre est porté par le global `.page-container.np-page`).

### État d'avancement

- ✅ Déjà au shell : 23 pages (présences, pointage, sorties, bulletins, galerie, profil…).
- ✅ Migrées juillet 2026 : inscriptions, sections, utilisateurs, frais,
  agenda, cantine, acquis (appbar seul — en-têtes internes par audience
  conservés), annuaire, messages, referentiel, import-eleves,
  import-enseignants, parametres-ecole, sms-settings, emploi-du-temps,
  evaluations, journal, recherche, staff-aide-maison (appbar seule,
  héro interne conservé), eleves-list, suivi-journalier, animations,
  mes-droits. (sante était déjà au shell.)
- 🚫 Hors périmètre école (identité institutionnelle) : alertes réseau,
  supervision, pilotage national/territorial.
- ⏳ Reste à recenser : pages secondaires listées par
  `grep -rL "np-appbar" src/app/features/**/*.component.html | xargs grep -l premium-page-header`.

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
