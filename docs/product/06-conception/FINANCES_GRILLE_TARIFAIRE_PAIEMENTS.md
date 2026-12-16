---
id: FINANCES_GRILLE_TARIFAIRE_PAIEMENTS
titre: Strategie grille tarifaire, engagements financiers et paiements
version: 0.1
date: 2026-08-20
owner: Lead Dev
statut: REVIEW
sources: [US-INS-11, US-INS-12, ADR-018, Grille Ladoniso MAJ juin 2026]
---

# Strategie grille tarifaire, engagements financiers et paiements

## 1. Objectif

Mettre en place une chaine financiere ou une inscription produit automatiquement
les montants dus, le suivi du reste a payer et l'information des parents.

La cible n'est pas de remplacer le module `frais` existant. Sa mecanique
d'encaissement est deja correcte : paiement transactionnel, recu numerote par
ecole, verrou anti-double-paiement et controle d'integrite. La cible est
d'ajouter la couche qui manque en amont :

1. une grille tarifaire versionnee par ecole ;
2. un foyer pour calculer les remises fratrie ;
3. un engagement financier signe par dossier ;
4. un echeancier fige genere vers `frais` ;
5. une notification parent a chaque paiement ou relance.

References produit : [US-INS-11](../04-backlog/user-stories/US-INS-11-grille-tarifaire-foyers.md),
[US-INS-12](../04-backlog/user-stories/US-INS-12-engagement-financier-echeancier.md),
[EPIC-INS](../04-backlog/epics/EPIC-INS-inscription-reinscription.md) et
[ADR-018](adr/ADR-018-dossier-scolarite.md).

### Configuration par la direction

L’éditeur est accessible dans **Finances → Grilles tarifaires**. Le [guide d’initialisation](../../Guide_Initialisation_Ecole.md) décrit le parcours de publication et le retour au dossier.

| Méthode et route | Utilisation par les rôles DIRECTEUR et ADMIN |
|---|---|
| `GET /api/v1/sections/preparation` | Retourne l’année active, les cycles autorisés et les droits publiés par niveau pour l’école connectée. |
| `GET /api/v1/frais/grilles/edition?anneeScol=2027-2028` | Charge le modèle, la dernière configuration et l’historique de l’école connectée. Le paramètre facultatif `version` ouvre une version précise. |
| `POST /api/v1/frais/grilles` | Enregistre une nouvelle version. Les champs `publier` et `versionBase` sont obligatoires. La base vaut zéro à la création puis correspond à la dernière version connue, y compris les brouillons. |

Le serveur dérive les catégories et les périodes du calendrier. Il valide les niveaux, les formules, les montants entiers et les échéances. Une publication concurrente périmée renvoie HTTP 409. Les anciennes grilles par cycle restent lisibles. Un dossier avec engagement financier sans droit publié pour son niveau est bloqué avant admission avec le code `GRILLE_TARIFAIRE_MANQUANTE`.

La classe et la grille sont associées par établissement, année scolaire et niveau. Le nom de la classe est libre. Le niveau de classe `NIDO+` correspond au code tarifaire `NIDO_PLUS`. Les inscriptions et la création de classes sont limitées à l’année active. La campagne et la publication tarifaire peuvent être préparées à l’avance. Le code `ANNEE_SCOLAIRE_INACTIVE` signale une tentative d’inscription pour une autre année.

Un premier versement positif confirmé par la direction autorise une admission, même si les droits ne sont réglés qu’en partie. Le solde est reporté sur l’échéancier. Seuls des droits explicitement gratuits dispensent de ce contrôle. Un dossier sans paiement confirmé renvoie `PREMIER_VERSEMENT_REQUIS`, y compris si la direction déroge aux pièces obligatoires.

La famille connectée peut joindre un justificatif à chaque dossier lors du dépôt. La direction ouvre la pièce et vérifie le paiement. Elle associe l’index du justificatif au versement confirmé ou communique un motif de refus. Une preuve en attente suspend les relances et la saisie manuelle au guichet. La décision et l’encaissement sont protégés contre les validations simultanées.

Les numéros de reçu sont uniques par école. Lors de la mise à niveau d’une base ancienne, vérifier l’absence de l’index unique global `numeroRecu_1` et la présence de l’index unique composé sur `ecoleId` et `numeroRecu`. Le script `backend/scripts/migrate-numerorecu-index.ts` permet le contrôle en mode `--dry-run` hors production.

## 2. Principes de conception

### 2.1 Multi-tenant strict

Toutes les collections financieres portent `ecoleId`, indexe et obligatoire.
Aucun identifiant recu du client ne suffit a retrouver un document : toute
lecture/ecriture filtre a minima par `{ _id, ecoleId }`.

Les index d'unicite sont toujours scopes par ecole :

- recu : `{ ecoleId, numeroRecu }` ;
- grille publiee : `{ ecoleId, anneeScol, statut: PUBLIEE }` en index partiel ;
- engagement : `{ ecoleId, dossierId, anneeScol }` ;
- echeance generee : `{ ecoleId, engagementId, echeanceCode }`.

### 2.2 Montants poses, jamais derives

La grille Ladoniso ne permet pas de calculer les trimestres ou l'annuel depuis
le mensuel. Les remises trimestrielles et annuelles varient selon la formule.
Le modele stocke donc des echeances explicites :

```ts
echeances: [{ code, libelle, montant, dateLimite }]
```

Le moteur ne fait que selectionner la bonne ligne de grille, appliquer les
regles transverses explicites comme la remise fratrie, puis figer le resultat
dans l'engagement.

### 2.3 Separation des deux notions de paiement

Le vocabulaire doit eviter l'ambiguite :

| Notion | Champ cible | Valeurs | Role |
| --- | --- | --- | --- |
| Cadence de facturation | `planPaiement` | `MENSUEL`, `TRIMESTRIEL`, `ANNUEL` | Choisit l'echeancier |
| Moyen d'encaissement | `moyenPaiementPrefere` / `modePaiement` | `ESPECES`, `ORANGE_MONEY`, `MTN_MONEY`, `WAVE`, `VIREMENT`, `CHEQUE`, `CINETPAY` | Decrit comment le parent paie |

Migration progressive : `dossiers_scolarite.financier.modePaiement` existant
doit etre interprete comme un `planPaiement`. `paiements.modePaiement` existant
reste le moyen d'encaissement.

### 2.4 Engagement fige

Une grille publiee en cours d'annee ne modifie jamais les engagements deja
signes. L'engagement copie :

- l'identite de la grille (`grilleTarifaireId`, `version`) ;
- le niveau, la categorie et la formule retenus ;
- le plan de paiement ;
- les montants bruts, remises, montants nets et dates limites.

### 2.5 Paiement atomique, notification asynchrone

Un paiement ne modifie jamais le reste du a la main. Le flux est :

1. creation du `Paiement` ;
2. increment atomique de `Frais.montantPaye` ;
3. recalcul atomique de `Frais.statut` ;
4. emission d'un evenement post-commit ;
5. notification in-app/push/SMS du parent.

La notification ne doit pas etre appelee dans la transaction Mongo : un echec
SMS ne doit jamais annuler un encaissement. Utiliser un outbox ou un job queue
avec `dedupeKey = paiement:<paiementId>`.

## 3. Modele de donnees cible

### 3.1 `grilles_tarifaires`

Referentiel versionne de la politique tarifaire d'une ecole pour une annee.

| Champ | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId |  |
| `ecoleId` | ObjectId | isolation tenant |
| `anneeScol` | string | ex. `2026-2027` |
| `version` | number | incrementee a chaque publication |
| `statut` | enum | `BROUILLON`, `PUBLIEE`, `ARCHIVEE` |
| `devise` | string | `XOF` |
| `datePublication` | Date | null tant que brouillon |
| `publieePar` | ObjectId | user direction |
| `droitsEntree[]` | subdocs | frais d'inscription/reinscription |
| `scolarites[]` | subdocs | frais par categorie/formule |
| `regles` | object | remise fratrie, penalite, non-remboursable |
| `sourceDocument` | object | nom/version du document papier source |

`droitsEntree[]` :

| Champ | Type | Exemple |
| --- | --- | --- |
| `categorie` | enum | `CRECHE`, `MATERNELLE`, `ELEMENTAIRE` |
| `niveauCode` | string/null | `NIDO`, `TPS`, null pour PS-MS-GS |
| `typeDemande` | enum | `INSCRIPTION`, `REINSCRIPTION` |
| `montant` | number | 120000 |
| `libelle` | string | `1ere inscription TPS` |

`scolarites[]` :

| Champ | Type | Exemple |
| --- | --- | --- |
| `categorie` | enum | `ELEMENTAIRE` |
| `formule` | enum | `JOURNEE_COMPLETE_CANTINE` |
| `calendrier` | enum | `SEPTEMBRE_JUIN`, `OCTOBRE_JUIN` |
| `modes` | object | `MENSUEL`, `TRIMESTRIEL`, `ANNUEL` |

Chaque `modes.<plan>.echeances[]` contient :

| Champ | Type | Exemple |
| --- | --- | --- |
| `code` | string | `DROITS_ENTREE`, `MOIS_JUIN`, `M10`, `T1`, `ANNUEL` |
| `libelle` | string | `Trimestre 2` |
| `montant` | number | 345000 |
| `dateLimite` | string | `2026-12-05` |
| `periodeDebut` | string/null | `2026-12-01` |
| `periodeFin` | string/null | `2027-02-28` |

Index :

```ts
{ ecoleId: 1, anneeScol: 1, version: 1 } unique
{ ecoleId: 1, anneeScol: 1, statut: 1 }
{ ecoleId: 1, anneeScol: 1, statut: 1 } unique partialFilterExpression: { statut: 'PUBLIEE' }
```

### 3.2 `foyers`

Groupe financier et familial servant aux remises fratrie et a la vue parent.
Le rattachement par telephone est une suggestion a valider par la direction,
jamais une fusion automatique.

| Champ | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId |  |
| `ecoleId` | ObjectId | isolation tenant |
| `nomAffichage` | string | ex. `Famille Coulibaly` |
| `responsableIds[]` | ObjectId[] | comptes parents/responsables |
| `eleveIds[]` | ObjectId[] | enfants rattaches |
| `statut` | enum | `ACTIF`, `A_VERIFIER`, `ARCHIVE` |
| `creeDepuisDossierId` | ObjectId/null | tracabilite |
| `historiqueRattachements[]` | subdocs | qui a rattache/detache, quand, motif |

Index :

```ts
{ ecoleId: 1, responsableIds: 1 }
{ ecoleId: 1, eleveIds: 1 }
```

### 3.3 `engagements_financiers`

Acte signe lors de l'entretien ou de l'acceptation sous reserve de paiement.
C'est le contrat financier de l'inscription.

| Champ | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId |  |
| `ecoleId` | ObjectId | isolation tenant |
| `anneeScol` | string |  |
| `dossierId` | ObjectId | dossier source |
| `eleveId` | ObjectId/null | null avant creation de l'eleve |
| `foyerId` | ObjectId/null | pour remise fratrie |
| `grilleTarifaireId` | ObjectId | version utilisee |
| `grilleVersion` | number | copie lisible |
| `typeDemande` | enum | `INSCRIPTION`, `REINSCRIPTION` |
| `niveauCode` | string | `PS`, `CM2`, `TPS` |
| `categorie` | enum | `CRECHE`, `MATERNELLE`, `ELEMENTAIRE` |
| `formule` | enum | formule horaire/cantine |
| `planPaiement` | enum | `MENSUEL`, `TRIMESTRIEL`, `ANNUEL` |
| `moyenPaiementPrefere` | enum | espece, mobile money, virement, etc. |
| `payeurPrincipalId` | ObjectId/null | parent responsable du paiement |
| `echeancier[]` | subdocs | copie figee des lignes dues |
| `totalBrut` | number | avant remises |
| `totalRemises` | number | total remises |
| `totalNet` | number | somme due |
| `signature` | object | signataire, date, ip/userAgent si portail |
| `statut` | enum | `BROUILLON`, `SIGNE`, `GENERE`, `ANNULE` |

`echeancier[]` :

| Champ | Type | Notes |
| --- | --- | --- |
| `code` | string | stable et unique dans l'engagement |
| `typeFrais` | enum | `INSCRIPTION`, `MENSUALITE`, `PENALITE`, etc. |
| `libelle` | string | affiche au parent |
| `montantBrut` | number | montant grille |
| `remises[]` | subdocs | type, montant, justification |
| `montantNet` | number | montant effectivement du |
| `dateEcheance` | Date |  |
| `genererFrais` | boolean | false pour lignes informatives |
| `fraisId` | ObjectId/null | renseigne apres generation |

Index :

```ts
{ ecoleId: 1, dossierId: 1, anneeScol: 1 } unique
{ ecoleId: 1, foyerId: 1, anneeScol: 1 }
{ ecoleId: 1, eleveId: 1, anneeScol: 1 }
```

### 3.4 Extension de `frais`

`frais` reste la source de verite operationnelle du recouvrement.

Champs a ajouter :

| Champ | Type | Notes |
| --- | --- | --- |
| `engagementId` | ObjectId/null | origine de l'echeance |
| `dossierId` | ObjectId/null | traçabilite inscription |
| `foyerId` | ObjectId/null | aggregation famille |
| `grilleTarifaireId` | ObjectId/null | version de grille |
| `echeanceCode` | string/null | `DROITS_ENTREE`, `MOIS_JUIN`, `M10`, `T1`, etc. |
| `planPaiement` | enum/null | cadence qui a produit la ligne |
| `remisesAppliquees[]` | subdocs | type, montant, justification |
| `source` | enum | `MANUEL`, `ENGAGEMENT_FINANCIER`, `PENALITE_POINTAGE`, `IMPORT` |
| `periodeDebut` | Date/null | utile pour reporting |
| `periodeFin` | Date/null | utile pour reporting |

Types a ajouter : `PENALITE`, puis eventuellement `FOURNITURES`, `TENUE`,
`FETE`, si l'ecole veut separer les droits d'entree en sous-lignes.

Index :

```ts
{ ecoleId: 1, engagementId: 1, echeanceCode: 1 } unique sparse
{ ecoleId: 1, foyerId: 1, anneeScol: 1, statut: 1 }
{ ecoleId: 1, dateEcheance: 1, statut: 1 }
```

### 3.5 Extension de `paiements`

`paiements` garde l'historique immuable des encaissements.

Champs a ajouter :

| Champ | Type | Notes |
| --- | --- | --- |
| `foyerId` | ObjectId/null | copie pour aggregation famille |
| `engagementId` | ObjectId/null | copie pour audit |
| `canal` | enum | `GUICHET`, `PORTAIL_PARENT`, `IMPORT`, `WEBHOOK_PROVIDER` |
| `provider` | enum/null | `ORANGE_MONEY`, `CINETPAY`, `PAYDUNYA`, etc. |
| `providerTransactionId` | string/null | id externe |
| `preuveObjet` | object/null | justificatif MinIO |
| `statut` | enum | `CONFIRME`, `EN_ATTENTE_VALIDATION`, `ANNULE` |
| `annulation` | object/null | motif, par, date |

Le modele actuel met `createdAt` dans `date`. Cela peut rester, mais un champ
`dateValeur` est utile pour les virements saisis apres coup.

### 3.6 `situations_financieres` (projection optionnelle)

Projection de lecture pour tableaux de bord. Elle accelere l'affichage, mais
ne devient jamais la source de verite.

| Champ | Type | Notes |
| --- | --- | --- |
| `ecoleId` | ObjectId | isolation tenant |
| `anneeScol` | string |  |
| `eleveId` | ObjectId |  |
| `foyerId` | ObjectId/null |  |
| `totalDu` | number | somme des `frais.montantDu` |
| `totalPaye` | number | somme des `frais.montantPaye` ou paiements confirmes |
| `resteDu` | number | `max(0, totalDu - totalPaye)` |
| `statut` | enum | `A_JOUR`, `PARTIEL`, `EN_RETARD`, `SOLDE` |
| `prochaineEcheance` | object/null | code, date, montant restant |
| `updatedAt` | Date |  |

Elle est reconstruisible depuis `frais` et `paiements`, donc toute divergence
est corrigee par un job de reconciliation.

### 3.7 `finance_outbox`

Evenements post-transaction pour notifications, exports et integrations.

| Champ | Type | Notes |
| --- | --- | --- |
| `ecoleId` | ObjectId | isolation tenant |
| `type` | enum | `PAIEMENT_CONFIRME`, `ECHEANCE_GENEREE`, `ECHEANCE_EN_RETARD` |
| `ressourceId` | ObjectId | paiement/frais/engagement |
| `payload` | object | snapshot minimal |
| `dedupeKey` | string | unique par evenement metier |
| `statut` | enum | `A_TRAITER`, `TRAITE`, `ECHEC` |
| `tentatives` | number | retries |
| `dernierErreur` | string/null |  |

## 4. Grille Ladoniso a encoder

Source : `docs/Bintou/GRILLE TARRIFAIRE CRECHE-MATERNELLE-ELEMENTAIRE LADONISO.docx (3).pdf`,
MAJ juin 2026. La grille doit etre publiee comme version propre a l'ecole
Ladoniso, probablement pour `2026-2027` a confirmer par la direction.

### 4.1 Droits d'entree

| Categorie | Niveau | Reinscription | Premiere inscription |
| --- | --- | ---: | ---: |
| Creche | NIDO | 80 000 | 100 000 |
| Creche | TPS | 100 000 | 120 000 |
| Maternelle | PS-MS-GS | 100 000 | 120 000 |
| Elementaire | CP-CM2 | 180 000 | 200 000 |

Note : le document papier indique CP au CM1 ; l'arbitrage produit retient CP au
CM2 au meme tarif elementaire.

### 4.2 Scolarite

| Categorie / formule | Mensuel | Juin a l'inscription (plan mensuel) | T1 | T2 | T3 | Annuel | Calendrier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Creche bebe -12 mois sans cantine | 70 000 | 70 000 | 275 000 | 205 000 | 205 000 | 670 000 | sept. a juin |
| Creche bebe avec cantine | 85 000 | 85 000 | 335 000 | 250 000 | 250 000 | 820 000 | sept. a juin |
| Maternelle demi-journee sans cantine | 78 000 | 76 000 | 230 000 | 230 000 | 225 000 | 670 000 | oct. a juin |
| Maternelle journee complete avec cantine | 95 000 | 90 000 | 280 000 | 280 000 | 275 000 | 820 000 | oct. a juin |
| Elementaire demi-journee sans cantine | 89 000 | 88 000 | 265 000 | 265 000 | 260 000 | 770 000 | oct. a juin |
| Elementaire journee complete avec cantine | 117 000 | 112 000 | 345 000 | 345 000 | 345 000 | 1 020 000 | oct. a juin |

Note : le document papier indique `bebe +6 mois avec cantine`. L'arbitrage
produit retient la cantine a partir de 12 mois pour eviter le chevauchement
avec la formule `-12 mois sans cantine`.

### 4.3 Regles annexes

| Regle | Implementation |
| --- | --- |
| Remise fratrie a partir de 2 enfants inscrits | Par enfant et sur chaque echeance : -5 000 mensuel, -10 000 trimestriel, -20 000 annuel |
| Mensuel | Mois de juin paye a l'inscription ; cotisation du mois courant avant le 05 ; ne pas refacturer juin en fin d'annee |
| Trimestriel | Dates arbitrées : 5 septembre, 5 decembre, 5 mars |
| Annuel | Au plus tard le 5 du mois de rentree |
| Frais d'inscription | Non remboursables |
| Scolarite | Entierement due meme en cas d'absence |
| Retard recuperation enfant | 5 000 FCFA au-dela de 17h30 + 20 min non signalees, apres confirmation direction |
| Reinscription | Annee en cours entierement soldee, sauf derogation tracee |

## 5. Algorithme de generation d'echeancier

Entree :

```ts
{
  ecoleId,
  dossierId,
  anneeScol,
  typeDemande,
  niveauCode,
  categorie,
  formule,
  planPaiement,
  moyenPaiementPrefere,
  foyerId,
  payeurPrincipalId
}
```

Etapes :

1. charger la grille `PUBLIEE` de `{ ecoleId, anneeScol }` ;
2. verifier que le niveau/formule existe dans cette grille ;
3. verifier le solde de l'annee precedente en cas de reinscription ;
4. charger le foyer et compter les enfants inscrits sur la meme annee ;
5. construire les lignes :
   - droits d'entree selon `typeDemande` ;
   - si `planPaiement = MENSUEL` : mois de juin a l'inscription, puis
     mensualites courantes hors juin ;
   - si `planPaiement = TRIMESTRIEL` ou `ANNUEL` : echeances du plan sans
     ligne juin separee, car juin est deja inclus dans T3 ou dans l'annuel ;
6. appliquer la remise fratrie ligne par ligne si eligible ;
7. creer l'`engagement_financier` avec snapshot complet ;
8. creer les lignes `frais` correspondantes dans la meme transaction ;
9. rattacher `fraisId` aux lignes de l'engagement ;
10. emettre `ECHEANCE_GENEREE` dans l'outbox.

Invariant : si une etape echoue, aucun `frais` orphelin ne reste en base.

## 6. Calcul du reste du

Source de verite par echeance :

```ts
resteFrais = max(0, frais.montantDu - frais.montantPaye)
```

Source de verite par eleve :

```ts
resteEleve = sum(frais.montantDu - frais.montantPaye)
where frais.ecoleId = ecoleId
  and frais.eleveId = eleveId
  and frais.anneeScol = anneeScol
  and frais.statut in ['IMPAYE', 'PARTIEL']
```

Source de verite par foyer :

```ts
resteFoyer = sum(resteEleve des eleves rattaches au foyer)
```

La mise a jour automatique existe par construction : `enregistrerPaiement()`
met a jour `montantPaye` et `statut`, puis les listes et tableaux de bord
relisent ou reconstruisent `resteDu`.

## 7. Notification parent apres paiement

Evenement `PAIEMENT_CONFIRME` :

```ts
{
  ecoleId,
  paiementId,
  fraisId,
  eleveId,
  foyerId,
  parentIds,
  montantPaye,
  numeroRecu,
  libelleFrais,
  resteEleve,
  prochaineEcheance
}
```

Canaux :

1. notification in-app/push via `NotificationsService` avec type `paiement` ;
2. SMS si active et parent opt-in ;
3. WhatsApp plus tard via le meme outbox.

Message parent type :

> Paiement recu pour {prenomEleve}: {montantPaye} FCFA. Recu {numeroRecu}.
> Reste a payer: {resteEleve} FCFA. Prochaine echeance: {date} ({montant} FCFA).

Regles :

- dedoublonner par `paiement:<paiementId>` ;
- notifier apres commit uniquement ;
- ne jamais bloquer l'encaissement si un canal echoue ;
- stocker la tentative dans les logs de notification/SMS avec TTL conforme.

## 8. Parcours cible

### Direction

1. configure la grille annuelle en brouillon ;
2. publie la grille ;
3. instruit un dossier ;
4. rattache ou cree le foyer ;
5. choisit `planPaiement` et `moyenPaiementPrefere` pendant l'entretien ;
6. fait signer l'engagement ;
7. genere automatiquement l'echeancier ;
8. encaisse les paiements ou valide les preuves parent ;
9. suit le recouvrement par eleve, foyer, classe et ecole.

### Parent

1. voit le montant total, les echeances et le moyen choisi ;
2. transmet une preuve si paiement mobile/virement hors ligne ;
3. recoit un recu et le reste a payer apres chaque paiement ;
4. recoit des rappels avant/apres echeance selon ses preferences.

### Tableau de bord finances

Indicateurs minimaux :

- total attendu sur l'annee ;
- total encaisse ;
- reste a recouvrer ;
- taux de recouvrement ;
- impayes echus ;
- prochaines echeances J-7 ;
- ventilation par niveau, formule, plan de paiement et moyen d'encaissement.

## 9. Sequence d'implementation recommandee

1. Ajouter les schemas `grilles_tarifaires`, `foyers`, `engagements_financiers`
   et les extensions `frais`/`paiements`.
2. Seeder la grille Ladoniso MAJ juin 2026 en `BROUILLON`, puis publication
   par action direction.
3. Creer `TarificationService` avec generation pure d'echeancier testable.
4. Brancher `DossiersService` : accepter un dossier sous reserve de paiement
   cree l'engagement et les frais.
5. Brancher `FraisService.enregistrerPaiement()` sur l'outbox
   `PAIEMENT_CONFIRME`.
6. Ajouter les notifications parent paiement recu / reste du / prochaine
   echeance.
7. Ajouter la vue mobile first parent `Mes paiements` et la vue direction
   `Recouvrement`.
8. Ajouter les tests : six couples categorie-formule, trois plans de paiement,
   remise fratrie, multi-tenant, paiement concurrent, notification dedoublonnee.

## 10. Points de vigilance

- Ne pas exposer une grille d'une autre ecole par partage d'identifiant.
- Ne pas recalculer un engagement signe apres publication d'une nouvelle
  grille.
- Ne pas confondre `planPaiement` et moyen d'encaissement.
- Ne pas envoyer la notification avant validation transactionnelle du paiement.
- Ne pas rendre `situations_financieres` canonique : c'est une projection.
- Ne pas automatiser le rattachement au foyer par telephone ; validation
  humaine obligatoire.
