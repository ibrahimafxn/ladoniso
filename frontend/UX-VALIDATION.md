# Validation UX de DONISÔ

## Développer une page

- Sous le cadre authentifié, garder une racine data-module-page et une seule gouttière. Réserver les largeurs fixes aux feuilles imprimables.
- Utiliser header[dnModuleBar] avec un seul h1 par page. Pour un parcours explicite, fournir un lien relatif à l’école et conserver les filtres autorisés. Vérifier les rôles dans app.routes.ts.
- Utiliser header[dnModuleBanner], projeter les actions dans .module-banner__actions et le pied dans [dnBannerFooter]. Conserver les couleurs du thème actif.
- Sur un tableau large, placer data-scroll-table, tabindex="0", role="region" et un nom traduit sur le conteneur. Définir scope sur les en-têtes.
- Tester les messages d’erreur, les états vides et le focus clavier avec une largeur de 320 px. Vérifier le sens RTL et les boutons de 44 px.
- Pour une école supplémentaire, privilégier TenantThemeService et les palettes autorisées. Vérifier que le changement d’école ne conserve ni les couleurs ni les liens précédents.

## Contrôles depuis frontend

~~~sh
node --test scripts/ux-contracts.test.mjs
npm test -- --runInBand bulletin.component.export.spec.ts module-bar.component.spec.ts tenant-theme.service.spec.ts
npm run build
~~~

Les contrôles Node lisent les gabarits. Les tests Jest simulent les services et le dialogue. Vérifier également l’ouverture réelle, Échap, le retour du focus, une erreur réseau suivie d’une nouvelle tentative et le PDF imprimé.

## Captures locales

Sur une instance de démonstration locale, avec Playwright et Chromium disponibles, utiliser une école de test et uniquement des données fictives. Remplacer le slug et choisir les modules accessibles au compte.

~~~sh
node scripts/ux-browser.cjs http://localhost:4200/ecole-test/logiciel/ evaluations bulletin-trimestre emploi-du-temps frais
node scripts/ux-browser.cjs http://localhost:4200/ecole-test/logiciel/ bulletins
~~~

La première commande cible la direction, la seconde un parent. Suivre la demande de connexion dans le navigateur. Les captures et rapport.json restent dans un dossier temporaire différent à chaque exécution. Le script signale les redirections, les débordements, les petites cibles de retour et les écarts de plus de 1 px entre les barres. Il ne compare pas automatiquement les pixels.

Rejouer pour deux établissements, en modes clair et sombre, puis en contraste élevé. Comparer les captures aux références validées pour le même rôle et le même thème. Inspecter séparément les variantes Aurore, les tableaux de bord et les vues imprimables. Vérifier que le défilement horizontal se limite aux tableaux et que le dernier champ reste atteignable au clavier.
