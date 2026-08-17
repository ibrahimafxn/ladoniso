---
id: US-INS-19
titre: Fiche allégée et entretien de présentation — consentements recueillis en présence
epic: EPIC-INS
priorité: Critique
points: 8
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-18
updated: 2026-08-18
---

# [US-INS-19] Fiche allégée et entretien de présentation

## 📝 Story

**En tant que** directrice
**Je veux** recueillir consentements, santé et engagement financier devant la famille, à l'entretien de présentation de l'enfant
**Afin de** valider ensemble des données qui engagent l'école, au lieu de les collecter à distance par des cases à cocher

## 🎯 Contexte & valeur

La fiche en ligne demandait à la famille sept consentements, deux déclarations de santé et un engagement de paiement, seule, sans interlocuteur. Deux consentements y étaient même **pré-cochés** — un accord enregistré que le parent n'avait jamais donné activement, et le point le plus attaquable du dossier d'autorisation ARTCI.

La direction a tranché le 2026-08-18 : ces données se valident **ensemble**, lors de l'entretien de présentation de l'enfant. La fiche en ligne s'allège d'autant, et l'entretien devient le moment où le registre de consentements est alimenté.

Le séquencement impose la conception : l'entretien a lieu **pendant l'instruction**, avant l'inscription. À ce moment il n'existe pas encore d'élève, seulement un dossier — l'écran santé, qui travaille sur une fiche élève, ne peut donc pas servir. Les données sont portées par le dossier.

## ✅ Critères d'acceptation

### Scénario 1 : La fiche en ligne s'allège

```gherkin
Given le formulaire public d'inscription
Then il ne présente ni consentement, ni mode de paiement, ni engagement financier
And le dépôt aboutit sans que ces blocs soient transmis
```

### Scénario 2 : Personnes autorisées au retrait, obligatoires

```gherkin
Given une famille qui remplit la fiche
When elle n'indique aucune personne autorisée au retrait, ou un nom sans téléphone
Then le dépôt est refusé, côté formulaire ET côté serveur
```

### Scénario 3 : Pièce d'identité facultative

```gherkin
Given une famille qui joint l'acte de naissance ou le passeport de l'enfant
When elle envoie la fiche
Then le document est déposé sur la pièce EXTRAIT_NAISSANCE du dossier créé
And un échec d'envoi ne remet pas le dépôt en cause — l'écran le dit et renvoie au suivi
```

### Scénario 4 : L'entretien est l'unique porte d'entrée

```gherkin
Given un dossier accepté
When la direction enregistre l'entretien
Then consentements, déclarations de santé et engagement sont écrits sur le dossier
And la date, l'auteur et le parent présent sont conservés
And un nouvel enregistrement corrige le précédent — le dernier fait foi
```

### Scénario 5 : Blocage sans dérogation

```gherkin
Given un dossier dont l'entretien n'a pas été enregistré
When la direction tente de l'inscrire
Then l'inscription est refusée avec le code ENTRETIEN_REQUIS
And la dérogation sur les pièces ne permet pas de contourner ce refus
And aucun élève n'est créé
```

### Scénario 6 : Plus de consentement présumé

```gherkin
Given le volet entretien à l'ouverture d'un dossier neuf
Then toutes les cases sont décochées
And une case non cochée est enregistrée comme un REFUS, pas comme une absence de réponse
```

## 🔗 Dépendances

- [x] [ADR-019](../../06-conception/adr/ADR-019-acces-famille-suivi-dossier.md) — accès famille et moment du recueil
- [ ] [US-INS-10](US-INS-10-consentements-versionnes.md) — son statut « Fait » est à revoir : le portail n'alimente plus le registre, c'est l'entretien qui le fait
- [ ] [US-INS-12](US-INS-12-engagement-financier-echeancier.md) — le mode de paiement vient désormais de l'entretien

## 🛠️ Notes techniques

- Route : `POST /dossiers/:id/entretien` (DIRECTEUR/ADMIN), DTO `EnregistrerEntretienDto`.
- Chaque consentement est un booléen **obligatoire** : « non coché » doit vouloir dire refusé, pas oublié. C'est ce qui distingue un registre opposable d'une collection de cases vides.
- Sous-document `entretien` sur le dossier (`faitLe`, `faitPar`, `signataireNom`). Sa présence conditionne l'inscription.
- Garde placée **avant** celle des pièces et **sans dérogation** : une pièce peut être en réédition à la mairie, un entretien non tenu signifie que personne n'a recueilli les consentements.
- `signataireNom` prime sur le premier responsable du dossier dans le registre — le parent présent a signé devant témoin.
- `autorisations` et `financier` restent **acceptés** par le DTO public, devenus facultatifs : aucune migration, et la réinscription pourra les réintroduire.
- Pièce d'identité : gardée en mémoire puis envoyée après création (le dépôt d'une pièce exige un dossier existant), ciblée par le **code** de référentiel exposé dans la réponse publique de suivi.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Conformité | Aucun consentement pré-coché ; refus enregistré comme décision |
| Robustesse | Un échec d'envoi de la pièce ne remet pas le dépôt en cause |
| Sécurité | Contrôle des personnes autorisées côté serveur — la route de dépôt est publique |
| Traçabilité | Auteur, date et signataire de l'entretien conservés |

## 🧪 Plan de tests

- [x] Fiche : ni consentements ni engagement à l'écran ni dans le payload
- [x] Fiche : personne autorisée exigée, nom **et** téléphone
- [x] Serveur : dépôt refusé sans personne joignable
- [x] Pièce d'identité : envoi ciblé par code, rien si aucun fichier, dossier confirmé si l'envoi échoue
- [x] Entretien : écriture des consentements, santé, engagement, seuil Doliprane conditionnel
- [x] Entretien : correction rejouable, refus sur dossier tranché
- [x] Blocage : `ENTRETIEN_REQUIS`, non contournable par la dérogation pièces
- [x] Registre : le signataire de l'entretien prime

## 📌 Notes

Conséquences assumées de l'allègement, à porter à la connaissance de la direction : tant qu'un entretien n'est pas mené, le registre ARTCI d'un dossier reste vide, le droit à l'image n'est pas accordé et la fiche élève naîtrait sans déclaration de vaccination. C'est précisément ce que le blocage empêche de laisser passer.
