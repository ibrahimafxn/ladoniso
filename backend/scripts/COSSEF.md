# DONISÔ au COSSEF • présentation du premier trimestre

**Simulation du 29 décembre 2026.** Les dates, les tarifs, les notes et les profils sont fictifs. Le référentiel malien du dépôt définit les niveaux 7e, 8e et 9e mais les domaines de ces trois niveaux y sont vides. Les six matières et leurs coefficients sont donc des choix de démonstration. Les groupes A et B sont deux sections distinctes de chaque niveau. Le jeu ne prétend pas reproduire les effectifs réels, le calendrier officiel ni les tarifs de l’établissement.

## Répéter sans base de données

Depuis backend, avec Node 20 ou plus récent, lancer ces commandes. Les trois n’ont besoin ni du fichier .env ni de MongoDB.

~~~sh
npm run test:cossef
npm run seed:cossef -- --preview
npm run demo:cossef
~~~

Ouvrir DONISO_COSSEF.html dans le navigateur. Les classes et les albums se déplient. Ce support autonome utilise les données du générateur. Il ne reproduit pas l’interface Angular. Renommer le fichier avant de régénérer, la commande refuse d’écraser un exemplaire existant.

## Démonstration en 12 minutes

1. **Direction, deux minutes.** Choisir 2026-2027. Montrer les 75 dossiers, dont 72 inscrits. Ouvrir DEMO-COS-26-074 pour voir une pièce manquante. Les dossiers 073 et 075 sont respectivement en instruction et en attente. Aucun des trois n’a créé de dette ni d’élève actif. Ouvrir ensuite 001 et montrer l’historique, les justificatifs fictifs, le parent et le versement initial.
2. **Roland, trois minutes.** Sélectionner la semaine du 14 décembre puis celle du 28 décembre. Montrer vingt créneaux de maths sur six classes et les deux semaines de congé. Comparer les moyennes de maths de 9e A (14,23) et 9e B (11,48). Les classes ont douze élèves. Chaque moyenne de maths porte sur quatre épreuves de même poids. Ne pas confondre la moyenne des maths avec le classement général.
3. **Parcours individuel, deux minutes.** En 7e A, chercher Aïssata Traoré (Démo). Du 12 octobre au 14 décembre, elle passe de 8 à 10, puis 13 et 15 en maths. Moyenne de maths 11,50 et moyenne générale 12,69 sur 20. Montrer les deux premiers objectifs en cours, les deux derniers acquis, l’appréciation et l’échange avec la famille. Le seuil de 12 pour un acquis est illustratif. Les écrans accessibles dépendent des modules et du rôle. Utiliser l’aperçu pour illustrer le côté famille si le portail ne propose pas les acquis au collège.
4. **Vie scolaire, deux minutes.** Consulter le 25 novembre. Aïssata est absente, son repas est marqué absent et elle ne participe pas au taekwondo. Comparer avec le mercredi suivant. Le club gratuit a 18 inscrits, deux en attente et onze séances. Les 55 menus de la cantine couvrent 48 élèves. Les allergènes sont illustratifs. Ouvrir le journal du 4 décembre et l’album Le labo de Roland. Les six albums comprennent 36 illustrations originales et les 12 publications reprennent des cartes pédagogiques.
5. **Finances, deux minutes.** Montrer une famille soldée (001), un règlement partiel (002) et une mensualité impayée (003). Pour 004, novembre et décembre restent dus. Les 396 reçus confirmés représentent 8 100 000 FCFA sur 9 360 000 FCFA exigibles. Il reste 1 260 000 FCFA répartis entre 36 familles. Inscription de 20 000, trois mensualités de 30 000 et, pour 48 élèves, trois mois de cantine à 10 000. Le modèle financier utilise des lignes importées et des reçus, sans transaction bancaire ni génération de créances futures.
6. **Conclusion, une minute.** Demander à la direction quels indicateurs elle souhaite consulter chaque lundi. Demander à Roland de choisir une classe puis une compétence pour identifier les élèves à accompagner à la rentrée.

Les messages sont des exemples de correspondance interne, y compris les réponses fictives. Aucun SMS, courriel, WhatsApp, appel de paiement ou notification push n’est émis par le script. Aucune photo réelle ni donnée médicale individuelle n’est créée.

## Préparer la démonstration DONISÔ

Utiliser une copie de démonstration sans données réelles, avec les tâches de notification externes désactivées. L’API de démonstration doit utiliser la même base, la même clé de chiffrement et le même bucket que le script. Les données existantes d’autres scénarios peuvent modifier les indicateurs globaux. Prendre un instantané avant import.

- Installer les dépendances du backend et utiliser la configuration de développement habituelle, notamment le chiffrement et MinIO. MongoDB doit accepter les transactions (replica set ou Atlas). Aucun repli vers des écritures non transactionnelles.
- Conserver la fiche COSSEF du catalogue, le pays ML, le slug cossef, l’année active 2026-2027, un compte DIRECTEUR ou, à défaut, ADMIN de cette école et le compte enseignant Roland. Si plusieurs comptes correspondent, renseigner COSSEF_ROLAND_ID. Le script ne crée pas de deuxième Roland, ne modifie aucun mot de passe existant et ne remplace aucune section. Les nouveaux comptes fictifs ont des secrets aléatoires non communiqués. Les accès de présentation sont ceux de la copie de démonstration.
- En développement, la base de test partagée ladoniso utilise MONGO_URI et le bucket ent-photos. COSSEF_DEMO_URI reste prioritaire si elle est définie pour une copie dédiée. Vérifier la cible affichée avant import. La base partagée ne doit contenir que des écoles de test.
- Le script refuse les conflits de créneaux de Roland, les menus existants aux mêmes dates, les noms de classes réservés et le club homonyme. Ne pas supprimer des données réelles pour contourner ces refus.

~~~sh
# Validation des documents Mongoose et des pièces par défaut sans connexion
npm run seed:cossef -- --validate

# Simulation avec la campagne de la copie, sans écriture
npm run seed:cossef

# Base partagée de développement, uniquement après simulation réussie
COSSEF_CONFIRM=ladoniso:cossef:2026-2027 COSSEF_CONFIRM_BUCKET=ent-photos npm run seed:cossef -- --apply
npm run check:cossef

# Alternative pour une copie dédiée doniso_demo et son bucket doniso-demo
COSSEF_CONFIRM=doniso_demo:cossef:2026-2027 COSSEF_CONFIRM_BUCKET=doniso-demo npm run seed:cossef -- --apply
npm run check:cossef
~~~

Le contrôle rapproche les identifiants, les champs métier et la présence des objets. Il ne compare ni les mots de passe ni les valeurs chiffrées aléatoires. Une seconde exécution ne remplace pas un lot divergent. Les objets MinIO sont déposés avant la transaction MongoDB et leurs chemins sont déterministes. Une interruption peut laisser des objets isolés. Restaurer l’instantané de la copie et du bucket pour réinitialiser une séance. Ne pas lancer un nettoyage général.

La simulation affiche le rôle retenu pour la direction. Les comptes SUPER_ADMIN et celui de Roland sont exclus de ce choix. Le script ne crée aucun compte de direction et ne change aucun rôle.

La campagne 2026-2027 est réutilisée si elle existe. Sinon, seule la commande --apply ajoute une campagne fermée dans la transaction des dossiers. Les inscriptions publiques restent fermées pour cette campagne. La simulation et --validate ne créent rien en base.

## Maintenance

- seed-clair-de-lune-classe.cjs fournit la fabrique Mongoose partagée et les spécimens PDF. Sa commande historique garde ses valeurs par défaut.
- lib/cossef.cjs définit le calendrier, le planning, les évaluations et les frais. lib/cossef-documents.cjs construit les références. lib/cossef-vie.cjs produit le suivi des familles. Les modules galerie, pièces et contrôles sont indépendants.
- Pour toute adaptation des hypothèses, actualiser la provenance du scénario, les contrôles, l’aperçu et le guide. Tester sur une nouvelle copie de démonstration. Ne pas lancer deux scénarios concurrents sur la même école.
