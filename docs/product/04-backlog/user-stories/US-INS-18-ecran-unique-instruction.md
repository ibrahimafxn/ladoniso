---
id: US-INS-18
titre: Écran unique d'instruction — liste et tableau
epic: EPIC-INS
priorité: Haute
points: 8
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-17
updated: 2026-08-17
---

# [US-INS-18] Écran unique d'instruction — liste et tableau

## 📝 Story

**En tant que** directrice
**Je veux** voir mes dossiers en liste ou en tableau, au même endroit que la campagne, les pièces et les relances
**Afin de** piloter les inscriptions d'un seul écran, et faire avancer un dossier d'un geste

## 🎯 Contexte & valeur

Deux écrans coexistaient : `/inscriptions` (réinscription, ancien modèle, suspendu) et `/dossiers` (instruction réelle). La direction ne savait pas lequel ouvrir, et le menu pointait vers le mauvais.

La vue tableau répond à une demande directe : voir la charge par état plutôt qu'une liste plate. Mais elle pose une contrainte que la liste n'a pas — **déposer une carte vaut décision**, donc chaque colonne doit valoir exactement un statut, sinon le geste n'a pas de traduction unique côté serveur.

## ✅ Critères d'acceptation

### Scénario 1 : Une porte d'entrée unique

```gherkin
Given une directrice connectée
When elle ouvre « Inscriptions » depuis le menu
Then elle voit campagne, dossiers, pièces et relances au même endroit
And l'ancienne adresse /dossiers y redirige (liens du tableau de bord, favoris)
```

### Scénario 2 : Une colonne = un statut

```gherkin
Given la vue tableau
Then il y a une colonne par statut déclaré, dans l'ordre de la vie du dossier
And les colonnes se recalculent depuis la liste chargée
```

### Scénario 3 : Le geste ne peut pas produire une décision impossible

```gherkin
Given une carte soulevée
Then les colonnes que la table de transitions n'autorise pas sont éteintes
And la colonne « Inscrit » n'est jamais déposable — le serveur refuse ce passage par la voie des statuts
```

### Scénario 4 : Les décisions lourdes passent par le dossier

```gherkin
Given une carte déposée sur « Refusé », « Pièces manquantes » ou « Annulé »
Then le dossier s'ouvre au lieu de décider
And la cible visée est rappelée et son bouton mis en avant
And rien n'est envoyé tant que la direction n'a pas écrit le motif
```

## 🎯 Règles retenues

| Règle | Raison |
|---|---|
| Une colonne = un statut | Le dépôt vaut transition : un regroupement n'aurait pas de traduction unique |
| Colonnes calculées depuis le signal, sans état optimiste | Un refus serveur remet spontanément la carte à sa place |
| `INSCRIT` non déposable | Le serveur refuse ce passage : proposer le geste reviendrait à promettre une erreur |
| `REFUSE`, `PIECES_MANQUANTES`, `ANNULE` ouvrent le dossier | Les deux premières partent chez la famille ; les deux dernières sont **terminales** — une carte lâchée trop tôt ne doit pas clore un dossier que plus aucune transition ne rouvre |
| Liste par défaut | Elle supporte le filtre et se lit sur un téléphone ; le tableau demande de la largeur |

## 🔗 Dépendances

- [x] US-INS-05 — table de transitions serveur, dont la vue est le miroir
- [x] `@angular/cdk` (glisser-déposer)

## 🛠️ Notes techniques

- Fusion dans `DossiersComponent` plutôt qu'un composant séparé : un seul état, une seule porte d'entrée.
- Route `/inscriptions` → `DossiersComponent` ; `/dossiers` → redirection (le tableau de bord y renvoie depuis l'alerte de rentrée).
- `InscriptionsComponent` (réinscription, ancien modèle) supprimé — orphelin depuis la bascule.
- Styles par tokens globaux : l'écran suit les thèmes d'établissement et le mode sombre sans retouche.
- Prédicats de dépôt mémorisés par statut : `cdkDropListEnterPredicate` est une entrée de composant, en fabriquer une neuve à chaque cycle la ferait changer d'identité en continu pendant le glissement.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Mobile | Colonnes en défilement latéral avec accroche ; la page ne part jamais en défilement horizontal |
| Accessibilité | Bascule de vue en `aria-pressed`, cartes ouvrables au clavier |
| Thèmes | Aucune couleur littérale — tokens uniquement |

## 🧪 Plan de tests

- [x] Répartition d'un dossier dans la colonne de son statut
- [x] « Inscrit » non déposable
- [x] Dépôt refusé quand la table serveur ne l'autorise pas
- [x] Colonnes interdites éteintes pendant le glissement
- [x] Transition sans motif appliquée directement
- [x] Refus / pièces manquantes / annulation ouvrent le dossier au lieu de décider
- [x] Cible oubliée à la fermeture du panneau
- [x] Retour d'une carte dans sa propre colonne sans effet

## 📌 Notes

Le template de `DossiersComponent` a été **reconstruit** au cours de ce chantier après avoir été écrasé par un outil tiers (504 lignes → 32). La reconstruction s'appuie sur le contrat révélé par le SCSS non commité (`.dos-lecture`, `dd[data-reponse]`) et est validée par les tests qui rendent le DOM. Elle n'est pas garantie identique au caractère près à la version perdue.
