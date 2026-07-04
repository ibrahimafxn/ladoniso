# Roadmap d'améliorations - Espace Parent Doniso V1.0

Date de référence : 2026-05-20

Objectif : renforcer l'espace parent autour d'une expérience rapide, claire, mobile-first et strictement isolée par enfant/famille. Cette roadmap complète les modules parents déjà existants : dashboard parent, journal de vie, galerie, rewind annuel, consentements, messagerie et notifications in-app.

Plan d'exécution détaillé : [`PLAN_EXECUTION_ESPACE_PARENT_V1.md`](PLAN_EXECUTION_ESPACE_PARENT_V1.md)

## Priorités

- 🔴 Haute : expérience critique parent, visible immédiatement.
- 🟠 Moyenne : contenu, communication, pédagogie, sécurité avancée.
- 🟢 Basse : modules premium ou extension métier.
- 🟣 Innovation : effet différenciant, à cadrer avant réalisation.

## 1. Priorité haute - Expérience parent

### EP-01 - Tableau de bord parent 2.0

Spécifications :

- Afficher en un écran la présence du jour, les dernières photos, les derniers messages, le prochain événement, les devoirs/activités du jour et les alertes importantes.
- Prioriser les alertes santé, absence et retard au-dessus du contenu informatif.
- Design simple, lisible, mobile-first, avec informations critiques visibles sans scroll.
- Réutiliser les données existantes quand possible : présences, galerie, messages, agenda, acquis, santé.

Critères d'acceptation :

- Le parent voit les informations essentielles en moins de 5 secondes.
- Aucun scroll n'est nécessaire pour les informations critiques sur mobile courant.
- Les données affichées sont limitées aux enfants rattachés au parent connecté.
- Les états vide, chargement, erreur et hors-ligne sont gérés.

Livrables dev :

- User stories parent + cas multi-enfants.
- Maquettes Figma mobile et desktop.
- Contrat API d'agrégation dashboard parent.
- Tests unitaires backend/frontend.
- Tests E2E parent sur présence, message, photo, événement, alerte.
- Documentation technique et utilisateur.

### EP-02 - Gestion multi-enfants

Spécifications :

- Ajouter un switch rapide entre enfants dans le header ou le menu parent.
- Associer une couleur stable par enfant.
- Afficher un badge de notifications par enfant.
- Empêcher tout mélange de données entre enfants lors du changement de contexte.

Critères d'acceptation :

- Le changement d'enfant s'effectue en moins de 300 ms côté interface lorsque les données sont déjà chargées.
- Aucune donnée d'un autre enfant n'apparaît après changement.
- Les badges reflètent uniquement les notifications de l'enfant concerné.
- Le contexte enfant actif est conservé au rechargement sans exposer de donnée sensible.

Livrables dev :

- User stories parent avec 1, 2 et 3 enfants.
- Maquette du switch enfant mobile/desktop.
- Contrat API pour liste enfants parent + compteurs par enfant.
- Tests E2E anti-régression cross-child.
- Documentation utilisateur.

### EP-03 - Notifications intelligentes

Spécifications :

- Types : présence, absence, photo ajoutée, message reçu, événement, devoir.
- Priorités : normale, importante, urgente.
- Préférences parent pour désactiver certains types.
- Déduplication côté backend et côté interface.
- Préparer l'évolution vers push mobile/PWA, même si la première version reste in-app.

Critères d'acceptation :

- 100% des notifications applicatives arrivent en moins de 3 secondes dans un environnement nominal.
- Aucun doublon n'est créé pour un même événement métier.
- Les préférences parent sont appliquées immédiatement.
- Les notifications restent isolées par école, parent et enfant.

Livrables dev :

- User stories par type de notification.
- Contrat API événements, préférences, marquage lu/non lu.
- Tests unitaires de déduplication et priorité.
- Tests E2E arrivée, lecture, désactivation, non-régression multi-enfants.
- Documentation technique d'événements.

## 2. Priorité moyenne - Contenu et communication

### EP-04 - Journal de vie enrichi

Spécifications :

- Supporter photos et vidéos courtes de 20 secondes maximum.
- Ajouter filtres par activité, date et enseignant.
- Ajouter réactions simples : coeur, pouce, étoile.
- Ajouter commentaires modérés avant publication visible.
- Garantir que seuls les parents autorisés voient le contenu de leur enfant.

Critères d'acceptation :

- Upload photo cible inférieur à 3 secondes.
- Upload vidéo cible inférieur à 10 secondes.
- Aucun parent ne peut voir les enfants d'une autre famille.
- Les commentaires en attente ne sont visibles que par les rôles autorisés.

Livrables dev :

- User stories enseignant, direction, parent.
- Maquettes Figma galerie/journal mobile-first.
- API contract médias, réactions, commentaires, modération.
- Tests unitaires RBAC et visibilité.
- Tests E2E upload, lecture, réaction, modération.
- Documentation utilisateur.

### EP-05 - Rewind mensuel automatique

Spécifications :

- Générer automatiquement un résumé mensuel par enfant.
- Inclure photos du mois, activités, présences et progrès.
- Proposer un format page scrollable et un PDF téléchargeable.
- Réutiliser le rewind annuel existant comme base UX si pertinent.

Critères d'acceptation :

- Génération cible inférieure à 5 secondes.
- Aucune donnée d'un autre enfant n'est incluse.
- Le PDF porte l'identité de l'enfant, la période et l'école.
- Le parent peut consulter les anciens mois autorisés.

Livrables dev :

- User stories parent et enseignant.
- Maquette page rewind + PDF.
- Contrat API génération/consultation.
- Tests unitaires agrégation mensuelle.
- Tests E2E génération + téléchargement PDF.
- Documentation technique PDF.

### EP-06 - Messagerie enrichie

Spécifications :

- Ajouter messages vocaux de 60 secondes maximum.
- Ajouter pièces jointes PDF et images.
- Ajouter accusé de lecture.
- Préparer traduction automatique FR vers langues locales et langues locales vers FR.
- Garantir la lecture audio sur Android et iOS.

Critères d'acceptation :

- Envoi vocal cible inférieur à 3 secondes en environnement nominal.
- Lecture audio fonctionnelle sur Android/iOS.
- Les accusés de lecture sont visibles sans exposer de données d'autres familles.
- Les pièces jointes respectent les limites de taille et de type.

Livrables dev :

- User stories parent/enseignant/direction.
- Contrat API messages vocaux, pièces jointes, accusés.
- Tests unitaires validation fichiers et RBAC.
- Tests E2E envoi, lecture, accusé.
- Documentation utilisateur.

## 3. Priorité moyenne - Pédagogie et suivi

### EP-07 - Suivi des progrès simplifié

Spécifications :

- Afficher les compétences acquises, en cours et à renforcer.
- Ajouter des conseils simples pour la maison.
- Ajouter un historique mensuel.
- Supprimer le jargon pédagogique côté parent.

Critères d'acceptation :

- Aucun jargon pédagogique n'est visible dans l'interface parent.
- Les mises à jour sont visibles en temps réel ou après rafraîchissement court.
- Les conseils sont adaptés au niveau de l'enfant.
- Les données restent isolées par enfant.

Livrables dev :

- User stories parent.
- Maquette synthèse progrès.
- Contrat API synthèse simplifiée.
- Tests unitaires mapping pédagogique vers langage parent.
- Tests E2E consultation parent.
- Documentation utilisateur.

### EP-08 - Devoirs et activités à la maison

Spécifications :

- Lister les devoirs et activités par date.
- Joindre ressources PDF, images et vidéos.
- Envoyer une notification "devoir ajouté".
- Permettre une consultation rapide depuis le dashboard parent.

Critères d'acceptation :

- Temps de chargement cible inférieur à 2 secondes.
- Aucun devoir d'un autre enfant n'est visible.
- La notification est générée une seule fois par devoir publié.
- Les ressources sont consultables sur mobile.

Livrables dev :

- User stories enseignant et parent.
- Maquettes liste, détail, ajout devoir.
- Contrat API devoirs, ressources, notifications.
- Tests unitaires publication et visibilité.
- Tests E2E ajout, notification, consultation.
- Documentation utilisateur.

## 4. Priorité moyenne - Sécurité et confidentialité

### EP-09 - Contrôle parental avancé

Spécifications :

- Gérer les permissions parentales : voir photos, commenter, recevoir messages, accès de l'autre parent.
- Ajouter un mode "parent séparé".
- Appliquer les permissions en temps réel sur les modules parent.
- Journaliser les changements de permissions sensibles.

Critères d'acceptation :

- Les permissions sont appliquées immédiatement.
- Aucun contournement n'est possible via URL directe ou appel API.
- Les changements sensibles sont auditables.
- Le comportement est clair quand un accès est refusé.

Livrables dev :

- User stories direction, parent principal, autre parent.
- Maquettes gestion permissions.
- Contrat API permissions parentales.
- Tests unitaires RBAC/permissions.
- Tests E2E accès autorisé/refusé.
- Documentation technique et utilisateur.

### EP-10 - Consentement image dynamique

Spécifications :

- Remplacer le consentement binaire par 3 niveaux : aucune diffusion, classe uniquement, école entière.
- Conserver l'historique des consentements.
- Appliquer immédiatement le niveau choisi aux photos existantes et futures.
- Exposer clairement le niveau actif dans l'espace parent.

Critères d'acceptation :

- Le consentement modifié s'applique immédiatement.
- Les photos respectent le niveau choisi.
- L'historique indique date, auteur, ancien niveau, nouveau niveau.
- Les exports RGPD incluent l'historique.

Livrables dev :

- User stories parent/direction.
- Maquettes choix consentement.
- Contrat API niveaux + historique.
- Tests unitaires application des niveaux.
- Tests E2E changement niveau + visibilité photo.
- Documentation utilisateur.

## 5. Priorité basse - Modules premium

### EP-11 - Transport scolaire

Spécifications :

- Suivi du bus par GPS ou mise à jour manuelle.
- Notifications "bus arrivé" et "bus en retard".
- Liste des arrêts.
- Mode dégradé sans GPS obligatoire pour les écoles sans équipement.

Critères d'acceptation :

- Un parent voit uniquement le trajet associé à son enfant.
- Les notifications bus ne sont pas envoyées aux familles non concernées.
- Les arrêts sont consultables sur mobile.

Livrables dev :

- User stories parent, transporteur, direction.
- Contrat API trajet, arrêts, notifications.
- Tests E2E visibilité par enfant.

### EP-12 - Cantine et paiement mobile

Spécifications :

- Afficher le menu du jour.
- Afficher les allergies connues si le parent y est autorisé.
- Ajouter paiement mobile pour scolarité, cantine et activités.
- Intégrer Wave, Orange Money et MTN Money.
- Générer reçus automatiques.

Critères d'acceptation :

- Le parent voit uniquement les factures et menus liés à son enfant.
- Les allergies sensibles respectent les permissions santé.
- Un reçu est généré après paiement confirmé.
- Les erreurs de paiement sont explicites et non bloquantes pour les autres modules.

Livrables dev :

- User stories parent, comptabilité, direction.
- Contrat API paiement, reçus, statuts.
- Tests unitaires callbacks paiement.
- Tests E2E paiement simulé.
- Documentation support.

## 6. Priorité innovation - Effet différenciant

### EP-13 - Assistant parental IA

Spécifications :

- Expliquer les devoirs.
- Proposer conseils éducatifs et aide comportementale.
- Suggérer des activités adaptées à l'âge.
- Encadrer strictement les données transmises au modèle IA.
- Prévoir un mode désactivable par établissement ou parent.

Critères d'acceptation :

- L'assistant ne donne pas de diagnostic médical ou psychologique.
- Les réponses restent pédagogiques, prudentes et traçables.
- Aucune donnée sensible n'est envoyée sans base légale et consentement approprié.
- Les conseils sont clairement séparés des décisions de l'école.

Livrables dev :

- User stories parent.
- Politique de sécurité IA.
- Contrat API assistant.
- Tests de garde-fous.
- Documentation utilisateur.

### EP-14 - Analyse émotionnelle simple des photos

Spécifications :

- Détection optionnelle : sourire, concentration, activité.
- Ne jamais stocker les visages.
- Privilégier traitement local ou serveur sécurisé.
- Activer uniquement après validation juridique et consentement explicite.

Critères d'acceptation :

- Aucun visage n'est persisté.
- Le traitement est désactivable.
- Les résultats ne sont jamais utilisés pour évaluer l'enfant.
- Une note conformité est validée avant développement.

Livrables dev :

- Analyse d'impact données enfants.
- Note conformité ARTCI/RGPD.
- Prototype isolé sans donnée réelle.
- Tests de non-persistance des visages.

## Priorités immédiates recommandées

Les 5 premières fonctionnalités à développer :

1. EP-01 - Tableau de bord parent 2.0.
2. EP-03 - Notifications intelligentes.
3. EP-04 - Journal de vie enrichi.
4. EP-05 - Rewind mensuel automatique.
5. EP-09 + EP-10 - Contrôle parental avancé et consentement image dynamique.

Raison produit : ces éléments montrent rapidement la valeur parent, renforcent la confiance autour des données enfants et donnent un effet démonstration fort pour un rendez-vous institutionnel.
