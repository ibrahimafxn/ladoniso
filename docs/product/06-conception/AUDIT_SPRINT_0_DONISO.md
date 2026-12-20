# DONISÔ — Sprint 0 · Écoles, affectations et règles communes

20 décembre 2026 · Branche `fix/doniso-parcours-demonstration` · Révision étudiée `86859519c2da5bce074c920d55fac5e514d3bffe`

## Synthèse pour la direction produit

Le premier chantier doit séparer les opérations de l’année en cours de la consultation des archives. Deuxième priorité, un utilisateur à la fois enseignant et parent doit savoir dans quel espace il travaille. Ces deux changements conditionnent la réutilisation des contrôles dans les autres modules. Aucune migration de données ni modification des permissions en production pendant ce sprint.

## Méthode et limites

Lecture ciblée à révision fixe via GitHub. Le fichier backend/src/app.module.ts contient 66 lignes d’import local de modules et frontend/src/app/app.routes.ts contient 116 lignes avec « path: ». Ce sont des repères de taille, pas un taux de couverture. Échantillon de 19 fichiers de services NestJS, complété par des contrôleurs, gardes, schémas, le workflow du planning, les services Angular et cinq composants pédagogiques. Les numéros ci-dessous renvoient à cette révision. B désigne backend/src et F désigne frontend/src/app.

Deux services exécutés isolément sous Node 24 après retrait des types, décorateurs et imports du framework. Modèle de sections en mémoire avec comparaison des filtres, identifiants fictifs. Ces essais caractérisent les décisions des services. Ils ne valident ni MongoDB, ni les gardes HTTP, ni les écrans en navigateur. Aucune donnée réelle consultée. Le clonage Git n’a pas abouti. Compilation, suite complète, stockage distant et parcours intégrés restent à vérifier.

## Priorités et preuves

### 1 · Année scolaire et affectation — haute

B/sections/sections.service.ts, lignes 60–80, détermine une année par défaut pour la liste. B/sections/section-access.service.ts, lignes 32–51, retient établissement, enseignant et état actif. L’année ne fait pas partie de cette sélection. B/eleves/eleves.service.ts, lignes 129–155, utilise ces identifiants pour la liste des élèves. La reconduction crée des classes actives pour la nouvelle année (B/sections/sections.service.ts, lignes 222–280).

Essai isolé en mémoire avec une classe courante F et une ancienne classe OLD encore active du même enseignant. Le résolveur renvoie F et OLD. La présence effective de telles classes dans une école réelle reste inconnue.

Proposition pour le sprint 1. Résoudre l’année de chaque établissement côté serveur. Distinguer une consultation historique autorisée d’une opération courante. Sur les écritures, comparer année, classe, affectation et période. Ne pas désactiver en masse les anciennes classes. Inventorier d’abord les anciennes affectations actives et les valeurs manquantes. Préserver les bulletins déjà publiés. Vérifier les présences, le pointage et le planning avant de modifier le service commun.

### 2 · Identité professionnelle et familiale — haute

F/core/services/user-journey.service.ts, lignes 98–106 et 144–185. Les priorités diffèrent entre accueil et groupes de navigation. Résultats reproduits en appelant homeRouteFor et menuGroupsFor avec les mêmes rôles.

| Rôles fournis | Accueil obtenu | Groupes obtenus |
|---|---|---|
| Parent et enseignant | Tableau enseignant | Vie scolaire, communication et compte du parent |
| Parent et directeur | Tableau de direction | Les trois mêmes groupes parent |

B/eleves/eleves.service.ts, lignes 133–154, cumule les critères parent et enseignant. B/sections/sections.controller.ts, lignes 47–63, privilégie la portée enseignant. Ces comportements peuvent produire un écran vide pour un enfant scolarisé dans une autre classe. La disponibilité de ces combinaisons dans la gestion des comptes reste à confirmer.

Proposition. Si les doubles rôles sont admis, sélectionner explicitement le contexte actif sur mobile. Le serveur vérifie l’appartenance au rôle et à l’école. Accueil, liens, routes et demandes API suivent ce contexte. Réinitialiser la sélection et les données locales à chaque changement. Si les rôles sont incompatibles, contrôler cette règle à la création et à la modification du compte. Éviter toute union implicite des droits.

### 3 · Contrôle des dossiers élèves — haute

B/eleves/eleve-access.service.ts fournit assertScopedAccess pour un dossier déjà chargé et assertCanAccessEleve pour un identifiant. B/export/export.service.ts utilise déjà la seconde méthode pour les PDF aux lignes 42 et 200. Quatre autres services définissent chacun assertAccesEleve.

| Service sous B | Ligne | Première étape de factorisation |
|---|---:|---|
| appreciations/appreciations.service.ts | 40 | Transmettre le dossier déjà chargé |
| portfolio/portfolio.service.ts | 53 | Réutiliser la vérification par identifiant |
| acquis/acquis.service.ts | 36 | Préserver le contrôle de période et la compétence |
| evaluations/evaluations.service.ts | 360 | Conserver la méthode publique pour ses appelants pendant la transition |

Commencer par les appréciations. Tester les résultats avant et après remplacement, y compris les refus et les champs renvoyés. Vérifier les dépendances NestJS et éviter les doubles lectures. Garder les règles de publication, de clôture et de modification dans chaque domaine. Corriger le commentaire contradictoire de B/eleves/eleve-access.service.ts vers la ligne 100, car assertScopedAccess refuse déjà une école absente.

### 4 · Classe sélectionnée dans Angular — moyenne

Sous F/features, évaluations (evaluations, lignes 179 et 322) et bulletins (bulletin-trimestre, lignes 98 et 189) filtrent les classes séparément. Le tableau enseignant filtre par enseignantId (ligne 162). Pointage choisit la première classe active hors mode portail (ligne 62). Emploi du temps prend la première classe retournée (ligne 613).

Extraire d’abord une fonction pure de sélection. Entrées proposées — classes autorisées par le serveur, année, sélection précédente et contexte. Sortie — aucune classe, classe unique ou choix parmi les affectations. Conserver la sélection uniquement si elle reste autorisée. Garder le mode « Tous les élèves » du portail et la sélection enfant du parent à part. Sur smartphone, afficher un libellé pour une classe et un seul sélecteur pour plusieurs. Distinguer chargement, erreur réseau et absence d’affectation.

### 5 · Transfert en cours de trimestre — règle à décider

B/evaluations/evaluations.service.ts vérifie la classe de l’élève lors de la création (60–90), la classe enregistrée sur la note lors de la correction (126–150) et la classe actuelle pour l’accès au dossier (360–395). Une mutation nécessite donc une règle métier explicite. Proposition à valider avec la direction pédagogique — conserver la classe d’origine sur la note et demander une correction motivée par la direction après transfert. Tester le recalcul du bulletin, la clôture et la conservation des versions publiées.

## Contrôles existants à conserver et vérifications à mener

| Domaine | Point d’appui observé | Vérification intégrée attendue |
|---|---|---|
| Écoles | B/auth/guards/tenant.guard.ts compare les identifiants explicites à la session et distingue SUPER_ADMIN | Vérifier aussi les opérations par identifiant métier, le support et sa traçabilité |
| Parents et frais | B/parent/parent.service.ts, ligne 61, charge l’enfant en rôle parent. B/frais/frais.service.ts, ligne 801, vérifie le lien si parentId est fourni | Vérifier le passage du parent par chaque contrôleur et la révocation du lien |
| Présences et pointage | B/presences/presences.service.ts, lignes 165–200, vérifie le lot. B/pointage/pointage.service.ts, lignes 109 et 162, contrôle les deux mouvements | Vérifier qu’un lot refusé ne produit aucune écriture ni notification |
| Planning | B/emploi-du-temps/emploi-du-temps.workflow.ts contrôle la classe aux lignes 178, 269 et 342 | Tester deux établissements avec validation différente et réaffectation avant décision |
| Vie quotidienne | Le contrôleur distingue la synthèse collective des opérations individuelles aux lignes 35, 45, 65 et 94 | Confirmer les droits individuels enseignant avec le produit avant toute restriction supplémentaire |
| Photos et PDF | B/upload/upload.service.ts, ligne 81, inclut école et élève dans la clé photo. Les exports appellent le contrôle élève | Contrôler la délivrance et l’expiration des liens et la composition des PDF selon le rôle |
| Hors connexion | F/core/services/offline-db.service.ts utilise scope. F/core/auth/auth.service.ts nettoie le cache de lecture. B/offline-operations/offline-operations.service.ts rapproche opération, périmètre et empreinte | Vérifier la composition du périmètre et la réévaluation des droits au retour du réseau |
| Journaux | B/logs/logs.service.ts distingue acteur et école | Vérifier les événements de changement de classe, d’export et de correction, sans recopier les dossiers |

## Plan de recette commun à toutes les écoles

Préparer deux établissements fictifs A et B avec le même nom de classe, des années actives différentes et deux politiques de planning. Dans A prévoir deux classes courantes, une classe désactivée et une ancienne encore active. Prévoir un enseignant sans affectation, un titulaire, un intervenant multi-classes et un parent également enseignant. Exécuter les scénarios dans les deux sens A/B. Contrôler les réponses, les écritures persistées et les notifications.

| Cas | Action | Résultat cible |
|---|---|---|
| T01 | Consulter les listes et exports de chaque école | Uniquement les données de l’école et du rôle actifs |
| T02 | Ouvrir un compte sans classe puis lui attribuer une classe | Liste vide puis classe ouverte automatiquement |
| T03 | Retirer une affectation pendant une session | Prochaine opération refusée sur la classe retirée, sélection effacée |
| T04 | Conserver deux affectations, désactiver la première | Seule la deuxième reste sélectionnable |
| T05 | Changer l’année de A | B inchangée, anciennes classes absentes des opérations courantes, archives conservées |
| T06 | Passer du rôle parent au rôle enseignant | Accueil, menu, dossiers et cache concordent avec le rôle actif |
| T07 | Transférer un élève puis corriger une note | Politique de transfert validée et correction traçable |
| T08 | Clôturer un trimestre puis consulter le bulletin parent | Écriture ordinaire bloquée, version publiée stable |
| T09 | Reconnecter un appareil après retrait de classe | Aucune écriture devenue interdite, état de synchronisation visible |
| T10 | Rejouer deux fois une saisie hors connexion autorisée | Une seule opération métier enregistrée |
| T11 | Proposer le même planning dans A et B | Workflow propre à chaque établissement |
| T12 | Désactiver un module dans A | Menu et API cohérents, module inchangé dans B |

## Ordre de livraison proposé

1. Sprint 1 — automatiser T01 à T05 avant modification, puis séparer année courante et archives. Commencer par une école de test et comparer les listes avant généralisation.
2. Sprint 2 — arrêter la politique de cumul des rôles et couvrir T06. Mutualiser le contrôle élève domaine par domaine, en conservant les signatures publiques.
3. Sprint 3 — traiter T07 et T08 puis introduire les affectations par matière ou remplacement si les besoins de l’école le justifient. Ne supprimer aucun enseignantId avant rapprochement des affectations et validation du retour arrière.
4. Sprint 4 — partager la sélection de classe, valider sur téléphone, tablette et ordinateur, puis automatiser T09 à T12.

Condition de livraison proposée pour chaque lot — compilation Angular et NestJS, tests unitaires des politiques, tests HTTP avec base isolée et comparaison des résultats par école. En cas de divergence, interrompre la généralisation et conserver les restrictions les plus protectrices. Les scénarios T01 à T12 constituent une recette à automatiser, sans résultat de production revendiqué.
