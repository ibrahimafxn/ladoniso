# Cahier des charges — Parcours utilisateur parfait Donisô

## 1. Objectif du document

Ce document définit le parcours utilisateur cible de Donisô afin de guider le développement produit, l’UX/UI, les tests fonctionnels et les démonstrations commerciales.

L’objectif est de construire une application simple, fluide et compréhensible pour chaque profil utilisateur, malgré la richesse fonctionnelle de la plateforme.

Donisô doit permettre à chaque utilisateur de se connecter, voir uniquement ce qui le concerne, réaliser son action principale rapidement, puis quitter l’application sans confusion.

---

## 2. Vision produit

Donisô est une plateforme numérique scolaire destinée aux établissements d’enseignement, avec un positionnement SaaS multi-établissement.

Le produit doit répondre à trois promesses principales :

1. Pour le directeur : mieux piloter son école.
2. Pour l’enseignant : gagner du temps au quotidien.
3. Pour le parent : suivre facilement la vie scolaire de son enfant.

Les modules institutionnels, ministériels et territoriaux viennent en complément, une fois l’expérience école stabilisée.

---

## 3. Profils utilisateurs concernés

Les parcours doivent être conçus autour des profils suivants :

- Super-admin Donisô
- Directeur d’école
- Administrateur école
- Enseignant
- ATSEM / assistant de classe
- Parent
- Superviseur territorial
- Profil ministère / institutionnel

Chaque profil doit avoir une interface adaptée, avec des menus, accès et données limités à son rôle.

---

## 4. Principe UX fondamental

L’application ne doit jamais donner l’impression d’un logiciel administratif lourd.

Chaque écran doit répondre à une question simple :

- Que dois-je faire maintenant ?
- Quelle information importante dois-je voir ?
- Quelle action rapide puis-je effectuer ?

Les actions principales doivent être visibles sans recherche excessive dans les menus.

---

## 5. Parcours Super-admin Donisô

### 5.1 Objectif

Le super-admin gère les écoles clientes, les abonnements, les accès, le support et la supervision globale.

### 5.2 Point d’entrée

Route cible :

```text
/super-admin/login
```

Après connexion :

```text
/supervision
```

### 5.3 Tableau de bord super-admin

Le tableau de bord doit afficher :

- nombre total d’écoles ;
- écoles actives ;
- écoles en essai ;
- écoles suspendues ;
- nombre total d’élèves ;
- nombre total d’utilisateurs ;
- alertes techniques ;
- alertes abonnement ;
- écoles sans activité récente.

### 5.4 Création d’une école

Action principale :

```text
+ Nouvelle école
```

Champs minimum :

- nom de l’école ;
- ville ;
- commune ;
- type d’établissement ;
- logo ;
- nom du directeur ;
- téléphone ;
- email ;
- année scolaire ;
- formule d’abonnement.

À la validation, le système doit créer automatiquement :

- l’établissement ;
- le compte directeur ;
- les rôles par défaut ;
- les paramètres initiaux ;
- les sections/classes de base ;
- un lien d’activation pour le directeur.

### 5.5 Fiche école

Route cible :

```text
/supervision/ecoles/:id
```

La fiche école doit afficher :

- informations administratives ;
- nombre d’élèves ;
- nombre de classes ;
- nombre d’utilisateurs ;
- dernières connexions ;
- niveau d’activité ;
- état de l’abonnement ;
- stockage utilisé ;
- alertes sécurité ou configuration.

### 5.6 Support

Le super-admin peut assister une école, mais toute action de support doit être journalisée.

Exigence :

- toute connexion support doit générer une trace d’audit ;
- l’école doit pouvoir savoir qu’une intervention support a eu lieu ;
- les données sensibles doivent rester protégées.

---

## 6. Parcours Directeur d’école

### 6.1 Objectif

Le directeur configure son école, pilote les activités, supervise les enseignants, suit les élèves, communique avec les familles et consulte les indicateurs clés.

### 6.2 Première connexion

Le directeur reçoit un lien d’activation.

Étapes :

1. ouverture du lien ;
2. création du mot de passe ;
3. acceptation des conditions d’utilisation ;
4. arrivée sur l’assistant de démarrage.

### 6.3 Assistant de démarrage

Titre de l’écran :

```text
Configurons votre école en 10 minutes
```

Étapes obligatoires :

1. informations école ;
2. année scolaire ;
3. classes ;
4. enseignants ;
5. élèves ;
6. parents ;
7. frais scolaires ;
8. cantine ;
9. communication ;
10. vérification finale.

L’assistant doit afficher une progression claire.

### 6.4 Informations école

Champs :

- nom de l’école ;
- logo ;
- adresse ;
- ville ;
- téléphone ;
- email ;
- nom du directeur ;
- horaires ;
- devise ;
- langue principale.

### 6.5 Année scolaire

Le directeur configure :

- année scolaire ;
- date de rentrée ;
- date de fin ;
- périodes ou trimestres ;
- vacances scolaires.

Le système peut proposer une configuration par défaut.

### 6.6 Classes

Le directeur peut créer les classes manuellement ou utiliser un modèle.

Chaque classe contient :

- nom ;
- niveau ;
- capacité ;
- enseignant principal ;
- salle.

Exemples :

- TPS A ;
- PS A ;
- MS A ;
- GS A ;
- CP1 ;
- CP2 ;
- CE1 ;
- CE2 ;
- CM1 ;
- CM2.

### 6.7 Enseignants

Deux modes :

- ajout manuel ;
- import Excel.

Champs minimum :

- nom ;
- prénom ;
- téléphone ;
- email ;
- rôle ;
- classe affectée.

Après création, une invitation est envoyée automatiquement.

### 6.8 Élèves

Deux modes :

- ajout manuel ;
- import Excel.

Fiche élève minimum :

- nom ;
- prénom ;
- sexe ;
- date de naissance ;
- classe ;
- photo ;
- responsable légal ;
- téléphone parent ;
- cantine oui/non ;
- allergies ;
- autorisation photo ;
- statut d’inscription.

### 6.9 Parents

Le système doit pouvoir créer automatiquement les comptes parents à partir des fiches élèves.

Règles :

- un parent peut avoir plusieurs enfants ;
- un enfant peut avoir plusieurs responsables ;
- le parent ne voit que ses propres enfants ;
- l’activation peut se faire par SMS, email ou code imprimé.

### 6.10 Frais scolaires

Le directeur configure :

- frais d’inscription ;
- scolarité mensuelle ;
- cantine ;
- transport ;
- activités ;
- fournitures ;
- remises ;
- échéances.

Chaque frais doit avoir :

- un libellé ;
- un montant ;
- une période ;
- une classe ou population concernée ;
- un statut actif/inactif.

### 6.11 Cantine

Le module cantine doit gérer :

- inscription des élèves ;
- tarif ;
- allergies ;
- historique ;
- pointage cantine ;
- consultation parent.

### 6.12 Communication

Le directeur peut :

- envoyer une annonce à toute l’école ;
- cibler une classe ;
- cibler un groupe de parents ;
- créer un événement ;
- envoyer une notification.

### 6.13 Vérification finale

À la fin de l’assistant, afficher :

- nombre de classes créées ;
- nombre d’enseignants ;
- nombre d’élèves ;
- nombre de parents ;
- frais configurés ;
- cantine activée ou non ;
- espace parent activé ou non.

Bouton final :

```text
Accéder au tableau de bord
```

---

## 7. Tableau de bord Directeur

### 7.1 Objectif

Donner au directeur une vision immédiate de l’état de son école.

### 7.2 Blocs obligatoires

#### Aujourd’hui

- élèves présents ;
- élèves absents ;
- retards ;
- classes non pointées ;
- événements du jour ;
- messages non lus.

#### École

- total élèves ;
- total classes ;
- total enseignants ;
- taux de présence ;
- alertes santé ;
- anniversaires.

#### Finances

- frais attendus ;
- paiements reçus ;
- impayés ;
- relances à envoyer.

#### Communication

- annonces envoyées ;
- messages reçus ;
- notifications non lues.

#### Actions rapides

- ajouter un élève ;
- saisir une présence ;
- envoyer une annonce ;
- créer un événement ;
- voir les paiements ;
- importer un fichier.

---

## 8. Parcours Enseignant / ATSEM

### 8.1 Objectif

L’enseignant doit gérer sa classe au quotidien sans être exposé à toute l’administration.

### 8.2 Point d’entrée

Après connexion :

```text
/tableau-de-bord-enseignant
```

### 8.3 Tableau de bord enseignant

Afficher :

- nom de l’enseignant ;
- classe affectée ;
- date du jour ;
- nombre d’élèves ;
- présences à faire ;
- messages non lus ;
- alertes santé ;
- événements du jour.

### 8.4 Actions principales

- faire l’appel ;
- renseigner le suivi journalier ;
- ajouter une observation ;
- ajouter une photo ;
- évaluer les acquis ;
- envoyer un message ;
- consulter les informations santé autorisées.

### 8.5 Présences

L’appel doit être possible en moins de 30 secondes.

Statuts :

- présent ;
- absent ;
- retard ;
- malade.

Exigences :

- saisie matin ;
- saisie après-midi ;
- modification possible selon droits ;
- historique conservé ;
- statistiques visibles par la direction.

### 8.6 Suivi journalier

Pour chaque enfant :

- humeur ;
- repas ;
- sieste ;
- toilettes ;
- incident ;
- remarque libre.

Le parent doit voir une version claire et non technique.

### 8.7 Journal de vie

L’enseignant peut publier :

- une photo ;
- une activité ;
- une compétence travaillée ;
- un commentaire ;
- une visibilité ciblée.

Exigence forte : respecter les consentements image.

### 8.8 Évaluation des acquis

L’enseignant sélectionne :

- élève ;
- période ;
- compétence ;
- niveau ;
- commentaire.

Niveaux recommandés :

- acquis ;
- en cours ;
- non évalué.

---

## 9. Parcours Parent

### 9.1 Objectif

Le parent doit comprendre rapidement ce qui se passe avec son enfant.

### 9.2 Activation du compte

Le parent reçoit :

- un SMS ;
- un email ;
- ou un code papier.

Il active son compte, définit son mot de passe, puis accède à son tableau de bord.

### 9.3 Point d’entrée

Route cible :

```text
/parent/dashboard
```

### 9.4 Tableau de bord parent

Afficher :

- nom du parent ;
- enfant sélectionné ;
- classe ;
- présence du jour ;
- messages importants ;
- dernières photos ;
- événements à venir ;
- paiements en attente ;
- bulletins disponibles.

Si le parent a plusieurs enfants, il doit pouvoir changer d’enfant facilement.

### 9.5 Modules parent

Menu recommandé :

- Accueil ;
- Journal de vie ;
- Messages ;
- Paiements ;
- Bulletins ;
- Agenda ;
- Profil.

### 9.6 Expérience idéale

En ouvrant l’application, le parent doit pouvoir lire en quelques secondes :

```text
Votre enfant est présent aujourd’hui.
Nouvelle photo publiée.
Prochain événement vendredi.
Cantine payée.
Aucun message urgent.
```

---

## 10. Parcours Ministère / institutionnel

### 10.1 Objectif

Permettre un pilotage agrégé sans transformer Donisô en remplaçant du système officiel existant.

Positionnement :

```text
Donisô ne remplace pas le SIGE.
Donisô améliore la qualité des données produites par les établissements.
```

### 10.2 Point d’entrée

Route cible :

```text
/login/ministere
```

Après connexion :

```text
/pilotage-national
```

### 10.3 Tableau de bord national

Afficher des données agrégées :

- nombre d’écoles connectées ;
- nombre d’élèves ;
- répartition par région ;
- taux de présence ;
- capacité des classes ;
- données infrastructure ;
- indicateurs cantine ;
- alertes territoriales ;
- qualité des données.

### 10.4 Pilotage territorial

Route cible :

```text
/pilotage-territorial
```

Afficher :

- écoles de la zone ;
- effectifs ;
- présences ;
- alertes ;
- classes surchargées ;
- établissements inactifs ;
- données à corriger.

### 10.5 Connecteur SIGE

Route cible :

```text
/connecteur-sige
```

Objectif : préparer, contrôler et transmettre des données fiables vers le système officiel.

---

## 11. Menus par rôle

### Parent

```text
Accueil
Journal de vie
Messages
Paiements
Bulletins
Agenda
Profil
```

### Enseignant / ATSEM

```text
Accueil
Présences
Suivi journalier
Acquis
Galerie
Messages
Santé classe
Agenda
```

### Directeur / Admin école

```text
Tableau de bord
Élèves
Classes
Enseignants
Parents
Présences
Acquis / Bulletins
Galerie
Messages
Agenda
Frais
Cantine
Paramètres école
Utilisateurs
Journal
```

### Super-admin Donisô

```text
Supervision
Nouvelle école
Écoles
Utilisateurs
Abonnements
Support
Alertes
Référentiel territorial
```

### Ministère

```text
Pilotage national
Pilotage territorial
Alertes
Indicateurs
Connecteur SIGE
Rapports
```

---

## 12. MVP recommandé

Le premier MVP doit viser une école privée réelle, avant le ministère.

Périmètre MVP :

1. connexion ;
2. création école ;
3. création classes ;
4. import élèves ;
5. création parents ;
6. présences ;
7. messages ;
8. galerie / journal de vie ;
9. paiements simples ;
10. tableau de bord directeur.

Ce MVP doit être stable, démontrable et utilisable au quotidien.

---

## 13. Critères d’acceptation globaux

Le parcours sera considéré comme réussi si :

- un directeur peut configurer son école sans assistance technique ;
- un enseignant peut faire l’appel en moins de 30 secondes ;
- un parent comprend la journée de son enfant en moins de 30 secondes ;
- chaque rôle voit uniquement les données qui le concernent ;
- les données d’une école ne sont jamais visibles par une autre école ;
- les données sensibles sont protégées ;
- les actions importantes sont journalisées ;
- l’application reste utilisable sur mobile ;
- les écrans prioritaires sont rapides et clairs.

---

## 14. Priorité de développement

### Phase 1 — Base école

- authentification ;
- création école ;
- classes ;
- élèves ;
- parents ;
- utilisateurs ;
- rôles.

### Phase 2 — Vie scolaire

- présences ;
- suivi journalier ;
- agenda ;
- messages ;
- notifications.

### Phase 3 — Parent

- tableau de bord parent ;
- journal de vie ;
- galerie ;
- bulletins ;
- paiements.

### Phase 4 — Direction

- tableau de bord directeur ;
- statistiques ;
- exports ;
- relances ;
- journal d’audit.

### Phase 5 — Institutionnel

- pilotage territorial ;
- pilotage national ;
- alertes ;
- connecteur SIGE ;
- rapports agrégés.

---

## 15. Règle produit à respecter

Toute nouvelle fonctionnalité doit répondre à au moins une des trois promesses suivantes :

- aider le directeur à piloter ;
- aider l’enseignant à gagner du temps ;
- aider le parent à mieux suivre son enfant.

Si une fonctionnalité ne répond à aucune de ces promesses, elle doit être reportée.
