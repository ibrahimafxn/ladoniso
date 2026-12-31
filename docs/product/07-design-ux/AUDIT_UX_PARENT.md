---
id: AUDIT-UX-PARENT
titre: Espace parent sur smartphone
date: 2026-12-22
version: 1.0
statut: DRAFT
owner: Produit + UX + Frontend
---

# Espace parent sur smartphone

**Décision proposée** — Le premier écran répond à trois questions. Quel enfant est sélectionné ? Que sait l’école de sa présence ? Dois-je agir maintenant ?

[Ouvrir la maquette interactive](prototypes/parent-mobile.html). Choisir Aya puis Noé, justifier une absence, vérifier la demande et revenir à Aya. Les données sont fictives et les actions restent en mémoire jusqu’au rechargement. La galerie et les reçus sont illustratifs.

## Ce qui gêne aujourd’hui

Audit statique du thème standard, du tableau de bord et de ses dépendances, confronté à la capture mobile de Clair de Lune. Les constats portent sur le code et sur cette capture. Les fréquences d’usage, les temps de réponse et les contrastes réels des thèmes restent à mesurer.

| Priorité | Observation vérifiable | Effet et proposition |
|---|---|---|
| P0 | [Coque](../../../frontend/src/app/app.html#L34) puis [navigation scolaire](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.html#L112) avant la branche de thème. La [classe np-btn](../../../frontend/src/native.scss#L571) impose 100 % et 50 px minimum. | Trois rangées, deux espaces de 8 px et deux marges intérieures de 8 px occupent au moins **182 px**. La carte enfant arrive très bas sur la capture. Déplacer les raccourcis sous le statut, dans le tableau de bord. Conserver la condition sur le module Planning. |
| P0 | Le bandeau de bienvenue est suivi des h1 « Mon espace » et « Aujourd’hui », puis du [sélecteur enfant](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.html#L201). | Un seul h1, une date discrète, le nom de l’école et la cloche sur une ligne. Pour un enfant, une identité simple. Pour deux, des boutons nom et classe. À partir de trois, ouvrir une liste depuis l’identité active, avec le nombre d’alertes des autres enfants. |
| P0 | Les [alertes](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.html#L224) sont des textes. Le [formulaire d’absence](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.html#L447) est monté même sans alerte. | Mettre « Justifier l’absence » sur la carte concernée. Préremplir enfant, date et séance, afficher la pièce facultative dans le formulaire, puis un récapitulatif. Conserver un accès manuel dans Présences. Afficher « En attente de validation » après soumission. |
| P1 | La [barre parent](../../../frontend/src/app/shared/bottom-nav/bottom-nav.component.ts#L15) donne deux places à Bulletin et Aide. Messages apparaît également dans l’en-tête et le fil. Les paiements viennent après les historiques dans les [actions](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.html#L651). | Reprendre les [cinq destinations recommandées](REGLES_UX_UI_PAR_ROLE.md#L119). Regrouper les alertes dans la cloche, les messages dans une boîte de réception. Garder un aperçu cliquable sur l’accueil. |
| P1 | [Aide à la maison](../../../frontend/src/app/features/parent-aide-maison/parent-aide-maison.component.html#L17) utilise un sélecteur natif, [Paiements](../../../frontend/src/app/features/mes-paiements/mes-paiements.component.html#L34) ses propres boutons. | Donner un même emplacement et une même interaction au changement d’enfant. Réutiliser la [sélection partagée](../../../frontend/src/app/core/services/parent-child-selection.service.ts) qui valide l’enfant et sépare chaque école et compte. Annuler les lectures obsolètes et isoler les brouillons. |
| P1 | Le [SCSS de l’accueil](../../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.scss) superpose un fond avec logo, des cartes colorées, des badges et plusieurs seuils de largeur. Certaines tailles descendent à 0,65 rem. | Fond uni, identité de l’école dans l’en-tête, une illustration légère. Texte courant 16 px, informations secondaires 14 px visés. Chiffres alignés, noms sur plusieurs lignes, aucun texte indispensable sur illustration. |
| P2 | Le tableau de bord mêle résumé, justificatifs, acquisitions, historiques, animations et exports. Le [mode Aurore](../../../frontend/src/app/features/aurore-parent-shell/aurore-nav.component.ts) possède sa propre navigation. | Garder les détails dans les destinations ou sections repliées. Mutualiser les règles et les données, puis migrer séparément les présentations standard et Aurore. |

## Composition proposée

| Zone | Comportement |
|---|---|
| En haut | École et notifications, prénom du parent, date et enfant sélectionné. Ne dévoiler aucun motif de santé dans le résumé. |
| Carte du jour | Présence enregistrée avec heure ou absence avec action. Si aucun pointage n’est reçu, afficher « Pas encore pointé ». Si la donnée manque, afficher « Suivi indisponible » et « Réessayer ». Ne jamais déduire une absence d’une panne. |
| Accès rapides | Devoirs, Planning, Acquis et Galerie. Ouvrir les bulletins dans Acquis. Écarter les modules non disponibles et répartir les boutons restants. |
| À la une | Un message, un devoir et le prochain événement. Les alertes urgentes passent devant ces éléments. Une échéance propose « Voir le détail » avec enfant, montant et date avant toute décision. |
| Au pouce | Accueil, Messages, Présences, Paiements et Profil. Icône et libellé, onglet courant visible et annoncé, réserves pour les zones système. Garder les services secondaires dans Profil et en fin d’accueil. |

**Règle de priorité proposée** — Une seule action principale à la fois. D’abord une alerte urgente confirmée par l’école, puis une absence à justifier, un message nécessitant une réponse, enfin une échéance. En l’absence d’action, afficher le suivi de la journée. Les autres enfants signalent leurs alertes sur le sélecteur. Une action sensible rappelle toujours l’identité concernée.

**Couleurs du thème standard** — Vert profond `#09594F` pour les actions, encre `#162F32` sur fond `#F7FAF8`, menthe `#DDF4EA` pour une sélection, ambre `#FFF4DF` pour une attention. Réserver le rouge aux erreurs et urgences. Garder le texte et l’icône en plus de la couleur. À l’intégration, dériver les couleurs des variables de l’école avec un repli contrasté. Cibles de 44 × 44 px au minimum, action principale de 48 px, animations brèves désactivables.

## Livraison et validation

1. **Accueil pilote** — Réunir le titre et la date, déplacer la navigation scolaire et réutiliser le sélecteur enfant. Conserver les liens profonds, l’état dossier en attente et les modules activés par école. Aucun changement de la navigation du personnel.
2. **Actions** — Extraire les éléments partagés de statut, raccourci et demande. Conserver la logique de la synthèse parent et les droits serveur. Réutiliser les contrôles de paiement en place. Ne jamais présenter une demande hors ligne comme validée.
3. **Navigation et thèmes** — Brancher les destinations réelles, vérifier les comptes parent et enseignant à double rôle, puis tester deux écoles, les palettes privées, le contraste renforcé et Aurore. Prévoir un retour à l’accueil précédent par configuration.
4. **Recette** — À 320, 360, 390 et 430 px puis tablette, vérifier qu’enfant, statut et démarche prioritaire sont visibles sans défilement à 360 × 740 px. Tester un et quatre enfants, noms longs, zoom 200 %, lecteur d’écran, clavier ouvert, français et RTL, réseau lent et données partielles. Aucun débordement horizontal ni bouton masqué par la barre basse. Mesurer le contraste du texte courant à 4,5 pour 1 et des contrôles à 3 pour 1.
5. **Essai parents** — Faire retrouver l’heure d’arrivée, justifier une absence, lire un message et identifier une échéance sans aide. Cibles proposées sur cinq participants : quatre réussites autonomes par tâche, aucune confusion d’enfant, accès au formulaire depuis la carte en un geste. Mesurer avant et après sur les mêmes scénarios.

Les interactions simulées ont été exercées dans un DOM de test. L’affichage sur téléphone, les notifications réelles et les opérations connectées restent à valider.
