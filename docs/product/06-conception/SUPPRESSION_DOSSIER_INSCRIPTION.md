# Suppression définitive d'un dossier d'inscription

## Règle

La suppression définitive est réservée à `ADMIN` et `DIRECTEUR`.

Elle est refusée si :

- le dossier est `ACCEPTE_SOUS_RESERVE_PAIEMENT` ou `INSCRIT` ;
- un `eleveId` est déjà rattaché ;
- un premier versement existe ;
- un justificatif de paiement existe.

## Stockage

Avant tout effacement réel, DONISÔ vérifie `s3:DeleteObject` sur une clé
MinIO inexistante. Une erreur `Unauthorized` bloque l'opération avant de
toucher aux documents du dossier.

Les fichiers réutilisés par une pièce reportée d'une autre année sont
conservés. Les fichiers exclusifs sont supprimés, puis les pièces MongoDB,
puis le dossier.

Route : `DELETE /api/v1/dossiers/:id`.
