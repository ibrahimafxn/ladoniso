---
id: US-INS-12
titre: Engagement financier → génération de l'échéancier
epic: EPIC-INS
priorité: Critique
points: 13
statut: À démarrer
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-12] Engagement financier → génération de l'échéancier

## 📝 Story

**En tant que** directrice
**Je veux** qu'un dossier validé génère automatiquement les échéances de l'année
**Afin de** supprimer la ressaisie manuelle et de savoir immédiatement qui doit quoi, et quand

## 🎯 Contexte & valeur

C'est le gain le plus immédiat de l'épic. Aujourd'hui, une réinscription en journée complète élémentaire réglée au trimestre demande **quatre saisies manuelles** dans le module frais. Avec l'échéancier généré, elle produit en une opération : droits d'entrée 180 000, puis trois échéances de 345 000 datées. Le mois de juin n'est une ligne séparée que pour le plan mensuel ; en trimestriel et en annuel, il est déjà inclus dans T3 ou dans l'annuel.

Deux règles de gestion structurantes ne sont par ailleurs pas outillées :

- « **L'année scolaire en cours doit être entièrement soldée avant la réinscription** » — `deposerReinscription()` ne consulte jamais le module frais. C'est la règle la plus structurante pour la trésorerie de l'école.
- La pénalité de récupération tardive (5 000 FCFA au-delà de 17h30 et de 20 minutes non signalées) n'existe ni comme type de frais ni comme automatisme, alors que le module `pointage` dispose de l'information.

La mécanique de recouvrement de `frais`/`paiements` est bonne et reste inchangée : numérotation de reçus scopée par école, verrou anti-double-paiement, contrôle d'intégrité. On lui ajoute une **origine**, pas une refonte.

## ✅ Critères d'acceptation

### Scénario 1 : Génération de l'échéancier

```gherkin
Given une réinscription élémentaire journée complète, mode trimestriel
When l'engagement financier est signé
Then quatre lignes de frais sont créées : droits d'entrée 180 000, puis T1, T2 et T3 à 345 000
And les trois trimestres sont datés au 5 septembre, 5 décembre et 5 mars
And chacune porte son code d'échéance et référence le dossier d'origine
```

### Scénario 2 : Échéancier figé à la signature

```gherkin
Given un engagement signé
When la grille tarifaire est modifiée ultérieurement
Then les lignes de frais déjà générées conservent leurs montants
```

### Scénario 3 : Blocage de la réinscription sur impayé

```gherkin
Given une famille dont l'année en cours n'est pas soldée
When elle tente de déposer un dossier de réinscription
Then le dépôt est refusé avec le montant restant dû
And la directrice peut lever le blocage au cas par cas, avec motif tracé
```

### Scénario 4 : Remise fratrie tracée

```gherkin
Given deux enfants du même foyer inscrits en maternelle journée complète, mode mensuel
When leurs échéanciers sont générés
Then chacune des 9 mensualités de CHAQUE enfant porte une remise de 5 000 FCFA
And la remise apparaît sur chaque ligne avec son type et sa justification
```

### Scénario 5 : Pénalité de récupération tardive

```gherkin
Given un enfant récupéré à 17h55 sans que le retard ait été signalé
When la journée est clôturée
Then une ligne de frais de type PENALITE de 5 000 FCFA est proposée à la directrice
And elle n'est créée qu'après confirmation
```

### Scénario 6 : Irrévocabilité des droits d'entrée

```gherkin
Given un dossier annulé après paiement des droits d'entrée
When le remboursement est envisagé
Then le système signale que les frais d'inscription ne sont pas remboursables
And la scolarité reste due même en cas d'absence
```

### Scénario 7 : Preuve de paiement transmise par la famille

```gherkin
Given un règlement par Orange Money ou virement bancaire
When le parent transmet son justificatif
Then celui-ci est rattaché au paiement
And la directrice peut le consulter au moment du rapprochement
```

## 🔗 Dépendances

- [x] Arbitrages n°1 (échéances au 5 sept / 5 déc / 5 mars) et n°5 (remise fratrie par enfant, sur chaque échéance) — rendus le 2026-08-15, cf. [EPIC-INS](../epics/EPIC-INS-inscription-reinscription.md)
- [ ] US-INS-11 (grille et foyers)
- [x] Modules `frais`, `paiements`, `pointage` existants

## 🛠️ Notes techniques

- Nouvelle collection `engagements_financiers` : `dossierId`, formule, mode de paiement, version de grille, montants calculés, remises appliquées, **échéancier figé**, signature.
- Extension de `frais/frais.schema.ts` : `dossierId`, `echeanceCode` (`DROITS_ENTREE`, `MOIS_JUIN` seulement en mensuel, `M09`…`M05` ou `M10`…`M05`, `T1`|`T2`|`T3`, `ANNUEL`), `remiseAppliquee { type, montant, justification }`, et nouveau type `PENALITE`.
- Le contrôle de solde interroge `frais` sur l'année précédente de la même école ; la levée manuelle est tracée.
- La preuve de paiement réutilise le module `upload` (chemin MinIO, URL signée à la volée).
- Aucune modification de la mécanique de verrou (`verrouPaiementId`) ni de la numérotation des reçus.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Intégrité | 0 ligne de frais saisie manuellement après validation d'un dossier |
| Auditabilité | Origine (`dossierId`) et justification de remise sur chaque ligne |
| Transactionnel | Génération de l'échéancier atomique : tout ou rien |
| Performance | Génération d'un échéancier complet < 1 s |

## 🧪 Plan de tests

- [ ] Tests unitaires : les trois modes de paiement pour les six couples catégorie × formule
- [ ] Test transactionnel : échec en cours de génération ne laisse aucune ligne orpheline
- [ ] Test de blocage sur impayé, et de levée manuelle tracée
- [ ] Test d'intégrité : comparaison montants facturés / grille
- [ ] Non-régression sur `enregistrerPaiement` et `generateRecu`

## 📌 Notes

Débloquée le 2026-08-15 par les arbitrages de la direction. Deux règles arbitrées à ne pas perdre à l'implémentation :

- **Échéances trimestrielles** : 5 septembre, 5 décembre, 5 mars — ce sont les dates de l'engagement financier signé, pas celles de la grille (5 janvier / 5 avril), qui sont caduques.
- **Remise fratrie** : par enfant, **sur chaque échéance**. Conséquence assumée par la direction : le paiement mensuel devient plus avantageux que l'annuel sur ce poste (45 000 F/enfant/an contre 20 000), à rebours de la logique du reste de la grille.
