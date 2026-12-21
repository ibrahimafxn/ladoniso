# Validation de DONISÔ avant publication

Exécuter depuis la racine du dépôt avec Node 22.18 ou ultérieur et les dépendances des deux projets installées par `npm ci`. Les scripts de validation ne déploient rien.

## Contrôles reproductibles

```bash
bash scripts/valider-doniso.sh
```

Le script s’arrête au premier échec. Il compile le serveur et le frontend, lance les suites Jest et la matrice HTTP multi-écoles, mesure les lectures sur le jeu pilote et vérifie la syntaxe du scénario navigateur. Relever le commit, les totaux Jest et les deux lignes JSON. Utiliser une copie de travail de test sans secrets de production. MongoMemoryServer peut télécharger son binaire à la première utilisation.

Dans Paramètres école, désactiver le pointage pour A. Vérifier le refus de lecture et d’écriture avec une session ouverte, la continuité de l’appel et l’accès de B. Réactiver le pointage et vérifier les historiques. La matrice HTTP teste le passage de A à l’état désactivé puis actif et le maintien de B. Les tests de garde vérifient que l’appel reste indépendant. Les données historiques restent en base. Les compteurs agrégés du tableau de bord direction restent calculés côté serveur.

## Mesures MongoDB

Après compilation du backend, lancer un profil à la fois sur une machine isolée.

```bash
node backend/scripts/bench-ecoles.cjs pilote
```

| Profil | Écoles | Dossiers synthétiques |
| --- | ---: | ---: |
| pilote | 10 | 5 000 |
| regional | 100 | 50 000 |
| etendu | 1 000 | 500 000 |
| national | 10 000 | 5 000 000 |

Les profils élevés demandent de l’espace disque pour MongoDB et ses index. Vérifier les ressources avant chaque montée de palier. Le script crée sa propre instance temporaire et ignore MONGO_URI. Pour chaque famille et classe, il contrôle l’école des résultats, puis relève le nombre de documents inspectés, les latences p50, p95, p99 et le débit à dix lectures simultanées. Le contrôle échoue si plus de deux fois le nombre attendu de dossiers est examiné sur la requête témoin. Comparer les résultats sur le même matériel. Ces lectures ciblées ne mesurent ni le débit HTTP global ni la capacité nationale. L’option `--check` vérifie uniquement la génération et le chronométrage.

## Parcours navigateur locaux

Démarrer le frontend sur localhost:4200 et l’API de test sur localhost:3000. Préparer une école de démonstration avec un directeur, un enseignant affecté à une classe active et un parent lié à un élève. Les comptes ont déjà accepté les politiques et finalisé leur mot de passe.

```bash
npm install --prefix "$HOME/.cache/doniso-browser" --no-save playwright
"$HOME/.cache/doniso-browser/node_modules/.bin/playwright" install chromium
NODE_PATH="$HOME/.cache/doniso-browser/node_modules" DONISO_SCHOOL=groupe-scolaire-clair-de-lune node frontend/e2e/parcours-ecole.cjs
```

Adapter le slug. Se connecter dans les fenêtres successives et compléter la MFA si demandée. Chaque rôle utilise une session indépendante. La direction ouvre les paramètres et la liste des élèves. L’enseignant consulte les sélecteurs des évaluations et bulletins. Le parent ouvre le dossier du carnet. Les deux derniers rôles doivent être redirigés lorsqu’ils demandent les paramètres. Ce test ne modifie aucun dossier. Pour automatiser avec des comptes de test compatibles, injecter HEADLESS=1 et les paires DIRECTION_EMAIL/DIRECTION_PASSWORD, ENSEIGNANT_EMAIL/ENSEIGNANT_PASSWORD et PARENT_EMAIL/PARENT_PASSWORD via un gestionnaire de secrets. Ne jamais désactiver la MFA pour exécuter ce test.

## Prévol et retour arrière

Dans l’environnement cible, après compilation, injecter la configuration par le gestionnaire de secrets puis exécuter `node backend/scripts/prevol-production.cjs`. La commande force les règles de production dans la copie des variables transmise au validateur. Elle n’ouvre aucune connexion. Contrôler séparément la disponibilité de MongoDB, Redis, du stockage privé et du courriel. Tester la restauration sur une base isolée et vérifier les effectifs par école.

Avant publication, consigner le commit validé, les versions précédentes de l’API et du frontend, la sauvegarde restaurée en test et les réglages des écoles pilotes. Publier l’API compatible avant le frontend. Vérifier les parcours sur deux établissements pilotes. En cas de fuite entre écoles, suspendre les accès concernés et conserver les journaux. Si une version précédente ignore un module désactivé, maintenir la restriction au niveau de la passerelle ou suspendre le service concerné avant tout retour arrière. Restaurer les versions compatibles et rejouer les contrôles. Ne pas écraser les nouvelles données des écoles lors d’un simple retour de version.
