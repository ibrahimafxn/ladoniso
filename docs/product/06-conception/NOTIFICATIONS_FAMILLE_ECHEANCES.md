# Notifications famille et échéances de scolarité

## Matrice des courriels

| Événement | Communication |
|---|---|
| RECU | Dossier reçu, numéro et suivi |
| EN_INSTRUCTION | Dossier en cours d'étude |
| PIECES_MANQUANTES | Pièces/action requises |
| LISTE_ATTENTE | Dossier actif en attente de place |
| ACCEPTE | Admission favorable sous réserve de paiement |
| REFUSE | Décision et motif |
| ANNULE | Annulation |
| INSCRIT | Inscription confirmée et classe |
| J-7 | Premier rappel d'échéance |
| J-3 | Rappel rapproché |
| J0 | Échéance du jour et dernier jour du tarif préférentiel |
| BASCULE_MENSUEL | Recalcul au mensuel et crédit repris |

## Date limite

Pour une échéance au 5 octobre :

- jusqu'au 5 octobre 23:59:59, le tarif préférentiel reste valable ;
- à partir du 6 octobre, une échéance non soldée entraîne la bascule.

Le traitement automatique s'exécute à `00:05 Africa/Abidjan`.

## Recalcul

La bascule réutilise `grilleTarifaireId` et `grilleVersion` de l'engagement.
Une nouvelle grille publiée après signature n'est donc jamais appliquée
rétroactivement.

La formule scolaire et les options restent inchangées. À partir de la première
période en défaut, les lignes trimestrielles/annuelles restantes sont
remplacées par les lignes mensuelles correspondantes.

Les reçus déjà émis ne sont jamais déplacés ni supprimés. Leur montant est
repris en `CREDIT_REPRISE` sur les nouvelles lignes afin d'éviter un double
encaissement.

## Concurrence

Un `verrouPaiementId` signifie qu'un checkout en ligne est déjà engagé. La
bascule ne modifie jamais ces lignes jusqu'à l'issue de la transaction.

À l'inverse, un nouveau paiement démarré après expiration du délai est refusé
avec `PLAN_PAIEMENT_A_RECALCULER` tant que l'échéancier n'a pas été mis à jour.

## Idempotence

Les mails planifiés portent un `eventId` sans information personnelle. Le
destinataire est distingué par un hash de son adresse. Un succès déjà tracé
n'est pas renvoyé ; un échec reste rejouable.
