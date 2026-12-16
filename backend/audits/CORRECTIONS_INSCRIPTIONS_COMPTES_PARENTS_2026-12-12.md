# Corrections des inscriptions et des comptes parents

> Relecture complémentaire : certaines garanties décrites dans ce bilan se sont révélées incomplètes. Consulter la [relecture contradictoire](RELECTURE_CORRECTIONS_INSCRIPTIONS_2026-12-12.md) et ses reproductions avant de considérer ces corrections comme validées.

Date : 12 décembre 2026. Suite à l’[audit initial](AUDIT_DOSSIERS_INSCRIPTION_2026-12-12.md). Modifications du code local, sans intervention sur les données de production.

## Résultat métier

L’inscription effective reste une action de la direction, distincte de l’entretien et de l’acceptation. Elle affecte automatiquement l’enfant à une classe active de son établissement, de l’année et du niveau retenus. **Aucun paiement préalable n’est exigé.** Les pièces peuvent faire l’objet d’une dérogation explicite et tracée ; un entretien incomplet reste bloquant.

L’affectation en classe et l’état INSCRIT sont désormais enregistrés dans une même transaction MongoDB. Les comptes parents, les finances, les consentements, les pièces, la complétude et les notifications sont finalisés par étapes rejouables. Un problème sur ces étapes ne présente plus une admission déjà enregistrée comme ayant échoué.

## Corrections des dix anomalies du parcours principal

| Constat initial | Correction |
|---|---|
| A01 — Corrections bloquées dès l’acceptation | Le verrou de la fiche repose sur l’état INSCRIT ; un identifiant d’élève provisoire ne suffit plus. Le portail famille ne présente plus ce provisoire comme un enfant inscrit. |
| A02 — Entretien validé devenu incomplet | Un brouillon ou une modification des déclarations famille invalide l’attestation. Les réponses sont recontrôlées au moment d’inscrire. Le bloc financier conserve les informations de synchronisation. |
| A03 — Annulation sans retrait de classe | Annulation du dossier et désactivation de l’affectation correspondante dans la même transaction. Une affectation ultérieure à une autre classe n’est pas retirée par erreur. |
| A04 — Dépassement de capacité sous concurrence | Écriture sur la classe, comptage des places et admission dans une transaction. Une seule inscription réussit pour la dernière place. L’élève lui-même est exclu du comptage lors d’une reprise. |
| A05 — Écritures partielles et rejouées | Admission atomique, étapes de finalisation persistées et verrou temporaire contre les reprises simultanées. Bouton « Reprendre la finalisation » dans l’écran de direction pour les éléments en attente. |
| A06 — Versement saisi après inscription absent des frais | Le dossier refuse cette saisie et renvoie vers l’échéancier. Le premier versement avant inscription est protégé par une condition atomique, empêchant deux saisies de s’écraser. |
| A07 — Pièces pérennes redemandées à la réinscription | La génération reçoit la référence de l’enfant réinscrit dès le dépôt. Le report cherche une année antérieure et un rattachement documentaire correspondant. |
| A08 — Niveau corrigé sans catégorie à jour | Catégorie et exigences documentaires recalculées avant admission au niveau retenu, puis catégorie enregistrée avec l’affectation. |
| A09 — Décisions concurrentes qui s’écrasent | Écriture conditionnée à l’état et à la version temporelle lus. La création de l’élève provisoire fait partie de la transaction d’acceptation. Les transitions automatiques liées aux pièces sont conditionnelles. |
| A10 — Référentiel absent considéré complet | Régénération idempotente et synchronisation des pièces avant admission. Une panne de génération empêche l’admission ; une pièce recréée est attendue et doit être validée ou couverte par une dérogation. |

Le calcul du tarif attendu est également partagé avec les relances, pour éviter de lire uniquement le barème de campagne lorsque le dossier utilise une grille publiée.

## Analyse et correction de la liaison parent–enfant

### Deux liens qui avaient divergé

L’accès à l’enfant repose sur `Eleve.parentIds`. L’écran famille et le retrait d’un responsable utilisent également `Eleve.responsablesLegaux[].userId`. Le provisionnement automatique ne remplissait pas systématiquement ce second lien : le parent pouvait accéder à l’enfant sans être identifié sur le responsable correspondant.

Le provisionnement renseigne désormais les deux références ensemble, dans une écriture ciblant l’élève du bon établissement et le responsable correspondant. Il refuse de remplacer un lien vers un autre compte déjà établi. Une adresse familiale partagée ne crée qu’un compte et n’attribue pas artificiellement deux identités de responsable à ce même compte.

### Compte déclarant et adresse de contact

Le dossier conserve le compte identifié par le dépôt connecté sur le responsable déclarant. Cette référence est déterminée par le serveur ; elle ne provient pas d’un identifiant libre fourni par le parent.

Lors de l’inscription, ce compte est prioritaire pour ce responsable, même si l’adresse de contact déclarée diffère de son adresse de connexion. Cela évite de créer un second compte à partir d’une ancienne adresse de contact. L’adresse réelle du compte est utilisée pour le compte rendu d’accès.

Pour les autres responsables, la recherche utilise l’adresse normalisée et l’établissement. Un compte existant garde son mot de passe, son identité et ses autres rôles. Un enseignant parent conserve ainsi son rôle enseignant et reçoit le rôle parent. Les nouveaux comptes conservent le changement obligatoire du mot de passe temporaire.

L’unicité actuelle est bien celle du couple **adresse e-mail + établissement**, conformément au schéma User existant. Une adresse utilisée dans deux écoles ne doit pas fusionner leurs comptes ni leurs accès.

### Rattachement manuel d’un dossier

Le numéro de dossier et la date de naissance ne suffisent plus, seuls, à obtenir l’accès familial. Le service vérifie également le compte de l’établissement et sa qualité de responsable reconnu, ou son lien existant avec l’enfant.

Pour un dossier d’un enfant déjà inscrit ou réinscrit, un ancien snapshot administratif ne peut pas rétablir un accès révoqué : le lien courant à l’enfant est vérifié. Le rejeu d’une soumission ne doit pas non plus rattacher un autre compte à partir d’une simple clé d’idempotence. Deux parents déjà liés au même enfant peuvent toujours soumettre simultanément sa réinscription sans créer deux dossiers.

Les comptes suivant le dossier sont revérifiés avant d’être liés à l’enfant : compte existant, même établissement, rôle parent. Une référence invalide ou appartenant à une autre école est signalée à la direction et ne reçoit aucun accès.

Une invitation individuelle est désormais réservée à l’adresse de son destinataire. Le code collectif conserve son fonctionnement collectif.

### Retrait des accès et suppression de compte

La suppression d’un responsable, le remplacement de son compte et l’action « Délier le parent » retirent également l’accès aux dossiers associés à cet enfant. Ces écritures partagent une transaction avec la modification de la famille. Les accès éventuels aux autres enfants ne sont pas supprimés.

La suppression d’un compte nettoie ses références dans les enfants et les dossiers, puis révoque ses sessions. L’ajout et le retrait d’un lien ne doivent pas supprimer un autre compte de la famille.

Les informations de profil sont conservées dès la création du dossier, y compris le tuteur, l’adresse et la situation familiale. La seconde écriture qui remplaçait ensuite le snapshot des responsables a été retirée. La situation familiale est rechiffrée pour la fiche élève, conformément au format attendu par le service famille.

### Reprise sans modification d’un consentement retiré

Une finalisation rejouée ne réimporte pas les consentements déjà enregistrés depuis le même dossier. Un retrait du droit à l’image intervenu après inscription n’est donc pas annulé par une reprise administrative. Les étapes déjà finalisées ne sont pas répétées.

## Vérification

Tests couvrant notamment :

- dernière place et acceptations simultanées ;
- annulation, absence de paiement et premier versement concurrent ;
- panne d’écriture élève avec rollback de l’admission ;
- reprise après panne de complétude sans duplication de l’élève ni des consentements ;
- compte déclarant avec adresse de contact différente ;
- adresse partagée, fratrie et réinscriptions ;
- compte d’une autre école et rattachement sans lien familial ;
- suppression d’un responsable et tentative de récupération de son accès ;
- conservation des rôles et mots de passe existants ;
- chiffrement des informations familiales ;
- affichage de la reprise côté direction sans nouvelle affectation.

Résultats : **384 tests backend** sur les 10 suites ciblées (383 sur l’exécution groupée, puis 191 tests sur les deux suites dossiers après le dernier ajout, soit un total de 384 tests distincts) ; **85 tests frontend** sur les deux suites dossiers ; `npx tsc --noEmit`, compilation Angular de développement, `git diff --check` et contrôle documentaire réussis. Les tests MongoDB utilisent une base temporaire ; SMTP, stockage de fichiers et certaines opérations du service financier sont simulés. Le frontend a également été compilé.

## Limites et compatibilité

L’ancien endpoint de validation des réinscriptions et l’affectation manuelle restent actifs. La fermeture de l’ancien endpoint a été rejetée par le contrôle automatique, car elle pouvait casser un parcours existant ; aucune fermeture n’a été appliquée. Les garanties décrites ici portent sur le parcours principal `DossierScolarite`. Une migration des dossiers historiques et un traitement explicite du parcours ancien restent nécessaires pour obtenir un chemin unique.

La modélisation d’affectations indépendantes pour plusieurs années scolaires n’a pas été introduite : elle nécessite de préciser la gestion des inscriptions anticipées pendant qu’une année est encore en cours. Les documents financiers ne sont pas supprimés automatiquement lors d’une annulation : les éventuelles régularisations restent comptables.

Ces modifications ne constituent pas une réparation automatique des liens historiques déjà incohérents en production. Une régularisation des données réelles doit partir d’un état des lieux par établissement, en vérifiant les responsables actuels, sans accorder d’accès à partir d’un ancien dossier seul.
