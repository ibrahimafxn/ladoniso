---
id: US-INS-15
titre: Ouverture de l'accès famille à l'inscription (comptes parents et rattachement)
epic: EPIC-INS
priorité: Critique
points: 8
statut: Fait
sprint: —
persona: PERSONA-03
created: 2026-08-17
updated: 2026-08-17
---

# [US-INS-15] Ouverture de l'accès famille à l'inscription

## 📝 Story

**En tant que** parent d'un enfant admis
**Je veux** disposer d'un accès à l'ENT dès l'inscription prononcée
**Afin de** voir mon enfant, son bulletin et sa cantine sans dépendre d'une manipulation manuelle de la direction

## 🎯 Contexte & valeur

L'inscription effective créait la fiche élève, l'affectait à une classe et enregistrait les consentements — **et s'arrêtait là**. Les parents n'existaient que comme *données*, dans `responsablesLegaux`, ce qui n'est pas un compte.

Or tout le cloisonnement famille repose sur `eleve.parentIds` (`eleve-access.service.ts`). Une recherche sur l'ensemble du serveur a montré qu'**aucun code n'écrivait ce champ** : le seul endroit où il apparaissait en écriture était la route générique de mise à jour d'élève, qui l'interdit d'ailleurs aux enseignants.

Conséquence : une famille admise n'avait ni identifiant, ni enfant visible, ni bulletin, ni cantine, ni galerie. L'inscription administrative était faite, l'entrée dans l'ENT ne l'était pas. C'était le premier des deux trous bloquants de l'audit du 2026-08-17.

## ✅ Critères d'acceptation

### Scénario 1 : Un compte par responsable porteur d'une adresse

```gherkin
Given un dossier accepté dont les deux parents ont une adresse e-mail distincte
When la direction prononce l'inscription
Then un compte de rôle PARENT est ouvert pour chacun, rattaché à l'école
And chaque compte porte `mustChangePassword` à vrai
And `eleve.parentIds` contient les deux identifiants
And la réponse rend les identifiants et le mot de passe temporaire de chacun
```

### Scénario 2 : Le cadet ne duplique pas le compte de la fratrie

```gherkin
Given un parent dont l'aîné est déjà inscrit
When son second enfant est inscrit à son tour
Then le compte existant est RATTACHÉ, pas dupliqué
And son mot de passe est inchangé
And le parent voit désormais ses deux enfants
```

### Scénario 3 : Une adresse d'un autre établissement n'est jamais détournée

```gherkin
Given une adresse déjà utilisée par un compte d'une AUTRE école
When l'inscription est prononcée
Then ce compte n'est ni modifié, ni rattaché à l'élève
And le verdict IGNORE est rendu avec un motif explicite
```

### Scénario 4 : Une famille sans adresse reste inscriptible

```gherkin
Given un dossier dont aucun responsable n'a d'adresse e-mail
When la direction prononce l'inscription
Then l'enfant est inscrit et affecté normalement
And l'écran signale que l'accès reste à ouvrir à la main
```

## 🔗 Dépendances

- [x] US-INS-05 — machine à états du dossier
- [x] ADR-019 — pas de compte au dépôt, compte à l'admission
- [ ] Réinitialisation de mot de passe en libre-service (le mot de passe temporaire n'est affiché qu'une fois)

## 🛠️ Notes techniques

- Service : `backend/src/inscriptions/comptes-parents.service.ts`
- Appelé depuis `DossiersService.inscrireDepuisDossier`, après création de l'élève et avant la bascule du dossier.
- Rattachement par `$addToSet` : réinscrire un enfant ou inscrire un cadet n'empile pas deux fois le même parent.
- Ajout du rôle par `updateOne` et non `save()` : un compte hérité auquel il manquerait un champ requis ferait échouer la validation du document entier pour un simple ajout de rôle.
- Mot de passe temporaire : 12 caractères, alphabets **sans caractère ambigu** (`0`/`O`, `1`/`l`/`I` exclus) — il est dicté au téléphone. Conforme à `strong-password.validator.ts`.
- Le service **ne lève jamais** : une inscription ayant déjà consommé une place ne peut pas échouer sur un incident de compte. Chaque responsable rend son propre verdict (`CREE` / `RATTACHE` / `IGNORE`).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Mot de passe jamais stocké en clair ; transmis une seule fois dans la réponse HTTP authentifiée |
| Cloisonnement | Un compte d'une autre école n'est jamais touché ni rattaché |
| Robustesse | Course de fratrie absorbée par l'index unique sur l'e-mail |
| Accessibilité | Mot de passe lisible et dictable (police mono, espacement, sélection d'un geste) |

## 🧪 Plan de tests

- [x] Intégration MongoDB : compte ouvert et `parentIds` écrit
- [x] Intégration : mot de passe absent du document stocké
- [x] Intégration : fratrie rattachée sans nouveau mot de passe, parent voyant ses deux enfants
- [x] Intégration : compte d'une autre école laissé intact
- [x] Intégration : inscription réussie sans adresse
- [x] Intégration : une seule création quand les deux parents partagent une adresse (casse ignorée)
- [x] Front : affichage des identifiants, panneau non refermable par accident

## 📌 Notes

**Arbitrage assumé.** L'adresse vient du dossier, donc du portail **public**. Un compte existant de la même école est rattaché et, s'il appartient au personnel, gagne le rôle PARENT — cas légitime de l'enseignante dont l'enfant est scolarisé sur place. Le risque est gaté par la validation humaine sur pièces justificatives ; un compte d'une autre école n'est jamais touché. À revoir si le volume de dépôts frauduleux le justifie.
