---
id: US-INS-04
titre: Sortir l'année scolaire et les catégories du code
epic: EPIC-INS
priorité: Haute
points: 5
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-04] Sortir l'année scolaire et les catégories du code

## 📝 Story

**En tant que** directrice
**Je veux** que la campagne d'inscription suive l'année scolaire active de mon école
**Afin de** ne pas dépendre d'une livraison logicielle pour ouvrir les inscriptions de l'année suivante

## 🎯 Contexte & valeur

Deux constantes figent le module sur une seule année :

- `LADONISO_ANNEE_2026_2027 = '2026-2027'` dans `reinscription-creche.rules.ts`, utilisée par `deposerReinscription()` ;
- `'2026-2027'` écrit une seconde fois, en dur, dans la route `GET /reinscriptions-public/:slug/ping`.

Le module `schools` gère pourtant déjà `anneeScolaireActive` et le cycle `preparation → active → cloturee → archivee`. La date de référence du calcul d'âge (`1er septembre 2026`) est elle aussi figée.

Second sujet : `parcours` ne connaît que `creche` et `maternelle-elementaire`, alors que la tarification et le calendrier séparent **trois** catégories — crèche (sept→juin), maternelle (oct→juin) et élémentaire (oct→juin), avec des demi-journées qui ne finissent pas à la même heure (12h00 contre 12h30).

## ✅ Critères d'acceptation

### Scénario 1 : L'année vient de la configuration de l'école

```gherkin
Given une école dont l'année scolaire active est 2027-2028
When un parent dépose un dossier sur le portail public de cette école
Then le dossier est rattaché à 2027-2028
And aucune constante d'année n'intervient dans le traitement
```

### Scénario 2 : La route ping reflète la réalité

```gherkin
Given une école dont l'année active a changé
When le formulaire public interroge la route ping
Then elle retourne l'année active réelle de cette école
```

### Scénario 3 : Date de référence du calcul d'âge dérivée de l'année

```gherkin
Given une année scolaire 2027-2028
When la cohérence du niveau crèche est évaluée
Then l'âge est calculé au 1er septembre 2027, et non à une date figée
```

### Scénario 4 : Trois catégories distinctes

```gherkin
Given un dossier maternelle et un dossier élémentaire
When ils sont enregistrés
Then chacun porte sa catégorie propre (MATERNELLE ou ELEMENTAIRE)
And la catégorie CRECHE reste distincte des deux
And le parcours à deux valeurs reste accepté en entrée pour compatibilité
```

### Scénario 5 : École sans année active

```gherkin
Given une école dont la configuration d'années scolaires est vide
When un parent tente de déposer un dossier
Then le dépôt est refusé avec un message invitant à contacter l'établissement
And aucun dossier orphelin n'est créé
```

## 🔗 Dépendances

- [x] `SchoolsService.getAnneesScolaires()` — existant
- Arbitrage n°6 de l'épic (demi-journée 12h00 / 12h30) : confirme la nécessité des trois catégories.

## 🛠️ Notes techniques

- Fichiers back : `inscriptions/inscriptions.service.ts`, `inscriptions/inscriptions.controller.ts`, `inscriptions/reinscription-niveaux.rules.ts` (renommé depuis `reinscription-creche.rules.ts`, le nom devenant faux dès qu'il porte les règles maternelle-élémentaire).
- Fichiers front : `reinscription-ladoniso.rules.ts` (miroir strict des règles serveur, dérivées de l'année de campagne), `reinscription-ladoniso.component.ts` (chargement de l'année via `ping` avant toute validation), `reinscriptions-api.service.ts` (méthode `ping`).
- La dérivation catégorie ← (parcours, niveau) est déterministe : NIDO/NIDO+/TPS → CRECHE ; PS/MS/GS → MATERNELLE ; CP→CM2 → ELEMENTAIRE.
- Préfigure `campagnes_inscription` (US-INS-08) sans l'introduire : ici on lit simplement l'année active de l'école.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Multi-tenant | L'année provient de l'école ciblée par le slug, jamais d'une constante globale |
| Compatibilité | Les dossiers existants en 2026-2027 restent lisibles |

## 🧪 Plan de tests

- [x] Tests unitaires back : dépôt sur une école en 2027-2028, dépôt sur une école sans année active
- [x] Route ping : retourne l'année de l'école interrogée
- [x] Dérivation de catégorie pour les onze niveaux
- [x] Tests front : libellés d'années dérivés de la campagne, bascule 2026-2027 → 2027-2028, tolérance de redoublement, blocage de l'envoi tant que la campagne est inconnue
- [x] `ng build` local — la CI ne compile pas les templates (cf. [[ci-gap-frontend-build]])

## 📌 Notes

Prérequis du lot 2 : sans année dynamique, la notion de campagne n'a pas de sens.
