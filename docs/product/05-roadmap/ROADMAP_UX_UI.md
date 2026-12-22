---
id: ROADMAP-UX-UI
titre: Harmonisation UX/UI du thème standard
version: 1.0
date: 2026-12-22
statut: En cours
owner: PO Doniso + UX Lead + Lead Front
---

# Une interface commune à toutes les écoles

Le thème `standard-doniso` doit permettre à un parent, un enseignant ou un élève de retrouver le titre, le retour et l’action principale au même endroit sur chaque écran. La direction conserve sa grille historique de raccourcis avec icônes et libellés. Les écoles héritent des corrections par défaut.

## Point de départ

Depuis la racine, lancer `node frontend/scripts/audit-ui.mjs --details`. Au 22 décembre, sur 71 gabarits de fonctionnalités utilisant `dnModuleBar`, 34 déclarent `data-module-page` et 68 comportent un marqueur de bandeau. Examiner en priorité Bulletin, Mon activité et Paiement retour. Un écran de confirmation peut légitimement rester compact. Ces chiffres mesurent le balisage source, sans garantir le rendu ni couvrir toutes les routes.

Le premier lot centralise le retour historique, les classes de la barre et les finitions du bandeau standard. Le script signale les anciennes copies de la méthode et des classes. Le deuxième lot introduit `header[dnModuleBanner]` dans 12 gabarits. Il couvre Pointage, Cahier, Emploi du temps, les vues parent et personnel d’Aide à la maison, Galerie, Grilles tarifaires, Pilotage, Résidence des données, File DSAR, Registre IA et EWS. La validation visuelle des parcours connectés reste ouverte.

## Avancement du troisième lot

| Indicateur statique | Avant | Après |
|---|---:|---:|
| Gabarits avec barre et cadre commun | 34/71 | 71/71 |
| Gabarits avec marqueur de bandeau | 68/71 | 69/71 |
| Gabarits utilisant le composant de bandeau | 12 | 13 |
| Rangées de champs avec `dn-fields` | 26 | 36 |
| Régions `table-wrap` nommées et focusables | 3/13 | 13/13 |

Mon activité utilise la catégorie comme icône et le nom de l’activité comme titre de bandeau. Deux exceptions conservent une présentation compacte. Bulletin regroupe la barre et les commandes hors impression, en laissant la feuille à part. Paiement retour annonce directement le statut dans son h1 dynamique.

L’audit renvoie un code d’erreur si le cadre manque, si les anciennes copies de retour réapparaissent ou si une région de tableau contrôlée perd sa référence de titre ou son accès clavier. Il couvre les gabarits de fonctionnalités identifiés par la barre et les conteneurs de classe exacte `table-wrap`. Vérifier séparément les tableaux spécialisés, les pages sans barre et le comportement des composants rendus.

Pour les formulaires, utiliser `.form-row.dn-fields` avec des enfants `.form-group`. Réserver les variantes `--compact` et `--wide` à la répartition des champs sur grand écran. Associer chaque label au contrôle, y compris dans les créneaux répétés. Réutiliser `.form-actions` pour les boutons de validation et d’annulation. Le prochain contrôle porte sur les erreurs de saisie, le focus après soumission et le rendu sur téléphone.

## Ordre de livraison proposé

| Étape | Responsable | Travail et dépendance | Critère de sortie |
|---|---|---|---|
| P0 · Semaine 1 | UX + Front | Après l’inventaire initial, croiser routes, rôles, gabarits et thèmes. Capturer Pointage, Cahier, Emploi du temps, Aide maison et l’accueil direction. | Chaque route possède un modèle ou une exception motivée. Valider les références sur téléphone. |
| P0 · Semaine 2 | Front + QA | À partir des références, extraire le bandeau commun avec emplacement pour actions. Migrer les quatre pages pilotes. | Un seul h1 visible, aucun titre répété, retour et espacements identiques dans les quatre parcours. |
| P1 · Semaine 3 | Front + UX | Réutiliser le cadre validé pour Galerie, Grilles tarifaires, Pilotage, Résidence des données et File DSAR. Puis traiter les autres routes par rôle. | Les 37 gabarits sans marqueur de cadre sont migrés ou justifiés. Vérifier les destinations et filtres au retour. |
| P1 · Semaine 4 | Front + Produit | Sur les modèles stabilisés, mutualiser les champs, erreurs, confirmations, listes et états asynchrones. | Une création, une recherche et une correction d’erreur réussissent au clavier et au toucher dans chaque famille de pages. |
| P2 · En continu | QA + Lead Front | Après validation des références, intégrer audit et comparaisons visuelles à la CI. Supprimer les anciennes règles par lot. | Aucun doublon réintroduit, aucune différence visuelle inexpliquée sur les références. |

## Contrat de conception et de code

| Élément | Règle commune |
|---|---|
| Cadre | Conserver le repère principal du shell. Placer `data-module-page` sur le conteneur. Utiliser `--school-gutter` et `--module-gap` pour les marges et le rythme vertical. |
| Navigation | `header[dnModuleBar]` porte les classes de présentation. Utiliser `backLink` et `backQueryParams` pour une destination connue, `(back)` pour un traitement métier, sinon l’historique. Prévoir un lien interne au tenant pour les entrées directes. |
| Titres | Avec `[primaryHeading]="true"`, la barre contient le h1. Donner au bandeau un h2 contextuel, par exemple « Arrivées et départs » sous « Pointage ». Si le h1 est dans le bandeau, réserver la barre à la navigation. Utiliser h2 puis h3 pour les sections. |
| Bandeau | Utiliser `<header dnModuleBanner="📚">` avec un h2 et une description facultative. Le composant génère le cadre et la zone de texte. Projeter les contrôles dans `.module-banner__actions` et les onglets dans `[dnBannerFooter]` sur toute la largeur. Poppins, graisse 800, taille fluide de 1,25 à 1,5 rem, interligne 1,25. Autoriser les retours à la ligne. Les actions passent sous le texte sur téléphone. |
| Actions | Lien pour naviguer, bouton pour agir, type explicite. Une action principale visible, cibles de 44 × 44 px minimum et focus visible. Donner un nom accessible aux icônes seules et masquer les pictogrammes décoratifs aux lecteurs d’écran. |
| Formulaires et listes | Réutiliser `.form-row.dn-fields`, label associé au champ et erreur liée par aria-describedby. Une colonne en premier, filtres repliables, pagination et tableaux avec en-têtes. Limiter le défilement horizontal aux données tabulaires. |
| États | Réserver la place du chargement, annoncer les résultats avec role=status, proposer une action si la liste est vide et une reprise après erreur. Conserver la saisie et signaler les erreurs autrement que par la couleur. |

## Responsabilités et isolation

- Le catalogue de thèmes définit les identités. Les variables de couleur, de surface et de typographie restent sur la racine de l’école active. Aucune condition sur le nom ou le slug dans les pages.
- Les styles partagés définissent la géométrie. Les variantes privées et Premium conservent leurs couleurs. Le mode sombre et le contraste renforcé restent prioritaires. Limiter le SCSS local au contenu métier et retirer les surcharges devenues inutiles.
- Les composants partagés portent les interactions et le balisage. Les services existants gèrent traduction, confirmation et contexte d’école. Garder les permissions et décisions métier dans les fonctionnalités. Tester chaque extraction avec deux consommateurs.

## Recette de chaque lot

1. Vérifier à 320, 360 et 390 px, puis 768 et 1440 px. Contrôler les titres longs, le zoom à 200 %, le clavier virtuel, le focus et l’absence de débordement de page.
2. Tester français, anglais et arabe RTL. Vérifier un contraste de 4,5 pour 1 pour le texte courant et 3 pour 1 pour les grands textes et contrôles.
3. Passer d’une école standard à une école personnalisée puis revenir au standard sans rechargement. Comparer couleurs, logo, liens et données. Vérifier aussi le mode sombre, les huit raccourcis directeur et l’impression des bulletins.
4. Joindre les captures avant/après, les résultats de l’audit, les tests Angular ciblés et la compilation à la revue. En cas de régression, annuler le lot de migration concerné et conserver les références validées.

Voir le [design system](../07-design-ux/DESIGN_SYSTEM.md) et la [stratégie de tests](../08-qualite-tests/STRATEGIE_TESTS.md).
