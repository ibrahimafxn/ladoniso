---
id: US-INS-11
titre: Grille tarifaire versionnée et foyers (remise fratrie)
epic: EPIC-INS
priorité: Critique
points: 13
statut: À démarrer
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-11] Grille tarifaire versionnée et foyers (remise fratrie)

## 📝 Story

**En tant que** directrice
**Je veux** que les tarifs de l'école soient saisis une fois et appliqués automatiquement
**Afin de** ne plus dépendre de la mémoire de la secrétaire pour facturer le bon montant

## 🎯 Contexte & valeur

Aucune grille n'existe dans le système : `createFrais()` est une saisie entièrement manuelle (libellé, type, montant, échéance). Toute la grille tarifaire est donc ressaisie à la main, dossier par dossier, sans filet.

**Constat déterminant** : la vérification arithmétique des six couples catégorie × formule montre que les remises trimestrielles varient de 10 000 à 15 000 FCFA et les remises annuelles de 28 000 à 30 000 FCFA, **sans logique dérivable**. Les montants sont *posés* par l'école, pas calculés. Le modèle doit donc stocker un tableau d'échéances explicites et **ne jamais coder de formule**. Cf. [ADR-018](../../06-conception/adr/ADR-018-dossier-scolarite.md).

La remise fratrie (« à partir de 2 enfants inscrits ») est par ailleurs **incalculable en l'état** : rien ne relie les élèves d'une même famille. `nombreFreresSoeurs` est un simple entier déclaratif, sans lien vers les autres fiches.

## ✅ Critères d'acceptation

### Scénario 1 : Grille saisie et versionnée

```gherkin
Given la directrice saisit la grille tarifaire de l'année 2026-2027
When elle l'active
Then les droits d'entrée et les six couples catégorie × formule sont enregistrés
And chaque mode de paiement porte son tableau d'échéances explicites
And la grille de l'année précédente reste consultable
```

### Scénario 2 : Montants stockés, jamais recalculés

```gherkin
Given une échéance trimestrielle de 230 000 FCFA saisie par la directrice
When le système restitue le montant dû
Then il restitue exactement 230 000
And il n'applique aucune formule de dérivation à partir du tarif mensuel
```

### Scénario 3 : Abattement sur le mois de juin

```gherkin
Given la formule maternelle demi-journée à 78 000 FCFA mensuels
When le mois de juin est facturé à l'inscription
Then le montant retenu est 76 000 FCFA
```

### Scénario 4 : Calendriers distincts

```gherkin
Given une inscription en crèche et une inscription en maternelle
When les échéanciers sont établis
Then la crèche couvre septembre à juin, avec un premier trimestre de 4 mois
And la maternelle couvre octobre à juin, avec trois trimestres de 3 mois
```

### Scénario 5 : Foyer et remise fratrie

```gherkin
Given deux enfants rattachés au même foyer et tous deux inscrits
When leurs engagements financiers sont établis
Then chaque enfant bénéficie de la remise, sur chacune de ses échéances
And le montant retenu est 5 000 par mensualité, 10 000 par trimestre, 20 000 sur l'annuel
And un enfant seul au foyer ne bénéficie d'aucune remise
And la justification de la remise est conservée sur chaque ligne de frais
```

### Scénario 5 bis : Formules réellement offertes

```gherkin
Given la grille tarifaire de l'année
When les formules d'une catégorie sont proposées
Then la crèche offre "sans cantine" en dessous de 12 mois et "avec cantine" au-delà
And la maternelle et l'élémentaire n'offrent que demi-journée ou journée complète avec cantine
And aucune formule "journée complète sans cantine" n'est proposée hors crèche
```

### Scénario 6 : Rattachement au foyer

```gherkin
Given un dossier dont un responsable légal a le même numéro de téléphone qu'un responsable déjà connu
When le dossier est instruit
Then un rattachement au foyer existant est proposé à la directrice
And le rattachement n'est jamais automatique
```

### Scénario 7 : Grille modifiée en cours d'année

```gherkin
Given un engagement déjà signé sur la version 1 de la grille
When la directrice publie une version 2
Then l'engagement signé conserve ses montants d'origine
And seuls les nouveaux engagements utilisent la version 2
```

## 🔗 Dépendances

- [x] Arbitrages n°1 à n°5 — rendus le 2026-08-15, cf. [EPIC-INS](../epics/EPIC-INS-inscription-reinscription.md).
- [x] US-INS-04 (trois catégories)

## 🛠️ Notes techniques

- Nouvelle collection `grilles_tarifaires`, versionnée par `anneeScol` : droits d'entrée par (catégorie, type d'entrée) ; lignes de scolarité par (catégorie, formule) avec `echeances[] { code, libelle, montant, dateLimite }` pour chacun des trois modes ; règles annexes (remise fratrie, pénalité de retard, irrévocabilité des droits d'entrée, scolarité due même en cas d'absence).
- Nouvelle collection `foyers` : rattache plusieurs élèves, porte les responsables communs.
- Le rapprochement par téléphone est une **suggestion**, jamais une décision — même raisonnement que le rejet du rapprochement par nom en US-INS-07.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Intégrité | Écart entre montant facturé et grille = 0 FCFA |
| Auditabilité | Toute grille publiée conserve son historique |
| Multi-tenant | Une grille par école, jamais partagée |

## 🧪 Plan de tests

- [ ] Tests unitaires : les six couples catégorie × formule, les trois modes, l'abattement de juin
- [ ] Test de non-dérivation : un montant d'échéance modifié à la main est restitué tel quel
- [ ] Test de versionnement : engagement signé insensible à la republication de la grille
- [ ] Tests de remise fratrie selon la règle arbitrée

## 📌 Notes

Débloquée le 2026-08-15. Les cinq arbitrages tarifaires à porter dans la grille :

1. Trimestres au 5 septembre, 5 décembre, 5 mars (l'engagement financier fait foi).
2. Le CM2 est tarifé comme l'élémentaire.
3. Aucune formule « journée complète sans cantine » hors crèche.
4. En crèche, « sans cantine » en dessous de 12 mois, « avec cantine » au-delà.
5. Remise fratrie par enfant et sur chaque échéance.
