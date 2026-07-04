---
id: REGLES_UX_UI_PAR_ROLE
titre: Feuille de règles UX/UI par type d'utilisateur
version: 1.0
date: 2026-06-03
références: [DESIGN_SYSTEM, DESIGN_PRINCIPLES, ACCESSIBILITE_WCAG, Personas]
owner: UX Lead + Lead Front + PO
statut: DRAFT
---

# Feuille de règles UX/UI par type d'utilisateur

## 1. Objectif

Cette feuille de règles encadre la refonte ergonomique de Doniso pour obtenir :

- une interface adaptée à chaque type d'utilisateur ;
- une cohérence stricte des couleurs, boutons, panels, onglets et états ;
- des parcours plus rapides sur mobile, surtout pour parents, enseignants, élèves et étudiants ;
- une base de recette claire avant toute livraison d'écran.

Elle complète le [Design System](DESIGN_SYSTEM.md), les [principes de design](DESIGN_PRINCIPLES.md), les règles [WCAG](ACCESSIBILITE_WCAG.md) et les [personas](../03-personas-parcours/INDEX.md).

## 2. Règles générales obligatoires

### R1 - Mobile-first réel

Tout écran est d'abord conçu pour smartphone. La version desktop ne doit être qu'une adaptation enrichie.

Obligatoire :
- largeur cible de départ : 360 px ;
- actions principales accessibles au pouce ;
- navigation basse ou actions flottantes pour les usages fréquents ;
- formulaires courts ou découpés en étapes ;
- sections pliables sur mobile si l'écran dépasse deux hauteurs d'écran.

### R2 - Une grammaire visuelle unique

Les couleurs ne doivent pas changer selon les pages. Une même intention garde toujours la même couleur.

| Intention | Couleur | Usage |
|-----------|---------|-------|
| Action principale | Bleu Doniso `--color-primary-700` | Enregistrer, valider, continuer, envoyer |
| Action secondaire | Neutre clair | Annuler, retour, filtrer, voir détail |
| Succès / conforme | Vert `--color-success` | Présent, validé, enregistré, conforme |
| Attention / incomplet | Orange `--color-warning` | Retard, presque conforme, action à compléter |
| Danger / blocage | Rouge `--color-danger` | Absent, erreur, suppression, non conforme |
| Information | Bleu info `--color-info` | Notification, statut système, aide |

Interdit :
- inventer une couleur par module ;
- utiliser le rouge pour un bouton non destructif ;
- utiliser le vert pour une action qui n'est pas validée ;
- faire passer une information uniquement par la couleur.

### R3 - Boutons cohérents

Chaque écran doit respecter cette hiérarchie :

| Type | Style | Nombre par écran | Exemple |
|------|-------|------------------|---------|
| Primaire | Fond bleu, texte blanc | 1 recommandé | Enregistrer |
| Secondaire | Fond blanc ou gris, bordure neutre | 1 à 3 | Annuler |
| Tertiaire | Texte ou icône seule | Libre mais discret | Voir plus |
| Danger | Rouge, confirmation obligatoire | Rare | Supprimer |

Règles :
- un seul bouton primaire visible par zone de décision ;
- hauteur tactile minimale : 44 px ;
- libellé court, verbe d'action en premier ;
- feedback immédiat au clic : chargement, désactivation, toast ou statut inline ;
- toute mutation importante doit afficher confirmation ou possibilité d'annuler.

### R4 - Panels et cartes

Les panels servent à structurer l'information, pas à décorer.

| Type de panel | Usage | Style |
|---------------|-------|-------|
| Panel formulaire | Groupe de champs liés | Fond blanc, rayon 8 px, titre clair |
| Panel statistique | KPI ou résumé | Bordure légère, valeur dominante |
| Panel alerte | Risque ou action requise | Bordure gauche sémantique |
| Panel vide | Aucun résultat | Message court + action utile |

Règles :
- ne pas empiler une carte dans une autre carte ;
- titre de panel court ;
- sur mobile, panels empilés verticalement ;
- sur desktop, panels organisés en grille lisible ;
- éviter les grands blocs marketing dans les espaces métier.

### R5 - Onglets et navigation

Les onglets doivent représenter des vues soeurs, pas des étapes de formulaire.

Règles :
- 3 à 5 onglets maximum sur mobile ;
- onglets scrollables si nécessaire, mais jamais sur deux lignes ;
- onglet actif bleu Doniso avec indicateur visible ;
- état inactif neutre ;
- libellés courts : `Vue`, `Liste`, `Carte`, `Historique`, `Exports`.

Pour un processus linéaire, utiliser un stepper ou des sections successives, pas des onglets.

### R6 - États système visibles

Chaque action asynchrone doit afficher son état.

États obligatoires :
- chargement ;
- succès ;
- erreur compréhensible ;
- vide ;
- hors ligne ou connexion faible si applicable ;
- données relues depuis la base après sauvegarde sur les fiches critiques.

## 3. Interfaces par type d'utilisateur

### Parent

Objectif UX : savoir vite si l'enfant va bien et agir sans effort.

Priorités :
- accueil centré sur les enfants rattachés ;
- alertes absence, retard, santé et messages école en premier ;
- actions rapides : appeler, répondre, justifier, payer, consulter bulletin ;
- langage simple, sans vocabulaire administratif lourd ;
- notifications lisibles sur mobile bas de gamme.

Navigation recommandée :
- `Accueil`, `Messages`, `Présences`, `Paiements`, `Profil`.

À éviter :
- tableaux denses ;
- filtres avancés visibles par défaut ;
- exports complexes ;
- longs formulaires sans étape.

### Enseignant

Objectif UX : gagner du temps en classe et réaliser les tâches quotidiennes en moins de 2 minutes par cours.

Priorités :
- home enseignant avec accès en 1 clic à `Mes cours du jour`, `Présences`, `Notes`, `Messages`, `Notifications` ;
- appel quotidien en moins de 2 minutes ;
- présences en 2 clics maximum avec `Tout présent` et `Valider` ;
- notes avec auto-sauvegarde, moyennes automatiques et repérage accessible des extrêmes ;
- bulletins automatiques : aucun PDF ni calcul manuel demandé à l'enseignant ;
- communication familière de type messagerie mobile ;
- liste élèves claire, grande cible tactile ;
- modes rapides : présent, absent, retard, cantine ;
- saisie hors ligne pour présences, notes et messages en attente ;
- accès rapide au journal, acquis, devoirs et incidents.

Navigation recommandée :
- `Accueil`, `Présences`, `Notes`, `Messages`, `Notifications`.

Idées à intégrer :
- mode "appel express" avec gros boutons ;
- filtres par groupe/classe ;
- indicateur de synchronisation visible ;
- raccourci "marquer tous présents".

Règles d'or :
- 1 écran = 1 action principale ;
- 2 clics maximum pour les tâches quotidiennes ;
- auto-sauvegarde partout ;
- cache local chiffré pour les usages hors-ligne ;
- fonctionnement fluide sur Android bas/moyen de gamme.

Spécification détaillée : [UX Enseignant Doniso 2026-2027](UX_ENSEIGNANT_2026_2027.md).

### Directeur / Administration école

Objectif UX : piloter l'établissement et garantir la conformité.

Priorités :
- tableau de bord école : effectifs, absences, incidents, paiements, conformité ;
- paramètres établissement complets et relus depuis la base ;
- exports MENA/STATMEN/SIGE visibles ;
- workflows de validation : journal, incidents, géolocalisation, données sensibles ;
- audit des actions importantes.

Navigation recommandée :
- `Pilotage`, `Élèves`, `Personnel`, `Finances`, `Conformité`, `Paramètres`.

Idées à intégrer :
- score de conformité MENA permanent ;
- checklist des champs manquants ;
- centre d'actions à traiter ;
- raccourcis exports.

### Élève / Étudiant

Objectif UX : accéder simplement à ses informations scolaires.

Priorités :
- emploi du temps, devoirs, notes, absences, messages ;
- interface calme, peu administrative ;
- vocabulaire adapté à l'âge ;
- aucune donnée sensible d'autres élèves ;
- mobile-first strict.

Navigation recommandée :
- `Accueil`, `Cours`, `Devoirs`, `Notes`, `Messages`.

Idées à intégrer :
- timeline de la semaine ;
- rappels devoirs ;
- badge de progression ;
- mode lecture allégé.

### ATSEM / Personnel d'appui

Objectif UX : agir vite sur les tâches opérationnelles.

Priorités :
- présence, cantine, santé simple, incidents mineurs ;
- très peu de menus ;
- accès uniquement aux enfants/groupes concernés ;
- boutons larges et libellés concrets.

Navigation recommandée :
- `Groupe`, `Présences`, `Cantine`, `Incidents`.

### IEPP / DREN

Objectif UX : superviser un territoire et repérer les anomalies.

Priorités :
- vues agrégées par école, IEPP, DREN ;
- cartes et listes filtrables ;
- alertes qualité données, absences, effectifs, infrastructures ;
- exports institutionnels ;
- drill-down progressif : DREN -> IEPP -> école.

Navigation recommandée :
- `Synthèse`, `Carte`, `Écoles`, `Alertes`, `Exports`.

Idées à intégrer :
- score de complétude par école ;
- filtres persistants ;
- comparaisons entre zones ;
- indicateurs de fraîcheur des données.

### Ministère

Objectif UX : décision rapide à l'échelle nationale.

Priorités :
- vision nationale temps réel ;
- KPI MENET-FP prioritaires ;
- alertes critiques consolidées ;
- cartes et tendances ;
- exports robustes pour cabinet, DGPE, DPS.

Navigation recommandée :
- `National`, `Territoires`, `Alertes`, `Statistiques`, `Exports`.

Idées à intégrer :
- mode présentation plein écran ;
- cartes choroplèthes par DREN ;
- indicateurs de confiance des données ;
- journal d'audit exportable DISI.

### DISI / Support technique

Objectif UX : exploiter, auditer et sécuriser.

Priorités :
- statut API, synchronisations, erreurs, audits ;
- recherche école/utilisateur rapide ;
- actions support tracées ;
- supervision sécurité et conformité ARTCI ;
- accès aux logs sans exposer inutilement les données personnelles.

Navigation recommandée :
- `Supervision`, `Écoles`, `Synchronisations`, `Audit`, `Sécurité`.

## 4. Règles de cohérence par composant

### Formulaires

Règles :
- afficher clairement les champs obligatoires ;
- badge rouge si obligatoire manquant, vert si satisfait ;
- validation inline au plus près du champ ;
- sauvegarde avec état visible ;
- après sauvegarde critique, relire les données depuis la base ;
- ne jamais perdre une saisie sans confirmation.

### Tableaux

Règles :
- desktop : tableaux denses avec tri, filtres et export ;
- mobile : remplacer par listes groupées ou cards compactes ;
- colonnes prioritaires seulement sur petit écran ;
- actions ligne sous menu ou bottom sheet.

### Dashboards

Règles :
- un KPI principal par carte ;
- date de mise à jour visible ;
- filtres persistants ;
- couleurs sémantiques constantes ;
- pas de graphique sans légende et unité.

### Notifications

Règles :
- toast pour feedback court ;
- bannière inline pour état durable ;
- modal uniquement si l'utilisateur doit décider ;
- message d'erreur actionnable, sans code technique brut.

## 5. Règles de contenu

Règles :
- phrases courtes ;
- vocabulaire scolaire ivoirien cohérent ;
- éviter les acronymes sans explication au premier usage ;
- préférer "Enregistrer les paramètres" à "Soumettre" ;
- préférer "Données enregistrées" à "Succès".

Messages types :
- sauvegarde en cours : `Enregistrement en cours...`
- sauvegarde OK : `Données enregistrées et relues depuis la base.`
- erreur réseau : `Connexion instable. Réessayez dans quelques secondes.`
- champ manquant : `Ce champ est requis pour la conformité MENA.`

## 6. Accessibilité minimale non négociable

Tout écran doit respecter :
- contraste texte 4.5:1 minimum ;
- cible tactile 44 x 44 px minimum ;
- focus clavier visible ;
- label associé à chaque champ ;
- pas d'information portée par la couleur seule ;
- textes non tronqués sur mobile ;
- ordre de tabulation logique ;
- états ARIA sur onglets, modales et messages dynamiques si applicable.

## 7. Checklist de recette UX/UI

Un écran n'est pas terminé si une case critique manque.

| Contrôle | Obligatoire |
|----------|-------------|
| Version mobile conçue avant desktop | Oui |
| Interface adaptée au rôle connecté | Oui |
| Bouton primaire unique par décision | Oui |
| Couleurs conformes aux tokens | Oui |
| États loading/success/error/empty présents | Oui |
| Formulaire découpé si trop long | Oui |
| Données critiques relues après sauvegarde | Oui |
| Navigation utilisable au pouce | Oui |
| Accessibilité WCAG AA vérifiée | Oui |
| Aucun texte ou bouton ne déborde à 360 px | Oui |

## 8. Plan d'application recommandé

1. Auditer les écrans existants par rôle.
2. Définir une coquille d'application par rôle : navigation, page d'accueil, modules visibles.
3. Centraliser les tokens couleurs et variantes de boutons/panels/onglets.
4. Migrer les écrans critiques : parent, enseignant, directeur, ministère.
5. Ajouter des tests visuels mobile et desktop.
6. Bloquer les nouvelles pages qui n'utilisent pas les composants communs.

## 9. Idées complémentaires

- Ajouter un "mode terrain" pour enseignants et ATSEM : boutons larges, peu de texte, synchronisation visible.
- Ajouter un "centre de conformité" pour directeur : MENA, STATMEN, SIGE, géolocalisation, exports.
- Ajouter un "mode cabinet" pour ministère : affichage plein écran, KPI essentiels, cartes et alertes.
- Ajouter une préférence "interface compacte" pour utilisateurs experts.
- Ajouter des modèles de pages par rôle pour accélérer les développements.
- Ajouter des tests Playwright par rôle sur mobile 360 px et desktop 1366 px.
- Ajouter un inventaire automatique des couleurs CSS pour empêcher la dérive visuelle.
