---
id: US-INS-09
titre: Pièces justificatives — référentiel, dépôt, complétude, relances
epic: EPIC-INS
priorité: Critique
points: 13
statut: Fait partiel
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-16
---

# [US-INS-09] Pièces justificatives — référentiel, dépôt, complétude, relances

## 📝 Story

**En tant que** directrice
**Je veux** voir d'un coup d'œil quels dossiers sont complets et quelles pièces manquent
**Afin de** relancer les familles au bon moment plutôt que de recompter des chemises en carton

## 🎯 Contexte & valeur

C'est le **besoin opérationnel n°1** exprimé par les documents : chaque dossier commence par un bloc « Documents à fournir ». Rien dans le système ne permet de déclarer une pièce attendue, de la déposer, de la valider ou de relancer.

La liste varie selon le type d'entrée : la première inscription exige extrait d'acte de naissance, **4** photos d'identité, copie du dossier scolaire et du certificat de scolarité ; la réinscription se limite à **2** photos. Le règlement impose en outre une copie de pièce d'identité **par personne habilitée à récupérer l'enfant** — le schéma prévoit bien un `photoMinioPath` sur `PersonneAutoriseeRetrait`, mais aucun code ne l'alimente.

Certaines pièces sont pérennes : l'extrait d'acte de naissance ne se redemande pas chaque année.

## ✅ Critères d'acceptation

### Scénario 1 : Référentiel appliqué selon le type d'entrée

```gherkin
Given une campagne ouverte
When un dossier de type INSCRIPTION est créé pour la maternelle
Then les pièces attendues incluent l'extrait d'acte de naissance, 4 photos, le dossier scolaire et le certificat de scolarité
And un dossier de type REINSCRIPTION n'attend que 2 photos et le carnet de santé
```

### Scénario 2 : Une pièce par personne habilitée

```gherkin
Given un dossier déclarant trois personnes autorisées à récupérer l'enfant
When les pièces attendues sont générées
Then trois pièces d'identité distinctes sont attendues, chacune rattachée à une personne nommée
```

### Scénario 3 : Dépôt et validation

```gherkin
Given une pièce attendue
When le parent dépose un fichier
Then la pièce passe en DEPOSEE
And la directrice peut la valider ou la refuser avec un motif
And un refus repasse la pièce en ATTENDUE avec le motif visible du parent
```

### Scénario 4 : Complétude du dossier

```gherkin
Given un dossier dont toutes les pièces obligatoires sont VALIDEE
When la complétude est évaluée
Then le dossier est déclaré complet
And tant qu'une pièce obligatoire manque, il reste en PIECES_MANQUANTES
```

### Scénario 5 : Report des pièces pérennes

```gherkin
Given un élève dont l'extrait d'acte de naissance a été validé l'an dernier
When son dossier de réinscription est créé pour la nouvelle année
Then cette pièce est marquée REPORTEE et n'est pas redemandée
```

### Scénario 6 : Liste de relance

```gherkin
Given plusieurs dossiers incomplets
When la directrice ouvre l'écran de complétude
Then elle voit, par enfant, les pièces manquantes et l'ancienneté de la demande
And elle peut déclencher une relance groupée
```

### Scénario 7 : Cloisonnement des fichiers

```gherkin
Given une pièce déposée par une famille de l'école A
When un utilisateur de l'école B tente d'y accéder
Then l'accès est refusé
And aucune URL signée n'est délivrée
```

## 🔗 Dépendances

- [x] US-INS-05 (dossier), US-INS-08 (référentiel porté par la campagne)
- [x] Module `upload` (MinIO, URL signées à la volée)

## 🛠️ Notes techniques

- Nouvelle collection `pieces_justificatives` : `dossierId`, `ecoleId`, `eleveId`, `code`, `obligatoire`, `quantiteAttendue`, `rattacheA {type, id}`, `statut`, `minioPath`, `deposeeLe`, `valideePar`, `motifRefus`, `reportableAnneeSuivante`.
- Codes : `EXTRAIT_NAISSANCE`, `PHOTO_IDENTITE`, `CARNET_SANTE`, `CARNET_VACCINATION`, `PIECE_ID_PARENT`, `PIECE_ID_PERSONNE_HABILITEE`, `CERTIFICAT_SCOLARITE`, `DOSSIER_SCOLAIRE`, `ATTESTATION_ASSURANCE`.
- Stockage MinIO : chemin objet en base, URL signée générée à la volée — jamais stockée (pattern `photoMinioPath` existant).
- Alimente enfin `PersonneAutoriseeRetrait.photoMinioPath`.
- Le référentiel vient de `campagne.piecesRequises[typeDemande][categorie]`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | URL signées à durée limitée ; cloisonnement `ecoleId` sur chaque accès fichier |
| Conformité | Durée de conservation des pièces d'identité à statuer avec le DPO |
| Mobile | Dépôt de pièce depuis un téléphone, photo comprise |
| Performance | Écran de complétude p95 < 700 ms sur 500 dossiers |

## 🧪 Plan de tests

- [x] Tests unitaires : génération du référentiel par type d'entrée et catégorie, report des pièces pérennes (`pieces-referentiel.spec.ts`, 19 tests ; `pieces.service.spec.ts`, 42 tests)
- [x] Tests d'intégration : dépôt, validation, refus, relance (`dossiers.service.int.spec.ts`, 11 tests ajoutés contre une vraie base)
- [x] Cloisonnement éprouvé en intégration : une école ne touche ni les pièces ni les URL signées d'une autre
- [ ] Recette mobile : dépôt d'une photo depuis un téléphone (à faire sur appareil réel)

## 📌 Notes

Story à plus forte valeur opérationnelle immédiate pour la directrice.

### Livré le 2026-08-16

- **Collection `pieces_justificatives`** : une ligne = une EXIGENCE, pas un fichier. « 4 photos » est une seule pièce de quantité 4 — l'inverse aurait produit quatre lignes indiscernables dans l'écran de complétude, sans moyen de dire laquelle manque.
- **Référentiel en fonctions pures** (`pieces-referentiel.ts`) : la génération ne dépend ni de Mongo ni de MinIO, donc elle se teste exhaustivement. Défaut en code, remplaçable intégralement par `campagne.piecesRequises` ; la forme courte (`['PHOTO_IDENTITE']`) reste acceptée. Un code inconnu est ignoré plutôt que de faire échouer le dépôt : une coquille de configuration ne doit pas fermer le portail aux familles.
- **Démultiplication nominative** : une pièce d'identité par responsable et par personne habilitée, chacune portant le nom de la personne. Aucune personne déclarée ⇒ aucune pièce réclamée, sinon le dossier resterait définitivement incomplet.
- **Report des pièces pérennes** : seul l'extrait d'acte de naissance l'est — c'est un fait d'état civil. Les pièces d'identité en sont exclues (elles expirent), celles des personnes habilitées aussi (elles changent d'une année sur l'autre).
- **Refus = demande de correction**, pas un état terminal : il n'existe volontairement pas de statut `REFUSEE`. La pièce revient à `ATTENDUE` avec un motif obligatoire, lu par la famille. « Photo trop sombre » se corrige, « pièce refusée » ne se corrige pas.
- **Complétude bidirectionnelle** : une pièce obligatoire refusée fait basculer le dossier en `PIECES_MANQUANTES`, la dernière validation l'en fait ressortir. Ces transitions automatiques passent par la MÊME table que les décisions humaines — un dossier refusé ou inscrit ne bouge donc pas.
- **Dépôt famille sans compte** : même couple d'autorisation que le suivi (numéro + date de naissance), ET la pièce doit appartenir à ce dossier. HEIC/HEIF accepté — c'est le format par défaut des iPhone, le refuser fermerait la porte à une partie des familles sans qu'elles comprennent pourquoi.
- **Stockage** : seul le chemin d'objet est persisté, l'URL signée est régénérée à chaque consultation (5 min) et jamais stockée. Chemin préfixé par l'école.
- **Route de régénération** (`POST /pieces/dossier/:id/generer`) : sans elle, les dossiers repris par la migration et ceux dont la génération avait échoué resteraient sans référentiel pour toujours.

### Arbitrages pris, à confirmer par la directrice

- **Certificat de scolarité et dossier scolaire en maternelle** : rendus NON obligatoires. Le document papier les liste, mais un enfant qui entre en Petite Section n'a jamais été scolarisé — les exiger rendrait la complétude inatteignable. Ils restent proposés (des familles arrivent d'une autre école) et la campagne peut les rendre obligatoires.
- **Crèche** : aucune pièce scolaire réclamée, même raison.
- **Taille maximale d'un fichier** : 8 Mo. À valider au regard des débits réels des familles.

### Correction d'une erreur de cette story

La section « Contexte & valeur » affirmait qu'« aucun code n'alimente `PersonneAutoriseeRetrait.photoMinioPath` ». **C'est faux** : `eleves.service.ts` le renseigne via `POST /eleves/:id/personnes-autorisees/:personneId/photo`, et `gestion-sorties` l'affiche au portail.

Les deux ne doivent surtout PAS être reliés : `photoMinioPath` est un PORTRAIT servant à reconnaître la personne au portail, tandis que `PIECE_ID_PERSONNE_HABILITEE` est le SCAN d'une pièce d'identité. Recopier le second dans le premier afficherait une carte d'identité sur un écran consulté à la grille de l'école — une régression de confidentialité, pas une fonctionnalité.

### Reste ouvert

- **Envoi effectif des relances** (scénario 6) : la liste, le tri par ancienneté et le marquage groupé sont livrés ; l'envoi SMS / e-mail dépend du module `notifications`, même dépendance que la notification de décision d'US-INS-08.
- **Durée de conservation des pièces d'identité** : à statuer avec le DPO (déjà noté en NFR). Rien n'est purgé aujourd'hui.
- **Recette mobile** sur appareil réel, notamment le dépôt HEIC depuis un iPhone.
