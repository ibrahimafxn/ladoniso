---
id: US-INS-13
titre: Fiche d'habitudes crèche, vivante
epic: EPIC-INS
priorité: Haute
points: 8
statut: À démarrer
sprint: —
persona: PERSONA-04
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-13] Fiche d'habitudes crèche, vivante

## 📝 Story

**En tant qu'** éducatrice de la petite enfance
**Je veux** consulter et tenir à jour les habitudes de chaque enfant — repas, change, sommeil, éveil
**Afin de** respecter son rythme comme le promet le projet pédagogique, sans redemander aux parents ce qu'ils ont déjà écrit

## 🎯 Contexte & valeur

Le dossier crèche l'énonce explicitement : ce questionnaire est là « afin de bien transmettre ses habitudes à l'équipe d'encadrement ». C'est un **outil de travail quotidien**, pas une archive administrative.

Aujourd'hui il est doublement inexploitable :

- il est enfermé dans le blob chiffré du dossier, invisible de l'équipe ;
- il est **incomplet dans le modèle** : `ReinscriptionCrecheDto` couvre l'alimentation et le change, mais le **sommeil** (position, horaires et durées de sieste, besoins d'endormissement, signes de fatigue, mode de réveil) et l'**éveil et la motricité** par tranche d'âge — Bébé 2-12 mois, Poussins 12-18 mois, Lapins 18-36 mois — sont entièrement absents, de même que le mode de garde antérieur.

Enfin, une habitude évolue : un enfant qui portait des couches en septembre n'en porte plus en mars. Figer l'information dans le dossier d'inscription la rend fausse dès le premier trimestre.

## ✅ Critères d'acceptation

### Scénario 1 : Fiche alimentée par le dossier

```gherkin
Given un dossier crèche complet
When il est validé
Then une fiche d'habitudes est créée pour l'enfant et l'année scolaire
And elle reprend l'alimentation, le change, le sommeil, l'éveil et le mode de garde antérieur
```

### Scénario 2 : Bloc d'éveil selon la tranche d'âge

```gherkin
Given un enfant de 14 mois
When la fiche d'habitudes est affichée
Then le bloc "Poussins" est présenté
And les blocs "Bébé" et "Lapins" ne sont pas demandés
```

### Scénario 3 : Fiche vivante

```gherkin
Given un enfant qui a cessé de porter des couches en cours d'année
When l'éducatrice met la fiche à jour
Then la modification est enregistrée avec son auteur et sa date
And la version d'origine issue du dossier reste consultable
```

### Scénario 4 : Consultation au quotidien

```gherkin
Given une éducatrice de la section
When elle ouvre la fiche d'un enfant de sa section
Then elle voit les habitudes sans passer par l'écran d'instruction des dossiers
And elle n'accède qu'aux enfants de son périmètre
```

### Scénario 5 : Reconduction annuelle

```gherkin
Given un enfant réinscrit en crèche
When sa fiche de la nouvelle année est créée
Then elle est pré-remplie avec les habitudes de fin d'année précédente
And l'équipe les ajuste plutôt que de tout ressaisir
```

### Scénario 6 : Régimes particuliers visibles à la cantine

```gherkin
Given un enfant avec un régime particulier déclaré
When le service cantine prépare le repas
Then le régime est visible avec les aliments non introduits
```

## 🔗 Dépendances

- [x] US-INS-05 (dossier), US-INS-06 (chiffrement au champ)
- [x] Module `cantine` (consommation des régimes)
- [ ] Périmètre d'accès de l'ATSEM à préciser dans la matrice RBAC

## 🛠️ Notes techniques

- Nouvelle collection `fiches_habitudes` : `ecoleId`, `eleveId`, `anneeScol`, blocs `alimentation`, `change`, `sommeil`, `eveilMotricite` (discriminé par tranche), `modeGardeAnterieur`, `attentesObjectifs`, plus un historique des mises à jour.
- Extension du DTO `ReinscriptionCrecheDto` : blocs sommeil et éveil/motricité, aujourd'hui absents.
- Rattachée à l'**élève**, pas au dossier : elle survit à l'année et se reconduit.
- Les régimes particuliers et aliments non introduits sont exposés au module `cantine`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Mobile | Consultation et mise à jour depuis un téléphone (cf. [[mobile-first-modules-utilisateurs]]) |
| Sécurité | Accès limité au périmètre de la section ; données de régime traitées comme sensibles |
| Traçabilité | Chaque mise à jour horodatée et attribuée |

## 🧪 Plan de tests

- [ ] Tests unitaires : création depuis dossier, sélection du bloc d'éveil par âge, reconduction annuelle
- [ ] Test d'accès : une éducatrice n'accède qu'aux enfants de sa section
- [ ] Recette mobile : mise à jour d'une habitude depuis un téléphone

## 📌 Notes

Sans cette story, le questionnaire le plus long du dossier crèche reste lettre morte pour l'équipe qui en est la destinataire.
