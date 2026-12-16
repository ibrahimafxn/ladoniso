# Audit du parcours des dossiers d’inscription

> Ce rapport décrit les constats avant correction. Voir le [bilan des corrections et de la liaison des parents](CORRECTIONS_INSCRIPTIONS_COMPTES_PARENTS_2026-12-12.md) pour l’état actuel.

Date : 12 décembre 2026. Périmètre : invitations et campagne, portail famille, instruction direction, pièces, entretien, inscription, affectation, paiement et réinscription. Analyse du code local et tests sur une base MongoDB temporaire ; aucune donnée de production consultée.

## Conclusion

**Oui, le parcours principal inscrit et affecte automatiquement l’enfant à partir du dossier.** Cela se produit au clic **« Inscrire l’enfant »**, pas lors de la validation de l’entretien, de l’acceptation du dossier ou de l’enregistrement d’un paiement.

L’affectation utilise l’établissement et l’année du dossier, son niveau demandé (ou une correction explicite de la direction), puis cherche une classe active disposant d’une place. Le frontend de détail ne transmet actuellement aucune classe précise : il laisse le serveur choisir la première classe disponible au niveau retenu.

**L’inscription sans paiement est une règle métier explicitement confirmée par le propriétaire du produit et doit être conservée.** Le paiement doit donc rester un suivi financier distinct du droit à entrer en classe.

Le parcours nominal fonctionne, mais plusieurs écritures ne sont pas coordonnées : un dossier peut annoncer une situation différente de la fiche élève, de la classe ou des frais.

## 1. Parcours réellement exécuté

```mermaid
flowchart TD
  A[Mail de campagne ou invitation] --> B[Connexion ou création du compte parent]
  B --> C[Dépôt du dossier : SOUMIS]
  C --> D[EN_INSTRUCTION]
  C --> E[PIECES_MANQUANTES]
  D --> E
  E --> D
  D --> F[ACCEPTE_SOUS_RESERVE_PAIEMENT]
  D --> G[LISTE_ATTENTE]
  G --> F
  F --> G
  F --> H[Action distincte : Inscrire l’enfant]
  H --> I[Élève actif et affectation automatique]
  I --> J[Dossier INSCRIT]
  D --> K[REFUSE]
  E --> K
  G --> K
  C --> L[ANNULE]
  D --> L
  E --> L
  F --> L
  G --> L
  J --> L
```

Sources : [table des états](../src/inscriptions/dossier-scolarite.schema.ts), [service des dossiers](../src/inscriptions/dossiers.service.ts), [action frontend](../../frontend/src/app/features/dossier-detail/dossier-detail.component.ts).

| Étape | Effet réel | Crée une inscription en classe ? |
|---|---|---|
| Invitation / mail de campagne | Donne accès au portail ; ne constitue pas un dossier déposé | Non |
| Dépôt | Crée le dossier SOUMIS, ses pièces attendues et le lien au compte famille | Non |
| Instruction / pièces | Décisions administratives ; les validations/refus de pièces peuvent réaligner l’état | Non |
| Validation de l’entretien | Enregistre réponses, engagement financier et attestation d’entretien | Non |
| Acceptation | Change l’état ; crée une fiche élève provisoire inactive pour une première inscription et tente d’ouvrir les frais | Non |
| Versement | Enregistre le premier versement dans le dossier | Non |
| Inscription effective | Contrôle l’état, l’entretien, les pièces, la configuration financière si engagement accepté ; affecte l’élève et finalise le dossier | Oui |
| Annulation après inscription | Change actuellement le dossier, sans retirer l’élève de sa classe | **Incohérence** |

Le passage générique à INSCRIT est interdit : le service impose l’opération dédiée. Les pièces peuvent faire l’objet d’une dérogation explicite et tracée. L’entretien est requis sans dérogation. L’absence de paiement ne bloque pas.

L’acceptation ne réserve techniquement aucune place : les capacités sont calculées sur les élèves actifs déjà affectés. Plusieurs dossiers acceptés peuvent donc viser la même dernière place. Le libellé et les commentaires parlant d’une place promise doivent éviter de laisser croire à une réservation garantie.

## 2. Anomalies prioritaires

Les constats **reproduits** disposent d’un scénario ajouté dans le groupe « Audit du parcours » des [tests MongoDB](../src/inscriptions/dossiers.service.int.spec.ts). Les autres constats sont issus de la lecture des chemins d’exécution ; ils ne sont pas présentés comme des incidents observés en production.

### A01 — Haute — L’acceptation verrouille prématurément les corrections — reproduit

Dans `ouvrirFraisAAcceptation`, la première inscription crée un élève inactif puis renseigne `dossier.eleveId`. Mais `mettreAJourFiche` considère toute présence d’`eleveId` comme une inscription terminée et refuse les modifications avec « Cet enfant est inscrit ».

**Reproduction :** déposer → instruire → accepter → corriger la ville de naissance. La correction est refusée alors que le dossier n’est pas INSCRIT et que la fiche est inactive. Le même identifiant reste présent si le dossier retourne en liste d’attente. Le service des autorisations famille utilise également l’absence d’`eleveId` comme condition d’édition.

**Conséquence :** la direction ne peut plus corriger une identité ou une formule après acceptation. Une formule incompatible peut bloquer l’inscription tout en étant devenue impossible à corriger sur le dossier.

**Correction recommandée :** distinguer la référence technique de l’élève provisoire de l’admission effective ; verrouiller selon l’état métier et les droits. Prévoir le devenir de l’élève provisoire après annulation.

Sources : [service, méthodes ouvrirFraisAAcceptation / mettreAJourFiche](../src/inscriptions/dossiers.service.ts), [édition des autorisations famille](../src/inscriptions/dossier-autorisations-famille.service.ts).

### A02 — Haute — Un brouillon invalide les réponses sans invalider l’entretien — reproduit

`enregistrerEntretien` remplace les blocs `autorisations` et `financier` à chaque enregistrement. En mode brouillon, il ne supprime pas une attestation `entretien` déjà existante. `inscrireDepuisDossier` vérifie uniquement la présence de cette attestation.

**Reproduction :** valider un entretien complet → enregistrer un brouillon `{ valide: false }` → valider les pièces → inscrire. Les réponses deviennent nulles, l’ancienne attestation reste présente et l’inscription aboutit.

**Conséquence :** le dossier peut être admis avec une attestation qui ne correspond plus aux réponses actuelles. Le remplacement complet du bloc financier peut aussi supprimer le signal de synchronisation financière.

**Correction recommandée :** séparer brouillon et version validée, ou invalider l’attestation lorsqu’une réponse validée change ; recontrôler les réponses lors de l’inscription. Cette correction ne doit ajouter aucune obligation de paiement.

Source : [enregistrerEntretien / inscrireDepuisDossier](../src/inscriptions/dossiers.service.ts).

### A03 — Haute — Une annulation laisse l’enfant actif dans sa classe — reproduit

Le passage INSCRIT → ANNULE est autorisé en l’absence de paiement ou justificatif bloquant. `changerStatut` ne désactive pas l’élève et ne traite pas son affectation.

**Reproduction :** inscrire sans paiement, puis annuler. Le dossier devient ANNULE ; l’élève garde `actif: true` et son `sectionId`.

**Conséquence :** les effectifs et places disponibles contredisent la décision administrative.

**Correction recommandée :** définir une opération cohérente de retrait d’admission, qui vérifie que l’affectation courante est bien celle du dossier annulé avant de la retirer. Ne pas supprimer l’historique ni les autres inscriptions de l’enfant. Prévoir séparément les remboursements si nécessaire.

Source : [changerStatut](../src/inscriptions/dossiers.service.ts).

### A04 — Haute — Deux admissions peuvent dépasser la capacité de classe — reproduit

Le parcours dossier effectue un comptage puis une écriture séparée. Deux admissions peuvent lire simultanément une place libre et toutes deux activer leur élève dans cette classe.

Un scénario MongoDB impose cet ordonnancement par une barrière après les deux lectures : classe de capacité 1, deux dossiers acceptés, puis deux inscriptions simultanées. Il vérifie l’issue effective, pas uniquement les appels à des mocks.

Le helper [assignStudentToSection](../src/inscriptions/assign-student-to-section.ts) protège déjà le parcours manuel avec transaction et écriture sur la section ; le parcours dossier ne l’utilise pas.

**Correction recommandée :** placer le contrôle et l’affectation dans une transaction qui force un conflit entre admissions visant la même classe ; intégrer le dossier à cette opération. Une inscription déjà présente dans la classe doit être exclue du comptage de sa propre place lors d’une reprise.

Source : [resoudreSection / assertPlaceDisponible / inscrireDepuisDossier](../src/inscriptions/dossiers.service.ts).

### A05 — Haute — Une erreur peut laisser un enfant en classe avec un dossier encore accepté — analyse du code

Le service active et affecte l’élève avant le provisionnement des parents, le registre des consentements et le passage final à INSCRIT. Ces écritures ne partagent pas de transaction. Une erreur intermédiaire laisse les étapes précédentes enregistrées.

Inversement, le rattachement des pièces et le rafraîchissement de complétude ont lieu après INSCRIT, sans la protection utilisée pour la notification finale : une erreur peut être renvoyée alors que l’admission est déjà faite.

La réservation atomique d’`eleveId` ne protège que le cas sans identifiant. Après l’acceptation, l’élève provisoire existe généralement déjà : deux appels peuvent donc effectuer en parallèle les effets d’une inscription sur le même dossier.

**Correction recommandée :** transaction pour les données d’admission et mécanisme de reprise idempotent pour les traitements annexes ; contrôle conditionnel de l’état à l’écriture finale. Tester une panne après affectation, une reprise en classe pleine et un double appel sur dossier ayant déjà un élève provisoire.

Source : [inscrireDepuisDossier](../src/inscriptions/dossiers.service.ts).

### A06 — Haute — Un versement saisi après inscription ne rejoint pas les frais — reproduit

`enregistrerVersement` refuse seulement les dossiers REFUSE/ANNULE et ceux ayant déjà un premier versement. INSCRIT reste accepté. La méthode écrit le dossier et l’historique, sans appeler l’imputation comptable.

**Reproduction :** inscrire sans paiement → saisir 10 000 FCFA sur le dossier. Le dossier porte 10 000 FCFA, mais le total payé de ses frais reste à zéro dans le scénario de test.

**Correction recommandée :** après admission, diriger la saisie vers la comptabilité ou imputer le versement via le service financier avec une référence unique. Protéger également l’enregistrement du premier versement par une condition atomique : deux appels simultanés peuvent actuellement franchir le même contrôle d’absence et s’écraser.

Sources : [enregistrerVersement / appliquerPremierVersementSurEngagement](../src/inscriptions/dossiers.service.ts).

### A07 — Moyenne — Les pièces de réinscription ne sont pas reportées au dépôt — analyse du code

Le nouveau dossier garde volontairement `eleveId: null` et place l’enfant existant dans `eleveReinscriptionId`. La génération des pièces reçoit uniquement `created.eleveId`. Or `chercherReport` renonce dès que cet identifiant est absent.

**Conséquence :** les documents déjà validés et reportables peuvent être redemandés aux parents, malgré le lien connu à l’enfant. L’acceptation d’une réinscription ne recopie pas ce lien dans `eleveId` et ne relance pas le report.

**Correction recommandée :** transmettre à la recherche de report `eleveReinscriptionId` comme référence documentaire, tout en conservant la distinction entre dossier déposé et admission acquise.

Sources : [deposer / génération des pièces](../src/inscriptions/dossiers.service.ts), [genererPourDossier / chercherReport](../src/inscriptions/pieces.service.ts).

### A08 — Moyenne — Une correction de niveau à l’inscription ne réaligne pas la catégorie — analyse du code

`mettreAJourFiche` recalcule catégorie et pièces lorsqu’un niveau change. `inscrireDepuisDossier`, avec `niveauCorrige`, modifie seulement le niveau final ; la complétude est contrôlée avant cette correction et le référentiel n’est pas réaligné.

**Exemple :** un dossier de GS corrigé en CP peut être inscrit dans une classe de CP tout en restant catégorisé MATERNELLE avec les pièces de son ancienne catégorie.

**Correction recommandée :** recalculer la catégorie et réévaluer les pièces du niveau retenu avant admission, puis conserver niveau demandé initial et niveau décidé séparément pour l’historique.

Source : [mettreAJourFiche / inscrireDepuisDossier](../src/inscriptions/dossiers.service.ts).

### A09 — Haute — La validation de transition n’est pas protégée lors de l’écriture — analyse du code

`changerStatut` lit et valide l’état, puis écrit avec un filtre contenant seulement dossier et école. Une deuxième décision peut arriver entre ces deux opérations. La dernière écriture peut remplacer l’autre et l’historique conserve un état de départ périmé. L’acceptation peut également créer deux élèves provisoires si deux appels franchissent ensemble la lecture initiale.

**Correction recommandée :** inclure l’état attendu ou une version dans le filtre, vérifier le résultat de l’écriture et rendre la création provisoire idempotente. Coordonner cette protection avec l’inscription et les décisions automatiques liées aux pièces.

Source : [changerStatut / ouvrirFraisAAcceptation](../src/inscriptions/dossiers.service.ts).

### A10 — Moyenne — Un référentiel de pièces absent peut être jugé complet — analyse du code

La génération des pièces journalise les échecs individuels sans annuler le dépôt. La complétude examine seulement les pièces effectivement créées : une liste vide donne `complet: true`.

**Conséquence :** après un incident de génération, aucune pièce manquante n’est détectée ; le contrôle d’inscription peut laisser passer un dossier sans référentiel complet.

**Correction recommandée :** vérifier l’existence et l’intégrité du référentiel attendu, ou porter un état explicite « génération documentaire à reprendre » distinct d’un dossier complet.

Source : [genererPourDossier / completude / evaluer](../src/inscriptions/pieces.service.ts).

## 3. Données redondantes et sources de vérité

Une copie n’est pas forcément un défaut : conserver le dossier signé et une fiche élève vivante est pertinent. Le problème est de laisser plusieurs copies décider du même état sans règle de synchronisation.

| Données / logique | Diagnostic | Règle recommandée |
|---|---|---|
| Identité, parents et contacts dans dossier et fiche élève | Archivage administratif et données opérationnelles légitimes | Projection à l’admission, dossier figé selon décision, fiche vivante ensuite |
| `eleveId`, `eleveReinscriptionId`, `statut` | Sens actuellement ambigu : `eleveId` vaut aussi pour un provisoire | Nommer et contrôler séparément référence élève et admission effective |
| `sectionAffecteeId` du dossier et `sectionId` de l’élève | Copie historique légitime si l’élève change de classe ensuite | Ne pas exiger une égalité permanente après transfert ; historiser les affectations |
| `niveauDemande` et `categorie` | Catégorie dérivable, désynchronisable lors d’une correction | Calcul centralisé ; conserver demande initiale et décision séparées |
| Autorisations dossier, fiche et registre des consentements | Trois représentations utiles, mais l’attestation peut devenir périmée | Versionner les réponses validées et tracer leur projection |
| Premier versement dossier, frais et paiements | Copies financières qui peuvent diverger | Paiement confirmé comme référence comptable, imputation idempotente |
| Barème campagne et grille tarifaire | `DossiersService.montantAttendu` privilégie la grille ; les relances lisent uniquement la campagne | Résolveur tarifaire commun et montant de référence daté |
| Ancien modèle `Reinscription` et nouveau `DossierScolarite` | Deux parcours encore exécutables | Migrer les dossiers historiques puis fermer les commandes obsolètes |
| Tables de transitions backend et frontend | Miroir actuellement globalement cohérent, mais dupliqué | Contrat partagé ou test de concordance |

L’ancien dépôt anonyme renvoie bien HTTP 410, mais les endpoints de validation des anciennes réinscriptions restent actifs. Leur service affecte directement l’élève sans passer par les contrôles d’entretien/pièces du nouveau dossier. Le parcours manuel `POST /inscriptions` affecte également un élève sans consulter le dossier. **L’application n’impose donc pas globalement que toute affectation provienne d’un dossier validé.** Cela peut être un droit de dérogation utile, mais il doit être explicite, audité et réservé au bon usage.

Sources : [ancien contrôleur](../src/inscriptions/inscriptions.controller.ts), [ancien service](../src/inscriptions/inscriptions.service.ts), [relances](../src/inscriptions/relances-inscription.service.ts), [tarifs du dossier](../src/inscriptions/dossiers.service.ts).

Autre point à cadrer : une réinscription pour une rentrée future remplace immédiatement le `sectionId` courant de l’élève. Si l’école instruit la prochaine rentrée avant de terminer l’année présente, une affectation datée par année est nécessaire pour conserver la classe actuelle. Le besoin dépend du calendrier d’exploitation ; il n’a pas été vérifié sur des données réelles.

## 4. Identité de l’école dans les mails — correction effectuée

Exigence confirmée : les communications de dossier doivent présenter **le nom et le logo de l’école**, sans marque Doniso visible comme identité de l’expéditeur.

Avant correction : les invitations parent et campagne ne transmettaient aucun logo au gabarit ; celui-ci utilisait le logo Doniso par défaut. L’invitation parent affichait aussi « DONISO » dans son titre, son texte et son objet. Même avec un logo d’école, le nom de celle-ci n’était pas systématiquement présenté dans l’en-tête.

Changements réalisés :

- Transmission du logo configuré de l’école aux invitations individuelles et aux campagnes, pour comptes existants et nouveaux comptes.
- Nom d’école dans l’en-tête de tous les mails du parcours dossier, avec échappement HTML.
- Suppression du logo Doniso de secours pour ces mails : si aucun logo n’est configuré, le nom d’école reste affiché seul.
- Invitation parent sans marque Doniso dans le titre, le corps et l’objet.
- Nom affiché de l’expéditeur = école ; adresse d’envoi SMTP conservée pour utiliser l’adresse autorisée par le serveur.

La présence effective d’un logo suppose que l’école en ait configuré un et que son URL signée soit accessible au client mail. Les URL techniques de connexion et le domaine de l’adresse SMTP peuvent conserver le domaine de la plateforme. Aucun envoi réel n’a été effectué. Les méthodes examinées envoient des liens et notifications HTML ; elles ne joignent pas un dossier PDF.

Fichiers : [MailService](../src/mail/mail.service.ts), [InvitationsService](../src/invitations/invitations.service.ts), [module Invitations](../src/invitations/invitations.module.ts).

## 5. Ordre de correction recommandé

1. Sécuriser capacité, transitions et admission contre les appels simultanés et les écritures partielles : A04, A05, A09.
2. Corriger le verrou de la fiche provisoire et la validité de l’entretien : A01, A02.
3. Rendre annulation et paiement postérieur à l’inscription cohérents avec classe et comptabilité : A03, A06.
4. Fiabiliser réinscription, correction de niveau et génération documentaire : A07, A08, A10.
5. Réduire les doubles parcours historiques et centraliser les règles tarifaires.

Conserver explicitement les règles suivantes : inscription possible sans paiement ; contrôle des classes par école, année et niveau ; dérogation documentaire tracée ; entretien requis ; droits d’accès famille vérifiés à chaque lecture/écriture.

## 6. Vérification et limites

Les tests ajoutés au groupe « Audit du parcours » sont des **tests de caractérisation des anomalies actuelles** : ils passent en reproduisant les incohérences. Lors des corrections métier, il faudra inverser leurs attentes pour vérifier le comportement souhaité. Ils ne constituent pas une validation des défauts comme règles du produit.

Les tests de mails vérifient l’identité de l’école, le logo transmis, l’échappement HTML, l’expéditeur et l’absence de marque Doniso dans les invitations. Les tests de services existants couvrent notamment les transitions, le cloisonnement et le parcours nominal.

Les tests d’intégration utilisent MongoDB réel temporaire ; stockage de fichiers, envoi SMTP et certaines opérations financières y sont simulés. Ils ne prouvent pas le rendu dans Gmail/Outlook, la délivrabilité SMTP ni le rapprochement complet avec un prestataire de paiement. La concurrence de capacité est rendue déterministe en synchronisant les deux lectures, sans simuler les écritures MongoDB.

Résultats finaux : **7 suites, 294 tests réussis**, dont 5 scénarios de caractérisation ajoutés ; `npx tsc --noEmit` réussi ; `git diff --check` réussi ; `node --experimental-strip-types ../scripts/docs/check-docs-coherence.ts` réussi (311 documents contrôlés, sans contrôle de drift faute de `--since`). Un lancement intermédiaire a été bloqué par l’interdiction d’ouvrir un port local ; la relance autorisée avec MongoDB temporaire a réussi. Aucun correctif du cycle métier n’a été appliqué dans cet audit ; seule l’identité des mails a été corrigée suivant la demande complémentaire.
