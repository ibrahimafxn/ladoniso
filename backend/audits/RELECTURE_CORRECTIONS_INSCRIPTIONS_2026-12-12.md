# Relecture des corrections : inscriptions, parents et comptes

Date : 12 décembre 2026. Relecture contradictoire du code modifié dans cette conversation. Aucun correctif applicatif ajouté pendant cette vérification ; les constats ci-dessous restent donc à traiter.

## Verdict

**La validation précédente était trop affirmative.** Les tests ciblés passaient, mais sept scénarios supplémentaires révèlent des défauts de révocation des accès, de reprise et de cohérence financière. Une suite de tests d’intégration a également été cassée par l’ajout d’une dépendance non reportée dans son module de test.

La transaction d’admission et le contrôle de capacité constituent des améliorations utiles. L’inscription sans paiement est conservée et ne constitue pas un défaut. En revanche, les garanties annoncées sur le retrait des accès et la reprise complète après incident ne sont pas encore assurées sur tous les chemins.

## Méthode et périmètre

Relecture des changements dans les dossiers, les pièces, les comptes parents, le service famille, les invitations, les mails, le registre des consentements et l’écran de détail du dossier. Les autres modifications présentes dans le workspace avant mon intervention, notamment les thèmes d’école, ne sont pas attribuées à ce travail.

Sept tests supplémentaires ont été exécutés contre MongoDB temporaire. Ils expriment le comportement attendu et échouent en montrant le comportement actuel. Leur ajout est conservé dans [le patch de reproduction](RELECTURE_INSCRIPTIONS_SCENARIOS.patch), sans introduire de tests volontairement rouges dans la suite courante. Le fichier temporaire utilisé pour leur exécution a été retiré.

Pour les scénarios financiers, les lignes Frais sont réelles dans MongoDB ; la panne du service d’enregistrement des paiements est simulée. Aucune base de production, aucun envoi SMTP réel et aucun encaissement réel ne sont utilisés.

## Défauts reproduits

### R01 — Haute — Un rejeu de dépôt rend l’accès à un dossier après révocation

**Scénario :** un parent dépose puis fait inscrire son enfant ; la direction délie son compte. Le retrait enlève bien ses références de l’enfant et des comptes famille du dossier. Le parent rejoue ensuite le dépôt initial avec sa clé d’idempotence.

**Résultat observé :** son identifiant réapparaît dans `comptesFamille`. Le contrôle du rejeu accepte l’identifiant ou l’adresse conservés dans le snapshot historique des responsables. Il ne vérifie pas le lien courant à l’enfant pour une ancienne première inscription.

**Impact :** l’accès aux informations du dossier peut être récupéré après son retrait. Cela ne prouve pas, à lui seul, une récupération de l’accès à toute la fiche enfant : ce second accès est celui de R02.

**Cause :** [verifierCompteRejeu](../src/inscriptions/dossiers.service.ts), lignes 975–1020, puis `rattacherCompteAuDossier`.

**Correction recommandée :** appliquer la même autorité d’accès courant à toutes les entrées, y compris les rejeux. Un ancien snapshot administratif ne doit pas constituer une preuve d’autorisation après révocation.

### R02 — Haute — La reprise de finalisation rétablit un parent explicitement délié

**Scénario :** une panne laisse l’étape COMPTES_PARENTS en attente après admission. Le compte du déclarant a néanmoins accès à l’enfant via le lien familial. La direction utilise ensuite « Délier le parent ». Elle relance enfin la finalisation du dossier.

**Résultat observé :** le compte délié est de nouveau ajouté à `parentIds`. Le provisionnement relit les responsables historiques du dossier et considère le `userId: null` du responsable courant comme un lien disponible à remplir.

**Impact :** la reprise administrative annule une décision de retrait d’accès. C’est une régression introduite par le mécanisme de reprise.

**Sources :** [finaliserAdmission](../src/inscriptions/dossiers.service.ts), étape COMPTES_PARENTS, à partir de la ligne 3303 ; [relierAEleve](../src/inscriptions/comptes-parents.service.ts), filtre autorisant un lien nul ; [unlinkParent](../src/famille/famille.service.ts).

**Correction recommandée :** distinguer « compte pas encore lié » et « lien révoqué ». Les reprises doivent respecter une décision courante et versionnée, jamais recréer une autorisation à partir du seul dossier historique.

### R03 — Haute — La réinscription remplace les responsables sans réconcilier les accès

**Scénario :** l’enfant possède deux comptes parents et deux responsables liés. Un nouveau dossier de réinscription ne porte plus que la mère. La direction valide ce dossier.

**Résultat observé :** `responsablesLegaux` ne contient plus que la mère, mais `parentIds` contient encore le père et la mère.

**Impact :** la liste des responsables et celle des comptes autorisés divergent. Le nettoyage ajouté à la modification de la famille ne couvre pas la projection effectuée lors d’une réinscription.

**Source :** [inscrireDepuisDossier](../src/inscriptions/dossiers.service.ts), remplacement des responsables et écriture de la fiche élève, lignes 3174–3215.

**Correction recommandée :** prévoir une comparaison explicite des responsables et des accès lors de l’instruction. **L’absence d’un parent dans une déclaration ne doit pas, à elle seule, révoquer ses droits : la direction doit confirmer la décision.** Une fois cette décision prise, les deux représentations doivent être cohérentes et la révocation doit couvrir les dossiers associés.

### R04 — Moyenne — Deux reprises peuvent rejouer la même étape

**Scénario :** deux demandes de reprise lisent le même dossier en attente. La seconde attend avant d’acquérir le verrou. La première termine, marque l’étape comme faite et libère le verrou. La seconde continue.

**Résultat observé :** le rafraîchissement de complétude est exécuté deux fois, alors qu’une seule exécution est attendue. Le test impose cet ordonnancement par deux barrières sur la lecture de classe.

**Cause :** la finalisation utilise `brut.etapesAdmissionFinalisees`, lu avant le verrou. Le document retourné lors de la prise de verrou n’est pas utilisé pour relire les étapes. Le verrou ne requiert pas non plus que la synchronisation soit encore nécessaire.

**Source :** [finaliserAdmission](../src/inscriptions/dossiers.service.ts), lignes 3258–3288.

**Correction recommandée :** relire l’état après acquisition, conditionner la prise à une finalisation réellement en attente, et vérifier un identifiant de propriétaire lors de chaque écriture et de la libération. Le bail de cinq minutes devrait aussi être renouvelé ou protégé par une version : un traitement lent ne doit pas continuer à écrire après avoir perdu le verrou.

### R05 — Haute — Une ligne de frais existante empêche de réparer un paiement manquant

**Scénario :** un premier versement de 4 000 FCFA est saisi avant admission. Dans le chemin de repli financier, la ligne de frais est créée avec `montantPaye: 4000`, puis l’enregistrement du Paiement échoue. La direction reprend la finalisation.

**Résultat observé :** la reprise trouve la ligne de frais et quitte immédiatement la méthode. Aucun paiement ni reçu n’est créé, mais la finalisation est déclarée terminée.

**Cause :** `if (dejaOuverte) return` confond « ligne de frais présente » et « opération financière entièrement terminée ».

**Source :** [ouvrirFraisInscription](../src/inscriptions/dossiers.service.ts), ligne 553 ; création du frais puis du paiement, lignes 557–583.

**Correction recommandée :** enregistrer la ligne de frais, le paiement et son imputation dans une transaction cohérente, avec une référence d’origine unique. Une reprise doit contrôler les pièces comptables attendues, pas seulement la présence d’une ligne.

### R06 — Haute — Une erreur de nettoyage financier reste silencieuse pour la reprise

**Scénario :** des frais provisoires impayés ont été ouverts à l’acceptation. Le dossier porte ensuite un premier versement de 4 000 FCFA. La suppression des frais provisoires échoue pendant l’admission, dans le chemin sans génération d’engagement complet.

**Résultat observé :** les frais restent à zéro payé. La ligne existante empêche la création/imputation de remplacement. Pourtant `synchronisationAdmissionRequise` vaut `false`.

**Cause :** `retirerFraisProvisoire` journalise l’erreur puis retourne normalement ; l’exécuteur marque donc FINANCES comme terminée.

**Source :** [retirerFraisProvisoire](../src/inscriptions/dossiers.service.ts), lignes 693–714, et l’appel depuis l’étape FINANCES.

**Correction recommandée :** remonter un résultat d’échec exploitable. Une erreur journalisée ne doit pas être interprétée comme une opération réussie. Couvrir cette étape avec la même stratégie transactionnelle/idempotente que R05.

### R07 — Moyenne — Corriger le nom d’un responsable peut créer un second compte

**Scénario :** le déclarant possède un compte dont l’adresse de connexion diffère de son adresse de contact au dossier. Son compte est correctement conservé par `userId`. La direction corrige une faute dans son nom avant inscription.

**Résultat observé :** le `userId` est perdu, car sa conservation exige une égalité du prénom et du nom. L’inscription crée alors un nouveau compte avec l’adresse de contact : deux comptes existent pour ce même déclarant.

**Source :** [mettreAJourFiche](../src/inscriptions/dossiers.service.ts), lignes 2441–2450.

**Correction recommandée :** identifier le responsable par une référence stable. Une correction de nom doit être indépendante d’un remplacement de personne ou de compte, qui mérite une action explicite et auditée.

## Régression de la suite d’intégration

### R08 — Moyenne — Le module de test des comptes par école ne démarre plus

L’ajout de `UploadService` au constructeur d’[InvitationsService](../src/invitations/invitations.service.ts), ligne 62, n’a pas été reporté dans les providers de [tenant-accounts.int.spec.ts](../src/auth/tenant-accounts.int.spec.ts).

**Résultat :** neuf tests échouent à l’initialisation Nest avant d’exécuter leurs assertions. Il faut ajouter un double de stockage au module de test. Ce constat concerne le module de test ; il ne signifie pas que le module applicatif de production ne démarre plus, car celui-ci importe bien UploadModule.

La comparaison avec le dernier commit confirme l’attribution : cette suite passe sur HEAD et échoue avec mes changements.

## Améliorations de code recommandées

1. **Centraliser les décisions de liaison parent–enfant.** Une même règle doit être utilisée pour le dépôt/rejeu, le rattachement, l’admission, la réinscription, le provisionnement et la révocation. Introduire des références stables et des décisions explicites plutôt que des inférences par nom, e-mail ou présence d’un lien nul.
2. **Séparer admission et finalisation.** `DossiersService` atteint 3 907 lignes. Extraire des responsabilités cohérentes pour l’admission transactionnelle, les liaisons familiales et les étapes de finalisation rendrait les garanties vérifiables sans disperser leur logique dans de petites fonctions sans autonomie.
3. **Typer les états et les résultats des étapes.** Les chaînes COMPTES_PARENTS/FINANCES et les statuts CREE/RATTACHE/IGNORE, avec un champ `motif` utilisé comme indicateur d’erreur, sont trop implicites. Prévoir des étapes typées et des résultats distincts : terminé, sans objet, erreur temporaire, intervention requise.
4. **Rendre les écritures financières complètes et rejouables.** La réussite doit correspondre à un ensemble cohérent de frais, paiements et imputations. Ajouter des tests d’intégration du vrai service financier ; le double de la suite dossiers ne couvre pas ces garanties à lui seul.
5. **Renforcer le verrou de finalisation.** État frais après acquisition, propriétaire, version et renouvellement. Utiliser une version entière pour les modifications métier serait également plus sûr qu’un horodatage à la milliseconde comme seul jeton de concurrence.
6. **Pérenniser les logos dans les mails.** Les logos utilisent actuellement des URL signées dont la durée par défaut est de 604 800 secondes, soit sept jours ([UploadService](../src/upload/upload.service.ts), lignes 122–134). Une ouverture tardive sans cache valide peut donc afficher une image cassée. Une image embarquée par CID ou une ressource publique dédiée au logo éviterait cette limite. C’est une amélioration identifiée par lecture du code, sans test de rendu Gmail/Outlook.

## Vérification globale

| Vérification | Résultat |
|---|---|
| Suite backend complète | 178 suites : 175 passent, 3 échouent. 2 438 tests passent, 11 échouent sur 2 449. |
| Suite frontend complète | 96 suites et 837 tests passent. |
| Nouveaux scénarios contradictoires | 7 exécutés, 7 échouent sur les attentes souhaitées ; leurs assertions montrent les défauts R01–R07. |
| TypeScript backend | `npx tsc --noEmit` réussi. |
| Comparaison ciblée avec HEAD dans une copie temporaire | Suite des comptes par école réussie ; les deux tests de couverture des règles d’accès échouent déjà sur HEAD. |

Les deux échecs déjà présents dans HEAD sont :

- la couverture du cloisonnement pour les deux routes de réinscription du portail famille ;
- le classement RBAC de la route personnelle `POST api/v1/auth/mfa/recovery-codes`.

Un échec de ces registres de couverture ne démontre pas à lui seul une faille d’accès : il indique qu’un contrôle attendu n’est pas déclaré dans le registre du test. Ils restent à examiner séparément. Les neuf échecs restants sont ceux de R08, introduits par mon ajout de dépendance.

## Priorité proposée

Traiter d’abord R01 et R02, puis clarifier et corriger R03. Corriger ensuite R05/R06 ensemble, R04 et R07. Adapter le module de test R08 en parallèle de ces corrections, puis transformer le patch de reproduction en tests de régression permanents.

Les améliorations de structure viennent soutenir ces corrections, sans changer la règle autorisant l’inscription sans paiement. Les sujets déjà identifiés dans le bilan précédent — ancien parcours de réinscription et affectations de plusieurs années — restent également ouverts.
