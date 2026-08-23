---
id: US-INS-22
titre: Notifications d'étapes, rappels d'échéance et bascule automatique au mensuel
epic: EPIC-INS
priorité: Critique
points: 13
statut: En cours
sprint: —
persona: PERSONA-03
created: 2026-08-22
updated: 2026-08-22
---

# [US-INS-22] Notifications professionnelles et discipline tarifaire

## Story

**En tant que** parent ayant un dossier d'inscription  
**Je veux** être informé de chaque étape et de chaque échéance financière  
**Afin de** savoir clairement ce que l'école attend et les conséquences d'un retard.

## Règle métier

Le plan `TRIMESTRIEL` ou `ANNUEL` est un tarif préférentiel conditionné au
respect de l'échéance. Une échéance datée du 5 reste payable pendant toute la
journée du 5, heure d'Abidjan. Si elle reste impayée ou partielle le 6,
l'engagement passe automatiquement à `MENSUEL`.

La **formule scolaire reste identique** : seule la cadence et le tarif de
paiement changent.

## Critères d'acceptation

- Chaque passage à `EN_INSTRUCTION`, `PIECES_MANQUANTES`, `LISTE_ATTENTE`,
  `ACCEPTE_SOUS_RESERVE_PAIEMENT`, `REFUSE`, `ANNULE` ou `INSCRIT` envoie un
  courriel professionnel de l'école.
- Une panne SMTP n'annule jamais la décision métier et laisse une trace.
- Une échéance non soldée génère un rappel à J-7, J-3 et J0.
- Le rappel affiche formule, cadence, montant, date limite et reste total.
- Le rappel J0 d'un plan préférentiel annonce clairement la perte du tarif le 6.
- La bascule utilise la **même grille versionnée** que l'engagement initial.
- Les périodes déjà soldées restent historiques.
- Les paiements déjà reçus restent attachés à leurs reçus et deviennent un
  `CREDIT_REPRISE` sur le nouvel échéancier.
- Un paiement tardif ne peut jamais être encaissé sur l'ancien tarif même si
  le traitement planifié a été retardé.
- Les rappels planifiés sont idempotents par événement et destinataire.
- Toutes les écritures restent cloisonnées par `ecoleId`.

## Tests

- [x] limite du 5 / bascule le 6
- [x] J-7 / J-3 / J0
- [x] crédit de reprise
- [x] orchestration des rappels et bascules
- [ ] test d'intégration MongoDB du recalcul complet
- [ ] recette SMTP réelle
- [ ] recette sandbox du prestataire de paiement


## Implémentation V2 financière

- La journée du 5 reste entièrement valide (`Africa/Abidjan`).
- À partir du 6, guichet et Mobile Money revalident le plan avant toute écriture.
- La bascule automatique ne travaille que sur `anneeScolaireActive`.
- `TRIMESTRIEL` / `ANNUEL` → `MENSUEL` avec la même grille versionnée et la même formule.
- Les reçus historiques restent attachés aux anciens frais, clôturés au montant encaissé.
- Les paiements déjà reçus deviennent un crédit de reprise explicite ; un excédent reste dans `creditDisponible`.
- Une transaction Mobile Money en cours bloque la bascule et tout nouveau paiement.
- Une formule non tarifée est refusée avant création/réservation de l'élève.
- Un incident financier post-admission pose `synchronisationFinanciereRequise` au lieu de fabriquer un faux échéancier simplifié.

Les mails J-7/J-3/J0 et l'outbox SMTP durable restent à valider séparément : ils ne sont pas déclarés terminés par cette V2.
