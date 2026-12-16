---
id: ADR-036
titre: Démarrage avec identité restaurée et chargements indépendants
statut: Accepted
---

# ADR-036 — Démarrage avec identité restaurée et chargements indépendants

## Contexte

Un rafraîchissement affichait le thème Standard avant celui de l'école : le
contexte provisoire écrasait le branding connu, et les préférences avant Angular
étaient lues dans une ancienne clé globale. Le tableau directeur attendait la
configuration d'année avant sa synthèse ; ses alertes attendaient la liste des
élèves. L'indicateur global exprimait une proportion de requêtes terminées,
sans rapport avec les octets reçus ou le contenu réellement disponible.

## Décision

- Restaurer le branding public mis en cache pour l'identifiant exact de l'école
  dès la construction de la session, avant le premier rendu Angular. Relire
  ensuite le serveur en arrière-plan. Un échec réseau conserve la présentation
  connue ; une réponse valide du serveur actualise palette et droits de styles.
- Au premier accès sans cache, utiliser une palette neutre et les surfaces
  partagées du thème provisoire `pending`, sans retarder le contenu ni attribuer
  de style privé. Ne jamais mémoriser ce contexte provisoire comme une identité
  confirmée. Ce marqueur de rendu ne constitue pas un preset sélectionnable.
- Lire avant Angular les préférences avec la même clé école/compte que le
  service applicatif. Le décodage local du JWT choisit seulement une clé de
  présentation ; les contrôles d'accès restent dans les gardes et l'API.
- Supprimer l'indicateur global de progression et son interceptor actif. Les
  états locaux de chargement, d'erreur, de sauvegarde et les skeletons des vues
  restent disponibles ; aucun délai artificiel n'attend les requêtes secondaires.
- Partager uniquement les lectures HTTP identiques encore en cours, par URL,
  paramètres et autorisation. Ne conserver aucune réponse métier après livraison.
  Le cache d'année scolaire reste limité à la session et indexé par compte **et**
  école ; les mutations d'année l'invalident comme auparavant.
- Charger en parallèle les données du tableau directeur et sa configuration
  d'année. Sans période explicite, l'API existante détermine l'année active. Une
  sélection historique reste explicite. Charger en parallèle élèves et alertes.
  Annuler les requêtes devenues obsolètes ou quittées avec la vue.
- Charger la fiche familiale Aurore à sa première ouverture. Utiliser les
  événements du navigateur pour l'état de connexion du pied de page, sans
  télécharger artificiellement une icône toutes les 30 secondes.
- Enregistrer le service worker après stabilisation (borne de 30 secondes) pour
  éviter de précacher les ressources pendant le premier affichage. Le nettoyage
  des caches WebView obsolètes se fait en parallèle du bootstrap natif.

## Conséquences

Les optimisations sont communes aux écoles. Le cache public de présentation
complète [ADR-020](ADR-020-cross-platform-tenant-theme.md) et le catalogue de
[ADR-035](ADR-035-styles-prives-etablissements.md), sans mettre en cache de fiches
élèves, de données de santé ou de droits d'accès métier. Une modification des
droits serveur reste prioritaire sur la présentation restaurée.

Les mesures de bundle et de navigateur sont consignées dans le
[rapport de chargement](../../08-qualite-tests/PERFORMANCE_CHARGEMENT_2026-12-13.md).
