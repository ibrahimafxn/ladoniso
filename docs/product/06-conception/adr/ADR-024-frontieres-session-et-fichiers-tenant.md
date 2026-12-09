---
id: ADR-024
titre: Frontières de session, fichiers et cache par établissement
statut: Accepted
date: 2026-12-09
---

# Frontières de session et de fichiers par établissement

## Contexte

Le contrôle de l'école dans les routes ne suffit pas lorsqu'un client fournit
un chemin de stockage, lorsqu'une session attend sa validation MFA, ou quand
une connexion temps réel survit à la révocation de son jeton.

## Décision

- `JwtAuthGuard` refuse les sessions dont la MFA ou le changement de mot de
  passe reste à terminer. Les exceptions sont déclarées sur les seuls handlers
  nécessaires au parcours d'authentification. Un compte attendant sa MFA ne
  peut pas réenrôler un second facteur déjà configuré.
- Les connexions WebSocket appliquent la même validation de jeton, d'école et
  de session que HTTP. Chaque émission revalide chaque destinataire ; une
  révocation, une suspension ou une panne des contrôles empêche l'émission et
  déconnecte le client. Un minuteur ferme aussi la connexion à expiration.
- Les images de marque et couvertures d'agenda sont limitées aux chemins de
  leur école et de leur usage. Cette règle s'applique avant écriture et avant
  signature, y compris aux associations historiques. Les chemins étrangers
  déjà enregistrés ne sont plus signés ; aucune donnée métier n'est supprimée.
- Le cache des lectures IndexedDB utilise une liste explicite limitée à la
  liste des classes. Il exige une session école complète et non expirée. Sa
  clé distingue auteur, école, rôles et incarnation. Une réponse arrivée après
  changement de session n'est pas conservée ni rendue depuis un ancien cache.
- La migration IndexedDB v5 purge les anciennes lectures générales. La
  déconnexion et les changements d'incarnation purgent aussi les lectures.
  Les saisies à synchroniser restent conservées avec leur portée existante.

## Conséquences et validation

La revalidation temps réel implique des consultations supplémentaires de
MongoDB et du magasin de révocation. Elle doit être conservée si un adaptateur
Socket.IO distribué est ajouté : aucun broadcast distant ne doit contourner
le contrôle effectué par l'instance qui possède la connexion.

Les fiches élèves, données de santé, familles, messages et liens de pièces ne
sont plus des lectures persistantes disponibles hors ligne. Les écritures
hors ligne autorisées conservent leur mécanisme de synchronisation.

Les tests couvrent les chemins inter-écoles, les anciennes associations,
l'authentification incomplète sur les routes métier, le refus de réenrôlement,
la révocation avant émission, l'expiration et les changements de session
pendant une lecture. La matrice E2E utilise deux écoles et MongoDB éphémère.

Les URL de fichiers déjà signées restent des liens porteurs jusqu'à leur
expiration ou au retrait de l'objet ; ce correctif empêche leur réémission
par une association non autorisée.
