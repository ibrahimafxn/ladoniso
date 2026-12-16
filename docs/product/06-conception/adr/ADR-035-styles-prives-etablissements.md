---
id: ADR-035
titre: Catalogue de styles privés attribués aux établissements
statut: Accepted
---

# ADR-035 — Styles privés attribués aux établissements

## Décision

Les styles publics existants restent disponibles selon `School.allowedThemePresets`.
Un style privé est déclaré dans `backend/src/schools/school-theme-catalog.ts` avec
les identifiants Mongo permanents des établissements bénéficiaires. Il n'est jamais
attribué à partir du nom, du slug ou d'une donnée envoyée par le navigateur.
Le serveur ajoute les styles attribués aux choix disponibles de leur bénéficiaire
et rejette toute sélection ou activation par un autre établissement, y compris
via la supervision. La direction peut choisir un style, mais ne peut pas modifier
ses droits aux styles publics. Les attributions privées sont administrées dans le
catalogue serveur, et ne sont pas désactivables dans le formulaire de supervision.

Le premier style, `clair-de-lune`, porte le nom « Clair de lune » et appartient à
l'école `6b19e6a83e4bb8ed148fda2f`. Le catalogue constitue la source de droits ;
aucune migration ni modification du document existant n'est nécessaire pour
rendre le choix disponible. L'école conserve son style courant jusqu'à une
sélection explicite dans Paramètres de l'école → Identité visuelle → enregistrer.

Les utilisateurs de l'établissement peuvent également sélectionner le style dans
Préférences → Style. Ce choix personnel est mémorisé par école et par compte,
s'applique immédiatement au conteneur du tenant et ne modifie pas le choix
partagé de l'école. Le sélecteur et le rendu effectif utilisent les droits du
branding serveur ; un style sans droit est ignoré même s'il est présent dans le
stockage local. Les autres établissements ne voient pas ce choix.

Le catalogue frontend `frontend/src/app/core/services/school-theme-catalog.ts`
centralise palettes, intitulés et descriptions. Le service de thème et le sélecteur
utilisent ce catalogue. En l'absence de droits explicites fournis par le serveur,
le frontend ne considère que les styles publics. Les couleurs restent appliquées
au conteneur du tenant conformément à [ADR-020](ADR-020-cross-platform-tenant-theme.md).

## Réutilisation

Pour une nouvelle école :

1. Ajouter l'identifiant du style aux types/énumérations backend et frontend, sans
   l'ajouter aux listes de styles publics par défaut.
2. Déclarer son attribution à l'identifiant permanent vérifié de l'école dans le
   catalogue backend.
3. Ajouter sa palette complète, son nom et sa description au catalogue frontend,
   ainsi qu'une adaptation sombre dans le service de thème si nécessaire.
4. Ajouter, si besoin, des finitions CSS sous le sélecteur
   `.app-body[data-school-theme='identifiant-du-style']`, jamais sous `:root`.
5. Vérifier le choix autorisé, le refus inter-écoles et les modes accessibles.

## Identité et ergonomie

La palette Clair de lune reprend le bleu `#075f89`, le bleu profond `#073f5c`,
les surfaces crème et les tons clairs du [site officiel](https://clairdeluneci.com/).
Les accents rose, vert et jaune proviennent du logo existant dans les assets.
Les variantes sombres et contrastées conservent la lisibilité. Le sélecteur propose
des boutons avec aperçu, état annoncé, focus visible et disposition en une colonne
sur téléphone, puis en grille sur grand écran. Le thème alimente aussi la couleur
PWA et la barre native via les mécanismes existants.

Les bandeaux partagés (accueil direction et en-têtes métier) acceptent le token
`--school-banner-background`. Clair de lune le définit à partir des bleus de
navigation ; ses conteneurs utilisent `--school-panel-background` et ses actions
les tokens `--dn-btn-*`. Les dégradés verts historiques restent les valeurs de
repli des établissements sans personnalisation. Ces tokens sont définis dans
le conteneur du tenant et suivent aussi les palettes sombres et contrastées.


## Contrat commun des surfaces

Les styles privés actuels et futurs partagent `frontend/src/school-theme-surfaces.scss`,
chargé par la feuille des styles personnalisés. Les couleurs sont dérivées des tokens
résolus du tenant, y compris les modes sombre et contrasté. Aucun nom d'école ni
sélecteur de tableau de bord n'est nécessaire dans ce contrat.

Les vues déclarent l'intention de leur surface :

```html
<main data-school-surface="page">
  <header data-school-surface="hero">…</header>
  <section data-school-surface="panel">…</section>
</main>
```

- `page` : fond et texte du thème actif ;
- `hero` : dégradé de marque, texte clair et ombre commune ;
- `panel` : surface claire ou sombre, bordure et texte de contenu.

Ce contrat couvre les tableaux directeur, enseignant, parent et surveillance,
ainsi que les bandeaux des écrans opérationnels de l'école (présences, pointage,
sorties, agenda, acquis, bulletins, pilotage et parcours parents). Les couleurs
sémantiques d'erreur, d'avertissement et de présence restent distinctes des couleurs
de marque. Les styles publics Standard et Premium conservent leurs finitions
historiques ; une nouvelle identité privée bénéficie automatiquement du contrat
quand elle est ajoutée au catalogue, sans copie des règles CSS de Clair de lune.
