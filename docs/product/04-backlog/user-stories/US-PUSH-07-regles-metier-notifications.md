---
id: US-PUSH-07
titre: Règles métier et périmètres de notification
epic: EPIC-PUSH
priorité: Haute
points: 8
statut: En cours
persona: PERSONA-01
---

# US-PUSH-07 — Règles métier et périmètres de notification

## User Story

En tant que responsable produit Donisô,
je veux que chaque notification soit déclenchée par une règle métier explicite,
afin d'informer le bon profil au bon moment sans bruit inutile.

## Périmètre

La story couvre la couche d'orchestration `NotificationRulesService` au-dessus du
module notifications existant. Cette couche transforme un événement métier
normalisé en notifications destinées aux parents, enseignants, surveillants,
directions, admins plateforme ou profils institutionnels.

## Règles métier

| Cible | Déclencheurs autorisés |
|-------|------------------------|
| Parent | absence, retard, sortie, justification, message, bulletin, paiement, devoir, journal de vie validé, incident concernant son enfant |
| Enseignant / ATSEM | appel manquant, correction présence, message parent/direction, événement classe, publication refusée/validée, alerte décrochage classe |
| Surveillant | pointage attendu, sortie sensible, incident QR, vérification demandée, consigne direction entrée/sortie |
| Direction / Admin école | validation requise, import terminé/échoué, absence anormale, compte à valider, consentement critique, export disponible, accès sensible |
| Admin plateforme | incident technique, file notifications bloquée, synchronisation SIGE échouée, impersonation, export sensible, violation potentielle |
| Institutionnel | agrégat absentéisme, école silencieuse, qualité donnée SIGE, rapport territorial/national, violation confirmée |

## Critères d'acceptation

```gherkin
Scenario: Déclenchement parent utile
  Given une absence est enregistrée pour un élève
  And l'élève possède des parents rattachés
  When l'événement métier est traité
  Then chaque parent reçoit une notification urgente dédupliquée
  And le texte système ne contient pas de donnée sensible excessive

Scenario: Pas de micro-événement institutionnel
  Given une absence individuelle est enregistrée
  When l'événement métier est traité
  Then aucun profil ministère ou DREN ne reçoit de notification individuelle

Scenario: Périmètre surveillant
  Given un incident QR survient au poste d'entrée
  When l'événement métier est traité
  Then les surveillants concernés et la direction peuvent être notifiés
  And aucun module pédagogique n'est déclenché

Scenario: Déduplication
  Given le même événement métier est traité deux fois
  When la règle génère une clé de déduplication identique
  Then une seule notification active est créée par destinataire
```

## Hors périmètre

- Fallback SMS complet et facturation opérateur.
- Interface d'administration des règles.
- Moteur de segmentation avancé par campagne marketing.

## Notes techniques

- Les nouveaux types de notification doivent rester compatibles avec le centre
  de notifications existant.
- Les préférences utilisateur doivent être respectées quand un type est lié à
  une catégorie configurable.
- Les notifications critiques peuvent ignorer les heures calmes mais pas les
  règles de minimisation des données.
