---
id: ROADMAP_DS_DABO
titre: Roadmap de partenariat DONISO × DS DABO
version: 1.0
date: 2026-12-25
owner: Produit DONISO
statut: Proposition à cadrer avec la direction
---

# Roadmap proposée — DONISO × École Privée Moderne DS DABO

## 1. Intention

Proposer à DS Dabo, à Daoudabougou (Bamako), un système de suivi scolaire qui renforce ses priorités publiques : admission et diagnostic, progression DEF/BAC, sécurité des départs, transport scolaire et relation rapide avec les familles.

La stratégie est d’adapter et configurer les capacités DONISO par profil pays, puis de co-concevoir les parcours spécialisés qui manquent. Cette roadmap n’annonce pas que les fonctions proposées sont déjà livrées, ne fixe aucun prix ou engagement contractuel et ne présume pas que la direction a accepté un pilote.

## 2. Recherche publique et garde-fous

### Périmètre de la recherche

Recherche réalisée le **25 décembre 2026** sur les pages publiques accessibles à partir de [dsdabo.com](https://www.dsdabo.com/), y compris les sections `#hero`, `#atouts`, les cycles, la galerie, les lauréats, les témoignages, la FAQ et les coordonnées. Le site est une page d’accueil unique avec navigation par ancres. Les URL publiques `sitemap.xml` et `robots.txt` ont répondu 404.

Lecture uniquement : aucune modification de `dsdabo.com`, aucun envoi de formulaire, aucune tentative de connexion à l’administration et aucun appel d’écriture à leurs services. Les informations proviennent du contenu public de l’école et ne sont pas vérifiées indépendamment.

### Ce que l’école affiche

- **Cursus complet** : maternelle, premier cycle fondamental de la 1re à la 6e année, second cycle de la 7e à la 9e année et lycée de la 10e à la 12e année; séries annoncées au lycée : sciences exactes, sciences expérimentales, économie et lettres.
- **Admission et diagnostic** : demande d’inscription via WhatsApp ou au secrétariat; le dossier annoncé comprend acte de naissance, derniers bulletins et deux photos d’identité. La page présente un test d’entrée diagnostique de 9e en français et mathématiques, annoncé comme réalisable en ligne ou sur place, puis une remise à niveau individualisée.
- **Évaluation et réussite** : évaluations mensuelles au premier cycle, devoirs surveillés, examens blancs DEF trimestriels, préparation au BAC et suivi individuel des performances.
- **Communication famille** : WhatsApp est présenté comme le canal rapide pour obtenir la fiche d’inscription et poser des questions.
- **Protection et sorties** : établissement clos, filtrage des visiteurs, surveillance des entrées, sorties avec accord parental écrit ou tuteur légal identifié, surveillance des récréations.
- **Transport** : ramassage par itinéraires dans Bamako, chauffeur et accompagnateur à bord; l’école met en avant la ponctualité et la sécurité du trajet.
- **Hygiène et santé** : nettoyage/désinfection réguliers, eau annoncée comme filtrée et potable, lavage des mains et sensibilisation.
- **Ouverture éducative** : anglais et informatique dès la 7e année, bibliothèque, activités culturelles et sportives, sciences pratiques, orientation vers les études supérieures.
- **Informations de contact publiées** : Daoudabougou, en face de l’arrêt de bus de l’IUG; `info@dsdabo.com`; WhatsApp `+223 78 04 50 50`; secrétariat `+223 68 04 50 50`; horaires affichés du lundi au vendredi 07 h 30–17 h et samedi 08 h–13 h.

Les informations ci-dessus ne démontrent pas le fonctionnement interne ni la disponibilité effective de chaque service.

### Points à vérifier avec la direction — sans jugement sur le site

- Le site annonce un test en ligne pour la 9e, tandis que le bouton de test visible est balisé comme ouverture de la modale WhatsApp. Vérifier avec la direction le parcours de test réellement opérationnel avant de concevoir une intégration.
- Les chiffres animés de la page ont des valeurs initiales à zéro et des cibles configurées en script; la page affiche par ailleurs une promesse de 100 % de réussite. Ne reprendre aucun chiffre dans un tableau de bord sans source, période, population et validation de la direction.
- Confirmer les niveaux/cycles et appellations officiels maliens, les séries du lycée, les critères d’admission, les pièces à conserver et le calendrier de l’année cible.
- Confirmer le numéro WhatsApp officiel et son propriétaire, l’adresse e-mail de la direction qui servira réellement au compte administrateur, ainsi que la personne habilitée à créer des accès.
- Clarifier les protocoles de sortie, la gestion des visiteurs, les itinéraires, arrêts, listes d’élèves par bus et consignes d’incident.
- Faire valider le droit applicable au Mali, les rôles de responsable/sous-traitant, la localisation et les transferts des données, l’information des familles, les durées de conservation et les conditions d’hébergement avant d’utiliser des données d’enfants.

## 3. Référentiel national Mali et création uniforme

Cette spécification fixe l’architecture de la capacité de création pour tous les établissements maliens, pas seulement DS Dabo.

| Élément | Décision |
|---|---|
| Profil pays | `ML-2026.1`, indépendant du profil `CI-2026.1` |
| Cycles | Préscolaire, Fondamental 1er cycle, Fondamental 2e cycle, Secondaire général, Secondaire technique, Formation professionnelle |
| Fondamental activable | 1re à 9e année |
| Secondaire général activable | 10e à 12e année |
| Référents à confirmer | Sections préscolaires, filières techniques, séries générales, CAP/BT et autres parcours professionnels |
| Diplômes pris en compte | DEF, Baccalauréat, CAP, BT |
| Règle d’indépendance | Aucun niveau, cycle, matière, coefficient ou barème ivoirien n’est ajouté automatiquement |

### Parcours super-admin

1. Sélectionner Mali.
2. Charger le profil pédagogique Mali.
3. Sélectionner le type d’établissement.
4. Sélectionner les cycles proposés.
5. Sélectionner les niveaux ouverts.
6. Générer les divisions A, B, C ou les créer manuellement.
7. Configurer l’année scolaire.
8. Créer le compte directeur.
9. Valider puis créer l’établissement.

Les classes sont uniquement générées à partir des niveaux sélectionnés. Les divisions restent configurables. Une classe appartient à une école et à une année, est unique dans cette année, est journalisée et ne doit pas être dupliquée lors d’une nouvelle tentative.

### Génération proposée

Pour un établissement proposant les deux cycles fondamentaux :

- Fondamental 1er cycle : 1re année A, 2e année A, 3e année A, 4e année A, 5e année A, 6e année A.
- Fondamental 2e cycle : 7e année A, 8e année A, 9e année A.

Pour un lycée général validé : 10e année A, 11e année A, 12e année A.

Les nomenclatures détaillées du préscolaire, les séries du lycée, les filières techniques, les matières, coefficients, périodes, conditions de passage et examens nationaux ne sont activés qu’après validation. Le moteur reste commun, les référentiels restent séparés.

### Livrables techniques associés

- Référentiel `education-profile-ml` versionné et indépendant.
- Assistant super-admin piloté par le pays et les cycles disponibles.
- Validation serveur des cycles/niveaux, du WhatsApp `+223` à huit chiffres et des doubles de création.
- Préservation stricte des profils, années et référentiels historiques.
- Tests Mali/CI, génération de classes, isolation, reprise après erreur et changement d’année.

Les sources publiques nationales déjà recensées identifient les grandes catégories d’enseignements et les diplômes, mais ne doivent pas être utilisées pour inventer les coefficients ou les barèmes. Leur activation finale exige une validation ministérielle, directionnelle ou pédagogique documentée.

## 4. Besoins et adéquation avec DONISO

| Besoin apparent | Base DONISO existante | Travail restant |
|---|---|---|
| Créer école, année, classes et comptes | Assistant de création via supervision, écoles multi-tenant, cycles et comptes initiaux | Profil Mali commun à toutes les écoles ML; nomenclature des niveaux maliens et configuration réelle DS Dabo |
| Admissions et réinscriptions | Dossiers, pièces justificatives, complétude, portail de suivi et affectation | Mapper les pièces/processus DS Dabo; cadrer les cohortes sans inventer leurs critères |
| Test diagnostique de 9e | Évaluations, dossiers et suivi pédagogique sont disponibles | **Nouveau parcours** : banque de questions, invitation sûre, passation, correction et plan de remise à niveau |
| Évaluations, examens blancs et bulletins | Évaluations, appréciations, bulletins et indicateurs scolaires | Vérifier programmes, matières, barèmes, périodes DEF/BAC et formats maliens avant recette |
| Informer les familles sur absences et résultats | Présences, messagerie, espace parents et notifications | Valider préférences, destinataires, canal local et calendrier de communication |
| Maintenir la promesse WhatsApp | Numéros école/famille et utilitaires de lien WhatsApp présents; profil ML ajouté dans cette évolution | Commencer par un lien click-to-chat validé; tout envoi automatisé exige fournisseur/API officiels, consentement et budget |
| Sécuriser le départ d’un élève | Présences, pointage, sorties et gestion des responsables sont des briques existantes | **Évolution à valider** : workflow de sortie, autorité de retrait, journal de remise et confirmation de l’identité |
| Organiser le transport par bus | Agenda, présences et alertes peuvent soutenir les communications | **Nouveau domaine** : lignes/arrêts, affectations, manifeste, embarquement/débarquement, accompagnateurs et gestion des incidents |
| Documenter hygiène et interventions | Modules vie scolaire et santé existants, sans registre présenté ici comme suivi sanitaire des locaux | Évaluer un registre minimal de rondes, interventions et incidents, sans données médicales inutiles |
| Bibliothèque et orientation | Ressources, agenda et suivi pédagogique constituent des briques partielles | Catalogue/prêts de livres et parcours d’orientation sont des développements distincts, à prioriser après les flux essentiels |

Le détail des capacités, des limites et des statuts est maintenu dans [l’inventaire fonctionnel DONISO × COSSEF](FONCTIONNALITES_DONISO_COSSEF.md); les mentions de modules ne sont pas une promesse d’activation ou de compatibilité Mali.

## 5. Roadmap par lots et critères de décision

Les durées sont des **fenêtres de cadrage relatives** après accord et disponibilité des responsables; elles ne sont pas des estimations contractuelles.

### Lot 0 — Profil pays réutilisable et garde-fous d’enrôlement

**Statut : socle logiciel engagé dans le dépôt, à valider par tests et revue.**  
**Fenêtre indicative : avant le pilote.**

- Profil de pays ML sélectionnable dans l’assistant de création de supervision.
- Paramètres appliqués par le serveur à toute nouvelle école ML : Mali (`ML`), français (`fr-ML`), fuseau `Africa/Bamako`, devise `XOF`, profil versionné `ML-2026.1`.
- Coordonnée WhatsApp obligatoire au profil Mali, avec indicatif `+223`, exactement huit chiffres nationaux, vérifiée côté interface et serveur puis normalisée au format `+223XXXXXXXX`.
- Création idempotente, école séparée par tenant, compte administrateur et invitation selon la politique de création déjà en place.
- Conserver `calendarNeedsValidation`: un profil pays n’invente pas le calendrier scolaire officiel.
- Aucun réglage conditionnel propre à DS Dabo n’est codé. Une autre école au Mali reprend le même profil `ML`.

**Sortie :** tests CI/ML, création d’essai sans données élèves, validation UX à 360 px et confirmation que les écoles ivoiriennes gardent leur profil.

### Lot 1 — Découverte et configuration DS Dabo

**Fenêtre indicative : 1 à 2 semaines après accord.**

- Atelier court avec direction, admission, enseignants, surveillance et responsable transport.
- Faire confirmer nom légal, ville/quartier, contacts, adresse, niveaux ouverts, année de rentrée, administration et e-mail administrateur.
- Dans la supervision, créer une école d’essai avec le profil ML; saisir le WhatsApp confirmé par la direction (le site affiche `+223 78 04 50 50`), sans supposer que le courriel public `info@dsdabo.com` est l’identifiant de la direction.
- Constituer une structure de classes provisoire à valider, sans reprendre d’élèves réels. Configurer droits, calendrier provisoire, consentements, mode de notification et procédure d’assistance.
- Valider les responsabilités de traitement, le contrat, l’hébergement et les conditions locales avant une éventuelle bascule vers des données réelles.

**Sortie :** fiche de configuration approuvée, responsables désignés, plan de reprise/retour arrière et démonstration avec données fictives.

### Lot 2 — Admission et diagnostic de 9e

**Fenêtre indicative : 2 à 4 semaines après validation des règles pédagogiques.**

- Adapter le parcours d’inscription aux pièces et étapes validées.
- Prototyper l’épreuve de français/mathématiques, invitation à durée limitée, passation contrôlée et accessible sur téléphone ou au secrétariat.
- Restituer les résultats et compétences à l’équipe; proposer une remise à niveau décidée par l’enseignant, pas par une décision automatique.
- Laisser la décision d’admission et l’affectation à la direction; tracer les corrections et modifications.

**Sortie :** recette par responsables pédagogiques, scénario papier/présentiel de secours et validation de conservation des résultats.

### Lot 3 — Suivi pédagogique DEF/BAC

**Fenêtre indicative : 3 à 5 semaines, chevauchement à décider avec le lot 2.**

- Cartographier les disciplines, séries de lycée, trimestres/périodes, barèmes, devoirs surveillés et examens blancs.
- Configurer les évaluations et bulletins existants au cadre validé par l’école; séparer résultats officiels, examens blancs et diagnostics.
- Définir une vue direction : progression par classe/matière, élèves nécessitant une attention humaine, données manquantes, dates et source.
- Mettre en place le suivi individuel et les plans de renforcement décidés par les enseignants.

**Sortie :** bulletin exemple validé et rapprochement manuel avec des résultats fictifs connus.

### Lot 4 — Présences, sécurité des sorties et communication parents

**Fenêtre indicative : 2 à 4 semaines.**

- Paramétrer appel, retards, absences, justificatifs et notifications in-app; tester SMS seulement si fournisseur local, coûts et consentements sont validés.
- Formaliser les personnes autorisées à récupérer l’élève, les autorisations écrites, le contrôle au départ, le journal de remise et la procédure en cas de doute.
- Définir les messages opérationnels aux familles : absence, retard, bulletin, réunion et changement exceptionnel; éviter les messages contenant des données scolaires sensibles sur écran verrouillé.
- Proposer un lien WhatsApp manuel/click-to-chat pour la prise de contact. Toute automatisation via WhatsApp Business API est une intégration externe à cadrer, pas une capacité comprise dans le profil pays.

**Sortie :** exercices avec comptes fictifs, double vérification des droits famille et procédure hors connexion.

### Lot 5 — Transport scolaire sécurisé

**Fenêtre indicative : 4 à 8 semaines, après description des trajets et responsabilités.**

- Recenser véhicules, lignes, arrêts, horaires et accompagnateurs; limiter les données d’adresse à ce qui est indispensable.
- Affecter les élèves aux lignes et produire des listes quotidiennes contrôlées par rôle.
- Concevoir les états d’embarquement et de débarquement et les messages d’exception (retard, absence, changement d’arrêt).
- Ajouter un journal d’incident et une procédure de rapprochement avec les adultes autorisés à recevoir l’élève.
- Reporter le GPS temps réel jusqu’à une analyse de nécessité, de sécurité, de consentement, de coût réseau et de conservation; ne pas en faire un prérequis.

**Sortie :** simulation d’un trajet aller/retour avec enfants fictifs, réseau indisponible et changement d’accompagnateur.

### Lot 6 — Hygiène, bibliothèque et orientation

**Fenêtre indicative : à prioriser après retour d’expérience des lots 1 à 5.**

- Évaluer un registre des opérations de nettoyage, contrôles d’eau et incidents d’hygiène avec responsables et horodatage, sans confondre ce registre avec une certification sanitaire.
- Si souhaité, tester un catalogue minimal de bibliothèque, emprunts/retours et suivi des retards.
- Cadrer l’orientation par série, objectifs d’étude et rendez-vous famille/élève; laisser les décisions aux conseillers et à l’école.

**Sortie :** chacune de ces options doit avoir un responsable métier, une utilité mesurable et un périmètre de données justifié avant développement.

### Lot 7 — Bilan et décision d’extension

**Fenêtre indicative : après une période d’usage convenue avec la direction.**

- Examiner l’adoption par les enseignants/familles et la qualité des saisies.
- Mesurer appels enregistrés, délais de prise en charge, dossiers complets, examens publiés à temps, remises d’élèves consignées et incidents transport traités.
- Présenter les limites, coûts récurrents, besoins de support et demandes d’évolution.
- Décider avec la direction de poursuivre, corriger, élargir ou arrêter.

## 6. Priorisation

| Priorité | Parcours | Justification |
|---|---|---|
| P0 — obligatoire | Profil ML, contacts, accès, année/cycles et conformité | Base sûre et réutilisable pour toute école malienne |
| P1 — priorité élevée | Admissions, test 9e, résultats DEF/BAC et bulletins | Promesses pédagogiques distinctives affichées par l’école |
| P1 — priorité élevée | Présences, sorties autorisées et communication familles | Sécurité de l’enfant et confiance des parents |
| P1 — à cadrer | Transport scolaire | Besoin fortement mis en avant; domaine non couvert par un suivi de trajets dédié |
| P2 — après pilote | Registre hygiène, bibliothèque, orientation enrichie, automatisations WhatsApp | Valeur à confirmer; nécessite règles, responsables ou partenaires dédiés |
| Exclu par défaut | GPS en direct, décision automatique d’admission/réussite, ingestion du site | Non nécessaire au pilote initial et risque accru pour les enfants/la vie privée |

## 7. Comment créer DS Dabo sans code propre à l’école

1. Depuis **Supervision → Créer une école**, sélectionner le pays **Mali (ML)**.
2. Le serveur applique le profil commun de toutes les écoles maliennes : fuseau, langue, devise, version pays et format WhatsApp.
3. Entrer l’identité vérifiée de l’école, le contact WhatsApp officiel de huit chiffres nationaux (le site affiche `78 04 50 50`) et l’adresse e-mail réellement autorisée pour le compte direction.
4. Choisir les cycles, l’année et les paramètres validés; laisser le calendrier à confirmer et ne pas créer de classes avec des codes ivoiriens faute de référentiel malien approuvé.
5. Revoir le récapitulatif et créer un environnement d’essai; créer l’école de production seulement après accord explicite, validation des contacts et cadrage contractuel/juridique.

**À confirmer :** cette livraison adapte le formulaire et le modèle de création aux profils `CI`/`ML`; elle ne crée pas un enregistrement réel DS Dabo dans une base de production. L’adresse administrateur, l’année de démarrage, l’agrément, la liste des classes et la décision de pilote doivent être fournis/validés par la direction.

## 8. Liens publics consultés

- [Accueil et parcours scolaires](https://www.dsdabo.com/#hero)
- [Atouts : sécurité, hygiène, bus, test 9e, équipe, informatique et bibliothèque](https://www.dsdabo.com/#atouts)
- [Cycles et niveaux](https://www.dsdabo.com/#cycles)
- [Vie scolaire et galerie](https://www.dsdabo.com/#slideshow)
- [Lauréats et témoignages](https://www.dsdabo.com/#prodiges)
- [Avis parents](https://www.dsdabo.com/#avis)
- [FAQ admissions, sécurité, hygiène, transport et horaires](https://www.dsdabo.com/#faq)
- [Contact et localisation](https://www.dsdabo.com/#contact)

## 9. Historique

| Version | Date | Changement |
|---|---|---|
| 1.0 | 2026-12-25 | Recherche publique et roadmap école; profil Mali réutilisable, WhatsApp +223/8 chiffres, besoins, phasage et garde-fous |
| 1.1 | 2026-12-25 | Référentiel Mali indépendant, cycles/niveaux, génération de classes, assistant uniforme et tests de non-régression |
