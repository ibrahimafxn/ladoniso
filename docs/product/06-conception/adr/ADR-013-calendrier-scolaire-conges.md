---
id: ADR-013
titre: Calendrier scolaire (congés/vacances) — collection dédiée projetée vers l'agenda
date: 2026-07-26
statut: Accepted
décideurs: [Ibrahima Coulibaly (CdP)]
consultés: [Lead Dev]
informés: [Équipe]
---

# ADR-013 — Calendrier scolaire : collection dédiée `calendrier_scolaire`

## Contexte

La directrice doit pouvoir saisir sur l'agenda les périodes de congés/vacances de son école. Ces données alimentent plusieurs modules consommateurs (météo de l'école, calcul des taux de présence, futures alertes) qui ont besoin d'une réponse fermée et performante à la question « la date X est-elle un jour d'école ? ».

Deux briques existantes se recoupent partiellement avec ce besoin :
- `Evenement` (module `agenda`) possède déjà un `TypeEvenement.CONGE`, mais ce schéma est taillé pour l'affichage/notification ponctuelle (cover image, `visibleParents`, `destinataires`), pas pour du requêtage métier structuré.
- `AnneeScolaireConfig.periodes` (sur `School`) découpe l'année en périodes pédagogiques (trimestres/semestres) mais n'est pas le complément des congés : un jour férié isolé peut tomber à l'intérieur d'un trimestre.

## Options envisagées

### Option 1 : Étendre `Evenement` avec des champs structurés (sous-type, `excluPresences`, `recurrenceAnnuelle`)
- ✅ Réutilise l'infra existante (RBAC agenda, notifications parents, contrôles de périmètre déjà audités).
- ❌ Mélange la logique de requêtage métier (dashboard/présences/météo) avec la logique d'affichage/notification de l'agenda.
- ❌ Toute évolution future (import calendrier officiel national) pollue le modèle d'affichage agenda.

### Option 2 : Dériver les congés du complément des `AnneeScolaireConfig.periodes`
- ✅ Aucune nouvelle collection.
- ❌ Faux dans les faits : un jour férié isolé (ex. fête nationale) tombe *à l'intérieur* d'une période pédagogique, pas dans un « trou » entre périodes. Le complément ne capture pas ce cas.

### Option 3 : Nouvelle collection `calendrier_scolaire` (source de vérité), projetée automatiquement vers `Evenement` pour l'affichage agenda
- ✅ Question métier fermée et rapide pour les modules consommateurs (`estJourFerme(ecoleId, date)`), indexée `{ecoleId, dateDebut, dateFin}`.
- ✅ Sépare la source de vérité (saisie directrice) de la projection (affichage/notification agenda) sans dupliquer la logique de saisie.
- ✅ Prépare sans réécriture un futur import du calendrier officiel malien (`origine: CALENDRIER_NATIONAL`, `recurrenceAnnuelle`) sans polluer les événements saisis par le personnel.
- ❌ Une collection de plus à maintenir et à sécuriser (RBAC, TenantGuard) — surface d'attaque supplémentaire à couvrir dès la conception (cf. [[tenantguard-angle-mort-id]]).

## Décision

> **Option 3 retenue** : nouvelle collection `calendrier_scolaire` (`PeriodeFermeture`) comme source de vérité, avec projection automatique en `Evenement(type=CONGE)` à la création/mise à jour pour conserver l'affichage agenda et les notifications parents existantes.

## Justification

- Le besoin fonctionnel dépasse l'agenda : présences, météo de l'école et futures alertes doivent interroger un calendrier explicite plutôt que déduire un jour férié de l'absence de saisie (heuristique fragile déjà en place côté frontend météo).
- Garder l'agenda comme simple projecteur évite de dupliquer la logique de saisie/permissions à deux endroits.
- L'écriture reste réservée à `DIRECTEUR`/`ADMIN`, cohérent avec le contrôle déjà appliqué à `TypeEvenement.CONGE` dans `AgendaController`.

## Conséquences

### Positives
- Un point d'entrée unique et testable pour « ce jour est-il un jour d'école ? ».
- Bascule vers un calendrier officiel national possible plus tard sans migration du modèle existant.

### Négatives / Trade-offs acceptés
- Une collection multi-tenant de plus à couvrir par le `TenantGuard` et la matrice cross-tenant dès son introduction.
- Cohérence à maintenir entre `PeriodeFermeture` et sa projection `Evenement` (mise à jour/suppression synchronisées).

### Neutres
- N'impacte pas `AnneeScolaireConfig.periodes`, qui reste dédié aux périodes pédagogiques (trimestres/semestres).

## Plan de mitigation des conséquences négatives

- Route dédiée au module calendrier soumise au `TenantGuard` + tests cross-tenant dès la première PR d'implémentation.
- Suppression/mise à jour d'une `PeriodeFermeture` propage systématiquement à l'`Evenement` projeté (pas de désynchronisation silencieuse).

## Métriques de succès

- `PresencesService` et `MeteoEcoleComponent` consomment `estJourFerme()` plutôt qu'une heuristique locale.
- 0 incident cross-tenant sur la nouvelle collection.

## Liens

- Document(s) lié(s) : [MODELE_DONNEES §3.15](../MODELE_DONNEES.md), [EPIC-CAL](../../04-backlog/epics/EPIC-CAL-calendrier-scolaire.md), [US-CAL-01](../../04-backlog/user-stories/US-CAL-01-configuration-conges-vacances.md)
- ADR(s) liées : [ADR-001](ADR-001-mongodb-multitenant.md) (conventions multi-tenant appliquées à la nouvelle collection)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-07-26 | Création | Ibrahima Coulibaly |
