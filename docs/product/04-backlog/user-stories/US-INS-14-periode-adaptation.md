---
id: US-INS-14
titre: Période d'adaptation crèche/maternelle
epic: EPIC-INS
priorité: Moyenne
points: 3
statut: À démarrer
sprint: —
persona: PERSONA-03
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-14] Période d'adaptation crèche/maternelle

## 📝 Story

**En tant que** directrice
**Je veux** planifier et suivre la période d'adaptation de chaque nouvel enfant
**Afin de** tenir l'engagement du règlement intérieur et prévenir les parents qu'ils doivent rester joignables

## 🎯 Contexte & valeur

Le règlement intérieur l'énonce comme un engagement de l'école : « Après la date d'admission de l'enfant, une période d'adaptation est organisée avec les parents […] de manière continue sur 1 semaine ou plus si besoin. Durant cette période, les parents doivent rester en alerte pour être prêts à récupérer l'enfant à tout moment. »

Rien ne l'outille. La conséquence pratique est double : personne ne sait quels enfants sont en adaptation un jour donné, et les parents concernés ne sont pas identifiés comme devant rester joignables.

## ✅ Critères d'acceptation

### Scénario 1 : Ouverture à l'admission

```gherkin
Given une première inscription en crèche ou en maternelle passée au statut INSCRIT
When la date d'admission est fixée
Then une période d'adaptation d'une semaine est proposée à partir de cette date
And la directrice peut l'ajuster ou la refuser
```

### Scénario 2 : Prolongation

```gherkin
Given une période d'adaptation arrivant à son terme
When l'équipe estime que l'enfant a besoin de plus de temps
Then la directrice prolonge la période avec un motif
And la prolongation est tracée
```

### Scénario 3 : Enfants en adaptation du jour

```gherkin
Given plusieurs enfants en période d'adaptation
When l'équipe ouvre la journée
Then elle voit la liste des enfants concernés
And le contact du parent à joindre en priorité est affiché
```

### Scénario 4 : Observations

```gherkin
Given une période d'adaptation en cours
When l'équipe consigne une observation
Then celle-ci est horodatée et attribuée
And elle est visible de la directrice
```

### Scénario 5 : Clôture

```gherkin
Given une période d'adaptation arrivée à son terme sans prolongation
When elle est clôturée
Then l'enfant n'apparaît plus dans la liste du jour
And l'historique de la période reste consultable
```

## 🔗 Dépendances

- [x] US-INS-05 (statut `INSCRIT` du dossier)
- [x] US-INS-01 (contacts d'urgence persistés — nécessaires à l'affichage du contact prioritaire)

## 🛠️ Notes techniques

- Nouvelle collection `periodes_adaptation` : `ecoleId`, `eleveId`, `dateDebut`, `dateFinPrevue`, `dateFinReelle`, `statut`, `prolongations[]`, `observations[]`.
- Ne concerne que les catégories `CRECHE` et `MATERNELLE` : le règlement le limite explicitement à ces deux niveaux.
- Peut alimenter la vue quotidienne de l'équipe (module `vie-quotidienne`).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Mobile | Liste du jour consultable depuis un téléphone |
| Traçabilité | Prolongations et observations horodatées |

## 🧪 Plan de tests

- [ ] Tests unitaires : ouverture, prolongation, clôture
- [ ] Test de périmètre : aucune période proposée pour l'élémentaire
- [ ] Test de liste du jour

## 📌 Notes

Story de faible coût qui matérialise un engagement écrit du règlement intérieur.
