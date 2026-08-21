---
id: US-INS-10
titre: Consentements versionnés et documents de l'école
epic: EPIC-INS
priorité: Critique
points: 8
statut: Fait — source de recueil déplacée (voir note)
sprint: —
persona: PERSONA-01
created: 2026-08-15
updated: 2026-08-18
---

# [US-INS-10] Consentements versionnés et documents de l'école

## 📝 Story

**En tant que** parent
**Je veux** accorder ou retirer chaque autorisation indépendamment, et savoir quelle version du règlement j'ai acceptée
**Afin de** garder la maîtrise de ce que l'école fait des données et de l'image de mon enfant

## 🎯 Contexte & valeur

Le dossier papier porte **trois signatures séparées** — fiche médicale, autorisations diverses, engagement financier. Ce n'est pas une redondance administrative : ce sont des consentements de nature juridique différente, révocables indépendamment.

Le modèle actuel les écrase en un seul booléen : `Eleve.consentementImage`. Sur les cinq autorisations diverses saisies par le parent, **seul le droit à l'image survit** ; l'initiation islamique, les activités et sorties, le retrait par les personnes autorisées et l'acceptation du règlement intérieur sont perdus.

Chaque document porte pourtant une version explicite — « MAJ juin 2026 » figure au pied de chaque page. Un consentement doit pointer la version acceptée, sinon il n'est pas opposable.

Le module `consentements` existant sait déjà accorder, révoquer et supprimer la photo à la révocation. Il faut en généraliser le principe.

## ✅ Critères d'acceptation

### Scénario 1 : Sept consentements indépendants

```gherkin
Given un dossier signé
When les consentements sont enregistrés
Then chaque autorisation existe séparément : droit à l'image, initiation religieuse, activités et sorties, retrait par tiers, soins d'urgence, administration de Doliprane, règlement intérieur
And chacune porte sa propre valeur, sa date et son signataire
```

### Scénario 2 : Version du document acceptée

```gherkin
Given un règlement intérieur en version juin 2026
When un parent l'accepte
Then le consentement référence cette version précise
And une mise à jour ultérieure du règlement ne modifie pas rétroactivement ce qui a été accepté
```

### Scénario 3 : Retrait indépendant

```gherkin
Given un parent ayant accordé le droit à l'image et l'autorisation de sorties
When il retire le seul droit à l'image
Then l'autorisation de sorties reste active
And la photo de l'élève est supprimée immédiatement
And la date et le motif du retrait sont conservés
```

### Scénario 4 : Historique probant

```gherkin
Given un consentement accordé puis retiré puis à nouveau accordé
When l'historique est consulté
Then les trois événements sont conservés avec leur horodatage et leur signataire
And aucun n'est écrasé
```

### Scénario 5 : Refus explicite distinct de l'absence de réponse

```gherkin
Given un parent qui refuse l'initiation islamique
When le consentement est enregistré
Then le refus est stocké comme une décision explicite
And il se distingue d'une absence de réponse
```

### Scénario 6 : Consommation par les autres modules

```gherkin
Given un élève sans consentement actif au droit à l'image
When la galerie ou le journal de vie tentent de publier une photo de cet élève
Then la publication est empêchée
```

## 🔗 Dépendances

- [x] US-INS-05 (dossier)
- [x] Module `consentements` existant (à généraliser)
- [ ] Modules consommateurs : `galerie`, `journal de vie`, `portfolio`

## 🛠️ Notes techniques

- Nouvelle collection `consentements` : `ecoleId`, `eleveId`, `dossierId`, `type`, `accord`, `documentVersion`, `signataireResponsableId`, `dateSignature`, `preuve`, `dateRetrait`, `motifRetrait`.
- Nouvelle collection `documents_ecole` : règlement intérieur, dossier d'information, grille tarifaire, liste du trousseau — `code`, `version`, `dateMAJ`, `minioPath`, `actif`.
- Le seuil de 38,5 °C est stocké **avec** le consentement `ADMINISTRATION_DOLIPRANE`, pas en constante de code.
- Migration : `Eleve.consentementImage` → un consentement de type `DROIT_IMAGE`, en conservant `dateSignature` et `dateRetrait`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Conformité | Preuve du consentement **et** du retrait conservées (dossier ARTCI) |
| Sécurité | Retrait aussi simple que l'octroi ; effet immédiat |
| Traçabilité | Historique non destructif |

## 🧪 Plan de tests

- [x] Tests unitaires : octroi, retrait, ré-octroi, refus explicite (`registre-consentements.service.spec.ts`, 33 tests ; contrôleur, 7 tests)
- [x] Test de versionnement contre une vraie base : une nouvelle version du règlement n'altère pas les consentements passés
- [x] Test de propagation : suppression de la photo au retrait du droit à l'image, y compris si MinIO est indisponible
- [x] Test de consommation : galerie et journal de vie refusent la publication sans droit à l'image actif
- [ ] Migration `consentementImage` sur jeu de données réel — script écrit, **jamais exécuté**

## 📌 Notes

Pièce maîtresse du dossier ARTCI côté vitrine « privacy by design » (cf. [[artci-conformite-strategie]], [[mena-artci-positionnement]]).

### Livré le 2026-08-16

- **Collection `consentements`** : un document par couple (élève, type), avec un `historique[]` empilé en `$push`. L'état courant se lit sans agrégation — les modules consommateurs l'interrogent à chaque publication — et rien n'est jamais écrasé.
- **Pas d'état `REFUSEE` ni `RETIREE` séparé du reste** : `accord` + `dateRetrait` suffisent, et une fonction pure unique (`consentementActif`) porte la définition. La dupliquer dans chaque module aurait suffi à ce qu'un seul oubli du `dateRetrait` republie la photo d'un enfant dont la famille a retiré son accord.
- **Trois états distincts, pas deux** : `REFUSE` (décision), `RETIRE` (accord révoqué) et `NON_RENSEIGNE` (aucune réponse). Une autorisation vide dans le dossier ne crée AUCUNE ligne : prêter au parent un refus qu'il n'a pas formulé serait aussi faux que lui prêter un accord.
- **Collection `documents_ecole`** : versions du règlement intérieur, du dossier d'information, de la grille tarifaire et du trousseau. La version est **copiée** dans le consentement à la signature — c'est cette copie qui le rend non rétroactif. Publier une nouvelle version désactive l'ancienne sans la supprimer : des consentements passés la référencent.
- **Seuil de Doliprane porté par le consentement** (`parametres.seuilTemperature`), plus en constante de code. Borné entre 37 °C et 41 °C côté DTO.
- **`Eleve.consentementImage` devient une PROJECTION** du consentement `DROIT_IMAGE`, entretenue par le registre — même principe que la projection calendrier → événements (ADR-013). Une dizaine de lectures existantes en dépendent (pilotage national, tableau d'administration, export RGPD, purge, dépôt de photo) : les réécrire aurait élargi la surface de régression bien au-delà de cette story.
- **Barrière de publication** branchée sur la galerie (photo nominative) et le journal de vie (image ou vidéo). Le contrôle précède le téléversement : sinon l'image resterait sur le serveur d'objets malgré le refus. Un texte ou un PDF de bilan n'est pas concerné.
- **Historique anonymisé côté famille** : le parent voit quoi et quand, jamais l'adresse professionnelle de l'agent qui a agi.

### ⚠️ Prérequis de déploiement — ordre impératif

`scripts/migrate-consentements-registre.ts` doit être joué **AVANT** la mise en service du code.

La galerie et le journal de vie interrogent désormais le registre avant toute publication et refusent en son absence (fail-closed). Sans la migration, **tous les élèves dont la famille avait pourtant consenti se verraient refuser la publication** : leur accord ne vit que dans `Eleve.consentementImage`.

Le script est idempotent et ne réécrit jamais un consentement déjà présent — l'écraser détruirait un historique postérieur.

### Changement de comportement assumé

La route historique `POST /consentements` ne refuse plus un second enregistrement quand un consentement actif existe. Ce garde-fou était incorrect dans le cas général : re-signer une **nouvelle version** du règlement intérieur est précisément ce qu'on attend d'une famille. L'historique conserve chaque signature.

### Reste ouvert

- **Migration non exécutée** — voir ci-dessus.
- **`SOINS_URGENCE` n'est jamais instancié depuis un dossier** : le formulaire papier le fait signer, mais aucun champ du DTO de dépôt ne le porte. Il reste `NON_RENSEIGNE` jusqu'à saisie manuelle. À ajouter au formulaire.
- **Écran de gestion des versions de documents** : l'API existe (`GET`/`POST /registre-consentements/documents`), l'écran directrice n'a pas été fait.
- **Performance de l'écran `/consentements`** : il charge tous les élèves puis une requête de consentement par enfant (N+1 préexistant). Les sept autorisations ne sont chargées qu'à l'ouverture d'un enfant pour ne pas aggraver le problème, mais l'écran reste inadapté à une école de 200 élèves.

---

## ⚠️ Mise à jour du 2026-08-18 — la source de recueil a changé

Le mécanisme décrit ici (registre versionné, consentement horodaté, refus
conservé comme décision) **fonctionne toujours et n'est pas remis en cause**.
Ce qui change, c'est ce qui l'alimente.

La fiche en ligne ne collecte plus les consentements : ils se recueillent à
l'**entretien de présentation de l'enfant**, en présence de la famille
(cf. [US-INS-19](US-INS-19-fiche-allegee-entretien.md)). Trois conséquences :

- un dossier déposé **sans entretien mené** n'alimente aucune ligne de
  registre — et l'inscription est bloquée pour cette raison précise ;
- il n'y a plus de « non renseigné » : chaque case est cochée ou refusée
  devant la famille, donc le registre porte la décision dans les deux sens ;
- le signataire est désormais le **parent présent à l'entretien**, et non
  plus le premier responsable listé au dossier.

Le pré-cochage du droit à l'image, signalé ici comme risque ARTCI, a disparu
avec la section : le volet entretien part de toutes cases décochées.
