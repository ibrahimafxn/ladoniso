---
id: US-INS-17
titre: Garde de complétude à l'inscription, avec dérogation tracée
epic: EPIC-INS
priorité: Haute
points: 3
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-17
updated: 2026-08-17
---

# [US-INS-17] Garde de complétude à l'inscription

## 📝 Story

**En tant que** directrice
**Je veux** être arrêtée si j'inscris un enfant dont une pièce obligatoire n'est pas validée
**Afin de** ne pas découvrir en cours d'année qu'un dossier est incomplet — sans pour autant être bloquée quand la situation le justifie

## 🎯 Contexte & valeur

L'alignement automatique de l'état sur les pièces (`PiecesService.resynchroniserDossier`) ne redescend un dossier en `PIECES_MANQUANTES` **que** s'il est `SOUMIS` ou `EN_INSTRUCTION`.

Une pièce refusée **après** l'acceptation ne faisait donc plus rien bouger : le dossier restait `ACCEPTE_SOUS_RESERVE_PAIEMENT`, et l'inscription ne revérifiait pas la complétude. L'enfant entrait en classe avec un extrait de naissance refusé.

La dérogation n'est pas un confort : elle est **nécessaire**. Le statut `REPORTEE`, seule échappatoire existante, n'est jamais posé à la main — il est appliqué automatiquement à la génération du référentiel, pour une pièce déjà fournie l'année précédente. Sans dérogation explicite, un enfant dont l'acte d'état civil est en cours de réédition à la mairie deviendrait **inscriptible nulle part**.

## ✅ Critères d'acceptation

### Scénario 1 : Refus par défaut, avant toute écriture

```gherkin
Given un dossier accepté dont une pièce obligatoire n'est pas validée
When la direction tente de l'inscrire
Then l'inscription est refusée en nommant les pièces manquantes
And aucun élève n'est créé
And le dossier reste ACCEPTE_SOUS_RESERVE_PAIEMENT
```

### Scénario 2 : Le cas que la garde vient fermer

```gherkin
Given un dossier accepté alors qu'il était complet
When une pièce est refusée APRÈS l'acceptation
Then l'état d'admission ne bouge pas — la décision d'admettre tient
But l'inscription est refusée
```

### Scénario 3 : Dérogation explicite et tracée

```gherkin
Given un dossier incomplet que la direction choisit d'inscrire malgré tout
When elle confirme la dérogation
Then l'enfant est inscrit et affecté
And l'historique porte « Dérogation : inscrit malgré N pièce(s) manquante(s) — … » à son nom
And une correction de classe simultanée est consignée en plus, sans effacer la dérogation
```

### Scénario 4 : Dossiers antérieurs au suivi documentaire

```gherkin
Given un dossier sans aucune pièce attendue
When la direction l'inscrit
Then l'inscription passe sans dérogation
And l'historique ne mentionne aucun écart
```

## 🖼️ Parcours écran

Le serveur renvoie un corps structuré `{ code: 'DOSSIER_INCOMPLET', manquantes, message }` — l'écran doit reconnaître **ce** refus-là pour proposer la dérogation, sans dépendre d'une phrase qu'une reformulation casserait.

La direction voit alors un panneau listant les pièces, avec deux issues : **« Réclamer les pièces »** (rien n'est envoyé) ou **« Inscrire malgré tout »**, qui prévient que l'écart sera inscrit à son nom. Les autres refus métier (classe pleine, aucune classe du niveau) restent de simples messages.

## 🔗 Dépendances

- [x] US-INS-09 — référentiel de pièces et complétude
- [ ] Marquage manuel d'une pièce en « reportée » : le jour où il existera, la dérogation deviendra l'exception de l'exception

## 🛠️ Notes techniques

- Nouvelle méthode publique `PiecesService.completude(dossierId)` — distincte de `resynchroniserDossier` qui *change* l'état : l'inscription doit constater sans déplacer un dossier en cours d'instruction.
- Garde placée **avant** la résolution de classe et la création de l'élève : un refus ne laisse ni élève fantôme ni place consommée.
- Drapeau `forcerDossierIncomplet` sur `InscrireDossierDto`.
- Un dossier sans aucune pièce est réputé complet — les bloquer rendrait ininscriptibles tous les dossiers antérieurs à la fonctionnalité.

## 🧪 Plan de tests

- [x] Intégration : refus sur pièce manquante, sans effet de bord
- [x] Intégration : pièce refusée après acceptation
- [x] Intégration : message nommant les pièces
- [x] Intégration : dérogation tracée dans l'historique
- [x] Intégration : correction de classe et dérogation consignées ensemble
- [x] Intégration : pas de dérogation inventée sur un dossier complet
- [x] Intégration : dossier sans pièce laissé passer
- [x] Front : panneau de dérogation, second geste obligatoire, autres refus en message

## 📌 Notes

L'ajout de cette garde a fait **échouer 12 tests existants** qui inscrivaient sans jamais valider de pièce — la meilleure preuve qu'elle mord. Ils ont été mis à niveau en validant les pièces avant d'inscrire, via un helper partagé, plutôt qu'en leur passant la dérogation : ils continuent d'exercer le chemin nominal.
