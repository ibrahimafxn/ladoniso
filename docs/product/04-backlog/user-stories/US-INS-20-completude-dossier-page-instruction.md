---
id: US-INS-20
titre: Complétude du dossier — page d'instruction et progression chiffrée
epic: EPIC-INS
priorité: Haute
points: 13
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-18
updated: 2026-08-18
---

# [US-INS-20] Complétude du dossier — page d'instruction et progression chiffrée

## 📝 Story

**En tant que** directrice
**Je veux** voir sur une page dédiée tout ce qui manque à un dossier, et où en est son remplissage
**Afin de** savoir quoi réclamer à la famille sans relire la fiche champ par champ

## 🎯 Contexte & valeur

L'instruction se faisait dans une modale posée sur la liste : espace contraint, lecture en colonne unique, et surtout **aucune vue d'ensemble de ce qui manque**. Santé, pièces, habitudes de crèche et conformité ARTCI vivent dans quatre endroits différents du modèle ; pour savoir si un dossier tenait debout, il fallait tout ouvrir.

Le manque n'est pas binaire : une vaccination absente n'a pas le même poids qu'une préférence de goûter. Un pourcentage brut mentirait donc dans les deux sens — 90 % avec la vaccination manquante rassure à tort, 40 % à cause de trois compléments alarme pour rien.

## ✅ Critères d'acceptation

### Scénario 1 : Un score qui reflète le poids réel

```gherkin
Given un dossier dont il manque un élément BLOQUANT
Then le score en tient compte cinq fois plus qu'un COMPLÉMENT
And le verdict affiché dit « incomplet » quel que soit le pourcentage
```

### Scénario 2 : Ce qui manque, nommé

```gherkin
Given la page d'instruction d'un dossier
Then chaque domaine (santé, pièces, crèche, conformité) affiche ses manquants nommés
And les trois plus prioritaires sont mis en avant, le reste replié
```

### Scénario 3 : Ce qui ne s'applique pas ne manque pas

```gherkin
Given un dossier de CM2
Then le domaine « habitudes de crèche » est marqué sans objet
And il ne pèse pas sur le score
```

### Scénario 4 : Rien à signaler est une réponse

```gherkin
Given un enfant sans allergie connue
When la direction coche « rien à signaler » sur la santé
Then le champ cesse d'être compté comme manquant
And la trace distingue « déclaré vide » de « jamais rempli »
```

### Scénario 5 : Mise à jour immédiate après l'entretien

```gherkin
Given un dossier dont on vient d'enregistrer l'entretien
Then le dossier ET le pourcentage sont rechargés sans action supplémentaire
And il en va de même après le dépôt d'une pièce ou l'inscription
```

## 🔗 Dépendances

- [x] [US-INS-18](US-INS-18-ecran-unique-instruction.md) — la liste et le tableau restent l'écran d'entrée
- [x] [US-INS-19](US-INS-19-fiche-allegee-entretien.md) — l'entretien alimente une partie des domaines

## 🛠️ Notes techniques

- Module `completude` : référentiel déclaratif (`completude-referentiel.ts`), calcul pur (`completude.calcul.ts`), service et contrôleur. Le calcul est **sans dépendance Nest** — il se teste seul.
- Pondération BLOQUANT ×5 / IMPORTANT ×2 / COMPLÉMENT ×1. Le verdict ne se déduit pas du score : un seul bloquant suffit à rendre le dossier incomplet.
- `pourDossier` délègue à `pourEleve` dès que le dossier porte un `eleveId` — après inscription, c'est la fiche élève qui fait foi, plus le dossier.
- Sous-documents `riensASignaler` et `completude` sur la fiche élève ; index `{ ecoleId: 1, 'completude.score': 1 }` pour trier les dossiers les plus incomplets.
- Script `backend/scripts/recalculer-completude.ts` (avec `--dry-run`) pour l'existant.
- Front : la modale devient une page `inscriptions/:id`. `dossiers` redirige, la liste ne porte plus l'instruction. Statuts et transitions extraits dans `core/model/dossier-statuts.ts`, partagés par les deux écrans.
- Un `rafraichir()` unique recharge dossier **et** complétude — trois appelants (entretien, pièce, inscription) avaient chacun leur version, et l'un d'eux oubliait le score.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Lisibilité | Le manquant est nommé en langue métier, jamais par son chemin technique |
| Honnêteté | Le score ne peut pas afficher « complet » s'il reste un bloquant |
| Performance | Calcul en mémoire, aucune requête par domaine |
| Mobile | Page utilisable au téléphone — la direction instruit souvent hors bureau |

## 🧪 Plan de tests

- [x] Calcul : pondération, verdict, domaines sans objet, « rien à signaler »
- [x] Service : bascule dossier → élève dès qu'un `eleveId` existe, cloisonnement par école
- [x] Page : rendu des domaines, repli du reste, actions de transition
- [x] Rafraîchissement : score rechargé après entretien, pièce et inscription
