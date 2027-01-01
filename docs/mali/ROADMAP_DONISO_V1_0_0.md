# Donisô v1.0.0 • Décision de pilote COSSEF

**Audit interne du 31 décembre 2026** · Version examinée `f8b197b4` · Mali · Fondamental 2, classe de 9e A.

**Décision proposée — feu vert pour une répétition avec des données fictives. Feu rouge pour importer les dossiers réels ou ouvrir les comptes des familles.** Les tests locaux soutiennent la poursuite du projet. Il manque la preuve que les trois espaces communiquent correctement sur la version déployée, que leurs chiffres concordent et que les données ne traversent jamais une frontière d’accès, y compris après révocation.

La [présentation de 35 pages](COSSEF_Une_journee_avec_Doniso.pdf) fixe le périmètre. Les captures Angular reposent sur des réponses simulées. Les montants, notifications et identités ne décrivent aucune activité réelle de COSSEF. Le [registre de recette](RECETTE_DONISO_V1_0_0.md) relie les pages 3 à 34 à **48 parcours**. Les pages 1 et 2 donnent le contexte. La page 35 cadre un essai de deux semaines, sans paiement réel ni envoi externe.

## Ce que les tests permettent de dire

| Contrôle exécuté | Résultat | Ce qui reste à prouver |
|---|---:|---|
| Backend, tests unitaires et d’intégration | 2 666 réussis dans 197 suites | Configuration et services du futur établissement |
| API, isolation entre écoles | 147 réussis dans 2 suites | Isolation de bout en bout avec deux familles et deux classes sur le même appareil |
| Autres tests E2E API | 163 réussis dans 3 suites | Parcours complets du navigateur au stockage et retour |
| Angular | 1 078 réussis dans 131 suites | Utilisation réelle sur téléphone et réseau dégradé |
| Générateur COSSEF | 17 réussis | Correspondance entre le jeu généré et les cas illustrés dans le PDF |

**4 071 tests réussis** au total, dont 310 E2E API. Aucun test Jest ignoré. Ces volumes ne mesurent ni un pourcentage de conformité ni le nombre de promesses tenues. Aucune recette terrain signée à ce stade. Voir les [preuves et commandes de reproduction](RECETTE_DONISO_V1_0_0.md#preuves-techniques).

**Performance mobile.** TypeScript backend et compilation Angular de production réussis. Le paquet initial atteint 883,54 kB pour un budget de 700 kB. La feuille de style de l’accueil parent atteint 32,36 kB pour 32 kB. En S2, mesurer le premier affichage sur le téléphone et le réseau de référence, réduire les ressources initiales, puis rejouer les parcours avant de conclure sur la performance.

Le contrôle public a retourné HTTP 200 pour le [portail côté API](https://ladoniso-zbjw.onrender.com/api/v1/schools/public/by-slug/cossef/login-branding) avec le thème COSSEF, [l’annuaire](https://ladoniso-zbjw.onrender.com/api/v1/schools/public/directory?q=cossef) avec un résultat et la [sonde de disponibilité](https://ladoniso-zbjw.onrender.com/api/health/readiness) avec le statut ok. Aucun dossier privé n’a été lu. Aucune écriture de production.

**Risque d’exploitation.** Le service Render public déploie automatiquement `ux/sprint-1-bulletins` et le commit observé est `f8b197b4`. Le [descripteur du dépôt](../../render.yaml) indique `main` et une sonde de disponibilité. Le champ de sonde du service interrogé est vide. Avant le pilote, choisir une version figée, vérifier la sonde effective, identifier également le build Vercel et tester le retour arrière. Ne pas basculer une branche sans décision de mise en service.

## Audit des engagements, dans l’ordre du PDF

### 1. Parents • pages 3 à 11

**Présent dans le code.** Le [pointage](../../backend/src/pointage/pointage.service.ts) cible les responsables liés, avec un identifiant par élève, jour et action. Le [résumé familial](../../backend/src/parent/parent.service.ts), le [carnet](../../backend/src/carnet-numerique/carnet.service.ts), les pièces, les repas, les messages et les préférences disposent de modules et de tests associés. Les contrôles P01 à P19 détaillent la recette.

**Écart P08.** Le [guide maison](../../backend/src/aide-maison/aide-maison.service.ts) émet l’événement de devoir. Le [cahier de textes](../../backend/src/evaluations/cahier.controller.ts) enregistre le cours sans émission équivalente repérée dans cette action. Ne pas garantir une alerte automatique pour chaque exercice avant d’avoir testé séparément les deux publications. Décider avec l’école si l’alerte doit partir du cahier, du guide, ou des deux avec dédoublonnage.

**Point de vigilance.** Le pointage intercepte une erreur de notification et journalise l’échec. Une arrivée enregistrée ne prouve donc pas que le parent a reçu l’information. Tester le délai, la reprise, l’absence de doublons et le cas sans destinataire. Prévoir un canal humain pour une urgence.

### 2. Direction • pages 12 à 26

**Présent dans le code.** Les dossiers, les imports, les classes, les comptes et les encaissements ont des services distincts. Le [tableau de bord](../../backend/src/dashboard/dashboard.service.ts) filtre les non-lus par destinataire et agrège les présences. Le registre D01 à D17 sépare les vérifications de gestion, d’audit et de communication.

**Trois écarts à traiter.** Sur les appels incomplets, la direction doit distinguer présence et couverture. Sur les dossiers, les statuts du PDF n’alimentent pas tous le compteur. Sur les frais, le support et l’API emploient des précisions différentes. Les décisions chiffrées figurent ci-dessous. L’annuaire, les exports et la supervision nécessitent une validation des droits par fonction, même au sein d’une seule école.

**D10 · Communications, pages 21 et 25.** La version de travail recueille deux accords distincts dans le profil. Chaque accord est daté et lié au numéro enregistré. Un ancien accord SMS sans date doit être confirmé à nouveau. Après un changement de numéro, la famille choisit de nouveau les canaux souhaités. Le [scénario de cloisonnement](../../backend/test/cross-tenant-matrix.e2e-spec.ts) vérifie le retrait et le rejet d’un parent rattaché à une autre école.

- **WhatsApp.** L’annuaire affiche les parents autorisés au moment du chargement. Actualiser avant utilisation. Le lien ouvre une conversation et la direction confirme manuellement l’envoi. Un retrait ne supprime pas les copies déjà effectuées.
- **SMS.** La direction active les alertes disponibles pour son école. Le [service SMS](../../backend/src/sms/sms.service.ts) contrôle l’accord avant la mise en file et à chaque tentative. Les SMS sont limités au pays de l’école, avec huit chiffres locaux pour le Mali (+223). La mise en file, l’acceptation par le prestataire et la remise au téléphone sont trois étapes distinctes. Les tests simulent le prestataire.
- **Décision en attente.** Maintenir les communications externes hors du pilote. Avant activation, faire valider les tarifs et les plafonds par la direction, vérifier la couverture au Mali et obtenir des preuves de remise. Les déclencheurs sans parcours connecté restent masqués dans les réglages.

**D11 · Registre et images, pages 22 et 25.** Dans la version de travail, la direction et les administrateurs de l’école enregistrent les décisions et les retraits. Confirmer cette délégation avec COSSEF. Le registre conserve la chronologie. La famille consulte les dates et les décisions de ses enfants, sans l’identité de l’agent. Un refus explicite et un retrait bloquent la diffusion nominative.

| Support | Contrôle à reproduire avec des données fictives |
|---|---|
| Fiche élève et cantine | Vérifier le retrait de la photo, y compris pendant un dépôt. En cas d’échec de suppression dans le stockage, faire contrôler le fichier par le support. |
| Galerie et albums | Vérifier les listes, les aperçus, les favoris, le ZIP, les liens d’album et le téléchargement direct. Après retrait, aucune nouvelle URL ne doit être générée pour l’image nominative. |
| Portfolio et journal de vie | Vérifier que les photos et vidéos ne sont plus proposées et ne peuvent plus être validées. Les documents et enregistrements audio restent accessibles selon les droits habituels. |
| Registre | Contrôler le résumé et l’historique après retrait, puis changer rapidement de fiche. Rejouer le [scénario D11](../../backend/test/cross-tenant-matrix.e2e-spec.ts) avec deux écoles. |

**Limites avant pilote.** Les liens directs déjà signés restent valables jusqu’à expiration si l’objet existe encore. En production, les nouveaux liens de galerie et de portfolio expirent après cinq minutes et ceux du profil après quinze minutes. Vérifier manuellement les photos de groupe sans identifiant, les images intégrées aux PDF et les copies externes. Le retrait masque les médias nominatifs conservés dans les albums et le portfolio. Un nouvel accord peut les rendre visibles à nouveau. Faire arbitrer cette règle et les demandes d’effacement avant tout usage de photos réelles.

**D12 · Journal d’audit, pages 23 et 25.** Dans le journal détaillé, la direction et les administrateurs peuvent exporter les opérations de leur école. Le [scénario de rapprochement](../../backend/test/cross-tenant-matrix.e2e-spec.ts) compare trois opérations fictives sur deux pages et vérifie que les entrées d’une autre école restent exclues.

- Filtrer par période, acteur, action, catégorie ou résultat. Les bornes incluent les journées entières en UTC, heure de Bamako. Le tableau de bord agrège la période seule.
- Le CSV reprend toutes les pages filtrées au moment de la demande, par ordre chronologique décroissant. Le tri manuel de la page ne change pas cet ordre. Au-delà de 10 000 opérations, réduire la période pour éviter un fichier incomplet.
- Rapprocher les identifiants, les heures, les acteurs, les rôles, les actions et les résultats. Le CSV exclut les adresses IP, les chemins et les commentaires libres. Il contient les adresses électroniques des acteurs et doit rester réservé aux personnes habilitées. L’export crée sa propre entrée après la lecture.
- Avant ouverture du pilote, faire rejouer la comparaison par la direction sur des comptes de test et confirmer les personnes habilitées à conserver le fichier.

**D13 · Locaux et équipements, pages 24 et 25.** La création de la classe et le rattachement de son local sont enregistrés dans une même transaction, y compris à la rentrée. La reconduction conserve la salle liée. À défaut, Donisô recherche une salle active du même nom dans l’école avant de créer sa fiche.

- À la création, compléter la fiche immédiatement ou la retrouver dans « À compléter ». Vérifier le site, la superficie, la capacité, la construction et l’état. Recenser uniquement les équipements observés.
- Pour les classes de l’année active déjà présentes, utiliser « Rattacher les classes existantes ». Rejouer l’opération et vérifier que les capacités renseignées restent inchangées.
- Pendant la recette, signaler une urgence, comparer les compteurs filtrés au CSV puis rétablir le niveau normal. Le signalement est enregistré dans l’inventaire. La direction doit encore valider le parcours sur place.

**D14 · Paramètres et calendrier, pages 25 et 26.** Les [tests de cloisonnement](../../backend/test/cross-tenant-matrix.e2e-spec.ts) vérifient la désactivation du planning et du pointage indépendamment pour chaque école. Une sauvegarde de la fiche transmet uniquement les options de modules modifiées.

- Vérifier avec la direction le profil Mali, la 9e du deuxième cycle fondamental, l’année active et le logo après reconnexion.
- Désactiver chaque module à tour de rôle. Vérifier le refus côté serveur et le retour de l’accès après réactivation, avec la même session.
- Créer, reporter puis supprimer un congé visible. Contrôler les dates côté parent et l’exclusion des présences. Une date impossible est refusée. Si le lien vers l’agenda est absent ou étranger, la modification recrée un événement dans l’école concernée.
- La recette sur les comptes pilotes reste ouverte. Vérifier les éventuels doublons historiques dans l’agenda avant ouverture.

**D15 · Pilotage pédagogique et organisation, pages 25 et 26.** Le planning propose la salle active rattachée à la classe pour un nouveau créneau. Le personnel peut saisir un autre lieu. Le créneau conserve le nom saisi, même après renommage du local.

- Essayer deux réservations simultanées d’une même salle avec deux classes. Vérifier également le refus pour un même enseignant, puis le passage à deux heures consécutives. Les conflits de salle reposent sur le nom normalisé. Employer un nom distinct par bâtiment.
- Annuler une dictée de 60 minutes pour une semaine et programmer 45 minutes de mathématiques en remplacement. Le [bilan hebdomadaire](../../frontend/src/app/features/evaluations/parcours-enseignant.spec.ts) de ces deux séances doit afficher 45 minutes et zéro dictée.
- Pour un conseil interne, choisir la classe et décocher la visibilité parents. Vérifier les destinataires avant validation, car la cible est conservée après création. Envoyer la convocation par messagerie aux personnels concernés et contrôler la réception avec deux comptes de test.
- En recette pilote, rapprocher le bilan de classe des registres, puis tester la clôture sur une année fictive. Vérifier les archives et l’année suivante avant toute clôture réelle.

### 3. Enseignants • pages 27 à 34

**Présent dans le code.** Les [affectations](../../backend/src/sections/section-access.service.ts) tiennent compte de l’école, de l’année active et de l’enseignant. Les [tests de cours](../../backend/src/evaluations/cours.int.spec.ts) traitent les homonymes et la révocation de la saisie. Les contrôles T01 à T12 couvrent aussi les remplacements, le hors-ligne, le cahier, les groupes et les bulletins.

**Validation pédagogique nécessaire.** Le [profil ML](../../backend/src/schools/education-profile-ml.ts) comprend les 7e, 8e et 9e années. Le [scénario COSSEF](../../backend/scripts/COSSEF.md) précise que les matières et coefficients de démonstration sont fictifs. Faire signer une grille réelle par le responsable pédagogique avant tout bulletin officiel. Séparer professeur principal, intervenant par matière et remplaçant dans la recette.

## Contrat de calcul proposé à la direction

Chaque vérification utilise une école, une année, une période, une classe, une heure de référence à Bamako et la même population. Comparer les lignes sources, le calcul indépendant, la réponse API, l’écran et l’export lorsqu’il existe. Conserver les écarts, même si deux arrondis semblent proches.

| Indicateur | Constat reproductible et règle de recette | Responsable |
|---|---|---|
| D01 · Présence et couverture, p. 12 | Le serveur retient le dernier appel par élève et jour, après-midi prioritaire. Présents et cantine comptent au numérateur. 69 présents, 2 absents et 1 justifié donnent 69/72 = 95,83 %, soit 96 %. La cantine est un statut exclusif, les repas ne s’ajoutent pas. Avec seulement 12 appels tous présents, afficher aussi « 12 sur 72 renseignés » et signaler une couverture de 16,67 %. Jour fermé ou aucun appel ne valent pas 0 % d’assiduité. | Vie scolaire |
| P03 / T03 · Séances | Le résumé parent compte les lignes du mois. La direction retient la dernière séance du jour. Matin présent et après-midi absent donnent une séance présente sur deux et un dernier statut absent. Libeller les deux périmètres et conserver l’historique des corrections. | Vie scolaire |
| D02 · Dossiers, p. 13–14 | La version de travail distingue les ouverts, ceux à traiter (SOUMIS, EN_INSTRUCTION, PIECES_MANQUANTES) et ceux en attente de place (LISTE_ATTENTE). Les trois dossiers du PDF donnent 3 ouverts, 2 à traiter, 1 en attente de place. Les dossiers acceptés en attente de paiement sont exclus de ce total. Depuis le tableau de bord, vérifier l’année même si la campagne suivante est ouverte, puis filtrer par type. Le [générateur](../../backend/scripts/lib/cossef-documents.cjs) crée trois premières inscriptions. Il reste à faire confirmer la définition par COSSEF et à observer une réinscription complète et sa notification. | Secrétariat |
| D09 · Recouvrement, p. 20 | La version de travail affiche 8 100 000 / 9 360 000 = 86,54 % et un solde de 1 260 000 FCFA. L’exigible et les relances excluent les échéances futures et sans date. Les [tests du bilan](../../frontend/src/app/features/frais/frais.component.spec.ts) couvrent les filtres et les écarts. La classe est l’affectation actuelle des élèves actifs. La période porte sur les échéances, les reçus confirmés associés couvrent toutes les dates de versement. Valider ces conventions avec la comptabilité et rapprocher les pièces justificatives avant ouverture. | Comptabilité |
| T08 / P09 · Notes, p. 6 et 31 | [Calcul actuel](../../backend/src/evaluations/calcul-notes.ts) sur 20, pondération des épreuves, moyenne matière arrondie au centième, coefficient maximal des épreuves pour la matière, rang dense. À poids égaux, 15, 13, 14 et 14 donnent 14/20. Pour démontrer le rang 3/12, préparer 12 dossiers avec exactement deux moyennes distinctes supérieures. Tester ex æquo et élève sans note, hors classement. | Direction des études |
| P02 / T11 · Communication | Compter séparément événements, destinataires habilités, notifications créées, livraisons confirmées et lectures. Une préférence désactivée ne vaut pas échec. Un accusé de mise en file ne vaut pas livraison. | Référent école |

La validation hors base du jeu fourni produit 72 inscrits, 6 classes, 1 008 notes, 3 960 présences, 36 familles avec solde et les montants ci-dessus. La moyenne de maths de la **classe** de 9e A y est 14,23. Elle ne démontre ni la moyenne individuelle ni le rang de l’élève du PDF.

## Feuille de route et décisions de passage

Calendrier proposé en semaines relatives. Chaque étape dépend de sa preuve de sortie. Le pilote réel reste limité à une classe et à des familles volontaires. Les fonctions hors pilote restent au périmètre de la v1.0.0.

| Étape | Responsable proposé et travail attendu | Preuve nécessaire pour avancer |
|---|---|---|
| S1 · Isoler et cadrer | Exploitation et direction. Séparer répétition, pilote et production, bases, fichiers, secrets, files et domaines compris. Geler les versions. Valider les finalités, l’information des familles, les habilitations, la conservation et l’hébergement avec le référent compétent au Mali. | Deux écoles fictives, aucune donnée de démonstration dans le futur pilote, canaux externes neutralisés, restauration et retour arrière chronométrés. |
| S2 · Parents | Responsable familles et QA. Jouer P01 à P19 sur téléphone, dont fratrie, responsable révoqué, appareil partagé, réseau interrompu et pièces. Trancher P08. | Aucune information d’un autre enfant. Réception, refus et correction observés. Capture expurgée et preuve serveur par cas. |
| S3 · Direction | Secrétariat, comptabilité et QA. Jouer D01 à D17, rapprocher les indicateurs, contrôler les exports, les comptes désactivés et les droits locaux. | D01, D02 et D09 arbitrés. Aucun écart inexpliqué sur les chiffres exposés. Les options non ouvertes sont désactivées côté serveur. |
| S4 · Enseignants | Direction pédagogique et enseignants. Jouer T01 à T12, vérifier le programme ML, les changements d’affectation et les corrections hors ligne. | Accord sur les coefficients et les bulletins utilisés. Rejeu de l’appel et retour au parent sans doublon. |
| S5 · Répétition générale | QA, exploitation, référent données et direction. Rejouer les trois profils sur une même version sans réponses simulées. Faire les tests de cloisonnement du registre et l’exercice d’incident. | Décision écrite de pilote. Tous les cas Pilote réussis, tous les écarts arbitrés, aucune fonction non vérifiée accessible aux participants. |
| S6–S7 · Pilote réel sous conditions | Une 9e A, un référent école, des familles volontaires. Conserver le registre habituel en parallèle. Faire l’appel, publier un devoir et recueillir des réponses dans l’application. Exclure paiements, SMS, WhatsApp, courriels et push externes, photos et données de santé réelles. | Bilan quotidien puis bilan à deux semaines. Comparer l’appel au registre, les justificatifs aux décisions et les réponses aux destinataires attendus. Documenter les abandons et les retours des trois rôles. |
| S8 ou plus tard · v1.0.0 | Produit et direction. Corriger, rejouer les cas affectés et vérifier les fonctions complémentaires sur un environnement dédié. | 48 décisions documentées, chaque fonction annoncée validée ou explicitement reportée avec accord de l’école et support actualisé. Version identifiée, plan d’assistance, aucun incident critique ouvert et décision de mise en service signée. |

### Règles d’arrêt et de reprise

- **Arrêt immédiat** en cas de donnée hors périmètre, envoi au mauvais destinataire, perte de saisie, accès après révocation ou divergence d’un chiffre utilisé pour une décision. Suspendre le flux concerné, et l’ensemble du pilote si le périmètre est incertain. Revenir au registre habituel.
- **Référent école et exploitation** consignent l’heure, la version, les comptes de test et l’impact, conservent les traces à accès limité et préviennent le responsable désigné. Aucun dossier nominatif dans Git. Le responsable évalue les obligations de notification applicables.
- **Reprise** après correction, rapprochement des écritures, test de non-régression, contrôle de l’autre école et accord de la direction. Le retrait d’un participant clôt ses accès et déclenche le traitement prévu pour ses données.

### Décisions à obtenir du COSSEF

1. Qui est habilité à voir, corriger ou exporter les données de chaque classe, y compris en remplacement, et qui reçoit une alerte urgente ?
2. La direction veut-elle compter les dossiers ouverts ou les actions du secrétariat ? Quels arrondis et quelles règles de classement valide-t-elle ?
3. Quelles familles participent, quel parcours est prévu sans WhatsApp et qui assure le support ? Le [profil pays actuel](../../backend/src/schools/country-profile.ts) définit fr-ML, Africa/Bamako, XOF, +223 et WhatsApp obligatoire. Vérifier ce dernier point avant toute inscription réelle.
