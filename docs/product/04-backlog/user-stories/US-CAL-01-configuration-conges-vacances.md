---
id: US-CAL-01
titre: Configuration des congés/vacances scolaires
epic: EPIC-CAL
priorité: Moyenne
points: 8
statut: En cours
sprint: —
persona: PERSONA-03
created: 2026-07-26
updated: 2026-07-26
---

# [US-CAL-01] Configuration des congés/vacances scolaires

## 📝 Story

**En tant que** directrice
**Je veux** saisir sur l'agenda les périodes de congés, vacances et fermetures exceptionnelles de mon école
**Afin de** disposer d'un calendrier fiable qui alimente automatiquement la météo de l'école, les taux de présence et l'affichage agenda, sans ressaisie ni heuristique fragile

## 🎯 Contexte & valeur

Aujourd'hui, un jour sans aucune activité (week-end, jour férié) est traité côté frontend par une heuristique locale (`total > 0`) dans le calcul de tendance de la météo de l'école — fragile et non exploité par les autres modules (présences, alertes). La directrice n'a pas de moyen structuré de déclarer à l'avance les vacances de son établissement. Cf. [ADR-013](../../06-conception/adr/ADR-013-calendrier-scolaire-conges.md) pour le choix d'architecture (collection dédiée `calendrier_scolaire`, projetée vers l'agenda).

## ✅ Critères d'acceptation

### Scénario 1 : Saisie d'une période de vacances

```gherkin
Given je suis connectée en tant que DIRECTEUR
When je crée une période "Vacances de Pâques" du 2026-04-06 au 2026-04-20 de type VACANCES
Then la période apparaît dans le calendrier scolaire de mon école pour l'année scolaire active
And un événement de type CONGE est automatiquement créé dans l'agenda, visible des parents
```

### Scénario 2 : Exclusion des présences sur une période fermée

```gherkin
Given une période de congé "Fête de l'Indépendance" du 2026-09-22 au 2026-09-22 avec excluPresences=true
When le calcul du taux de présence ou de la tendance 7 jours est exécuté pour cette date
Then le 2026-09-22 est exclu du calcul, sans fausser le score à la baisse
```

### Scénario 3 : Modification/suppression propagée à l'agenda

```gherkin
Given une période de congé existante projetée en événement agenda
When je modifie ses dates ou je la supprime
Then l'événement agenda associé est mis à jour ou supprimé en cohérence, sans doublon ni orphelin
```

### Scénario 4 : Cloisonnement multi-tenant

```gherkin
Given deux écoles A et B
When la directrice de l'école A liste ou modifie le calendrier scolaire
Then elle ne peut ni voir ni modifier les périodes de l'école B (TenantGuard + test cross-tenant)
```

### Scénario 5 : Reconduction d'une fête fixe

```gherkin
Given une période "Fête du Travail" marquée recurrenceAnnuelle=true sur l'année scolaire 2026-2027
When la directrice initialise le calendrier de l'année scolaire 2027-2028
Then la période est proposée en pré-remplissage, dates à ajuster
```

## 🖼️ Maquettes / Wireframes

- [ ] Écran "Calendrier scolaire" accessible depuis l'agenda, filtré par année scolaire active.
- [ ] Formulaire création : libellé, type, dateDebut, dateFin, recurrenceAnnuelle.

## 🔗 Dépendances

- [ ] [ADR-013](../../06-conception/adr/ADR-013-calendrier-scolaire-conges.md) validé.
- [ ] Module `agenda` (projection `Evenement type=CONGE`).
- [ ] Module `presences` (exclusion des jours fermés du calcul de taux/alertes).
- [ ] `MeteoEcoleComponent` (remplacement de l'heuristique `total > 0` par une requête calendrier réelle).

## 🛠️ Notes techniques

- Endpoints concernés : `GET/POST/PUT/DELETE /api/v1/calendrier-scolaire`
- Schémas Mongoose : nouvelle collection `calendrier_scolaire` (`PeriodeFermeture`), voir [MODELE_DONNEES §3.15](../../06-conception/MODELE_DONNEES.md#315-calendrier_scolaire)
- Composants Angular : nouvel écran directeur dans le module agenda ; `MeteoEcoleComponent` et `DashboardService` à adapter pour consommer `estJourFerme(ecoleId, date)`
- Migration : aucune donnée existante à migrer (nouvelle collection)

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 100 ms sur `estJourFerme()` (indexé `{ecoleId, dateDebut, dateFin}`) |
| Sécurité | Écriture réservée DIRECTEUR/ADMIN, `TenantGuard` sur toutes les routes, test cross-tenant obligatoire |
| Accessibilité | WCAG 2.2 AA |
| Mobile | Responsive ≥ 360px (mobile-first, cf. [[mobile-first-modules-utilisateurs]]) |

## 🧪 Plan de tests

- [ ] Tests unitaires : service `CalendrierScolaireService` (CRUD, projection agenda, `estJourFerme`)
- [ ] Tests d'intégration : `PresencesService` exclut correctement les jours fermés
- [ ] Tests E2E : matrice cross-tenant sur le nouveau module
- [ ] Recette manuelle (UAT) : saisie d'une période par une directrice, vérification agenda + météo école

## 📌 Notes

Ne fait pas partie de la stratégie d'attaque V2 en cours (RBAC puis V2-22 Carnet numérique) — à planifier après ces jalons, cf. note épic.

**Avancement 2026-07-26** : backend livré (scénarios 1 à 4 couverts) :
- `PeriodeFermeture` (`calendrier_scolaire`) + CRUD `CalendrierScolaireController`/`Service`, écriture réservée DIRECTEUR/ADMIN.
- Projection automatique vers `Evenement(type=CONGE)` à la création/modification/suppression (scénario 3).
- `estJourFerme()` exposé et branché dans `DashboardService.getPresencesJour` (champ `jourFerme`) ; `MeteoEcoleComponent` filtre désormais sur ce flag plutôt que sur l'heuristique `total > 0` (scénario 2).
- Tests unitaires backend (`calendrier-scolaire.service.spec.ts`, 8/8) + entrée dédiée dans la matrice cross-tenant e2e (`cross-tenant-matrix.e2e-spec.ts`, 5/5, scénario 4) : GET/PUT/DELETE cloisonnés, POST refusé hors DIRECTEUR/ADMIN, pas de fuite en liste.
- Reste à faire : import calendrier officiel (`CALENDRIER_NATIONAL`, hors scope R1.0). Exclusion dans `PresencesService.getStats/getAlertes` jugée non pertinente à l'usage : ces agrégations ne portent que sur des `Presence` réellement saisies par le personnel (aucun appel n'est fait un jour fermé), donc pas de faux signal à corriger côté présences elles-mêmes.

**Avancement 2026-07-26 (suite)** : écran directeur livré (`frontend/src/app/features/calendrier-scolaire/`) — liste + formulaire création/modification/suppression, accessible via `/calendrier-scolaire` (DIRECTEUR/ADMIN) et lien direct depuis l'agenda. Scénario 5 (reconduction automatique des fêtes fixes `recurrenceAnnuelle`) non implémenté côté UI — champ saisi et stocké, mais pas encore de bouton "Reconduire sur l'année suivante". Build `ng build` et suite jest frontend vérifiés verts.
