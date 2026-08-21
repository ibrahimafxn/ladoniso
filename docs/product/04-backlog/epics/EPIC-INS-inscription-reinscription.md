---
id: EPIC-INS
titre: Inscription & réinscription — dossier de scolarité complet
priorité: Critique
statut: En cours
owner: PO Doniso
date_creation: 2026-08-15
date_cible: —
stories_count: 21
points_total: 171
---

# 📋 [EPIC-INS] Inscription & réinscription — dossier de scolarité complet

## Description

La directrice de Ladonisô gère aujourd'hui sur papier six dossiers distincts (inscription et réinscription × crèche et maternelle-élémentaire, plus le règlement intérieur et la grille tarifaire). Le module `inscriptions` ne couvre qu'une fraction de ce périmètre : il ne connaît que la **réinscription**, stocke le dossier dans un blob chiffré opaque, et **perd 24 des champs saisis** au moment de la validation — dont deux informations de sécurité de l'enfant. Cet épic couvre le dossier de scolarité de bout en bout : demande, pièces justificatives, fiches vivantes, consentements versionnés, engagement financier et génération automatique de l'échéancier.

Source : `docs/Bintou/` — 6 PDF, mise à jour juin 2026, transmis par la directrice.

## Personas impactés

- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md) — instruit les dossiers, relance les pièces manquantes, arbitre les places
- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md) — dépose la demande, suit son avancement, signe les consentements
- [PERSONA-04 ATSEM](../../03-personas-parcours/personas/PERSONA-04-atsem.md) — consomme la fiche d'habitudes crèche au quotidien
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md) — consomme les attentes/objectifs et la fiche médicale

## Objectifs métier

- Ramener à **0** le nombre de champs saisis par le parent et non exploitables par l'équipe (aujourd'hui : 24).
- Permettre la **première inscription** en ligne, aujourd'hui impossible (le module ne gère que la réinscription).
- Donner à la directrice une **vue de complétude des dossiers** : quelles pièces manquent, pour quel enfant, depuis combien de jours.
- Supprimer la ressaisie manuelle des montants : un dossier validé **génère son échéancier** dans le module `frais`.
- Rendre chaque consentement **traçable, versionné et révocable** indépendamment — exigence du dossier ARTCI.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Champs collectés non persistés | 0 | Revue de `buildElevePatchDepuisReinscription` + grep DTO |
| Dossiers incomplets détectés automatiquement | 100 % | Écran de complétude, statut `PIECES_MANQUANTES` |
| Lignes de frais saisies à la main après validation | 0 | Origine `dossierId` sur `Frais` |
| Écart entre montant facturé et grille tarifaire | 0 FCFA | Contrôle d'intégrité `frais` |
| Délai d'instruction d'un dossier complet | < 5 min | Horodatage `historique[]` |
| Dossiers de réinscription déposés avec impayé de l'année N-1 | 0 | Contrôle `soldeAnneePrecedente` |

## Stories

### Lot 1 — Colmatage (aucun arbitrage requis, livrable immédiatement)

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-INS-01](../user-stories/US-INS-01-persister-champs-perdus-dossier.md) | Persister les champs du dossier aujourd'hui perdus | 🔴 Critique | 8 | Fait |
| [US-INS-02](../user-stories/US-INS-02-fiche-medicale-complete.md) | Fiche médicale complète (vaccinations, Doliprane, assurance) | 🔴 Critique | 5 | Fait |
| [US-INS-03](../user-stories/US-INS-03-validation-serveur-niveau-annee-naissance.md) | Validation serveur du niveau maternelle-élémentaire | 🔴 Critique | 3 | Fait |
| [US-INS-04](../user-stories/US-INS-04-annee-scolaire-hors-code.md) | Sortir l'année scolaire et les catégories du code | 🟠 Haute | 5 | Fait |

### Lot 2 — Le dossier de scolarité

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-INS-05](../user-stories/US-INS-05-dossier-scolarite-machine-etats.md) | `DossierScolarite` : deux types d'entrée, machine à états | 🔴 Critique | 13 | Fait partiel (rang liste d'attente, écran directrice) |
| [US-INS-06](../user-stories/US-INS-06-chiffrement-au-champ.md) | Chiffrement au champ et minimisation de l'exposition | 🔴 Critique | 8 | Fait partiel (journal des accès, effacement ciblé) |
| [US-INS-07](../user-stories/US-INS-07-resolution-eleve-par-jeton.md) | Résolution de l'élève par jeton (fin du rapprochement par nom) | 🔴 Critique | 5 | Fait partiel (ancien chemin encore en service) |
| [US-INS-08](../user-stories/US-INS-08-numero-dossier-suivi-parent.md) | Numéro de dossier, idempotence et suivi parent | 🟠 Haute | 8 | Fait partiel (notification, quota, écran parent) |

### Lot 3 — Pièces, consentements et fiches vivantes

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-INS-09](../user-stories/US-INS-09-pieces-justificatives.md) | Pièces justificatives : référentiel, dépôt, complétude, relances | 🔴 Critique | 13 | Fait partiel (envoi des relances à brancher) |
| [US-INS-10](../user-stories/US-INS-10-consentements-versionnes.md) | Consentements versionnés et documents de l'école | 🔴 Critique | 8 | Fait — recueil déplacé vers l'entretien (US-INS-19), migration à jouer |
| [US-INS-13](../user-stories/US-INS-13-fiche-habitudes-creche.md) | Fiche d'habitudes crèche, vivante | 🟠 Haute | 8 | À démarrer |
| [US-INS-14](../user-stories/US-INS-14-periode-adaptation.md) | Période d'adaptation crèche/maternelle | 🟡 Moyenne | 3 | À démarrer |

### Lot 4 — Grille tarifaire et échéancier

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-INS-11](../user-stories/US-INS-11-grille-tarifaire-foyers.md) | Grille tarifaire versionnée et foyers (remise fratrie) | 🔴 Critique | 13 | À démarrer (débloqué le 2026-08-15) |
| [US-INS-12](../user-stories/US-INS-12-engagement-financier-echeancier.md) | Engagement financier → génération de l'échéancier | 🔴 Critique | 13 | À démarrer (débloqué le 2026-08-15) |

### Lot 5 — Accès et information de la famille

Lot ouvert le 2026-08-17 à la suite de l'audit de bout en bout de la chaîne
(dépôt → instruction → inscription → affectation). Le noyau s'est révélé sain ;
la chaîne s'interrompait au moment où la famille aurait dû en bénéficier.

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-INS-15](../user-stories/US-INS-15-ouverture-acces-famille.md) | Ouverture de l'accès famille à l'inscription (comptes, `parentIds`) | 🔴 Critique | 8 | Fait |
| [US-INS-16](../user-stories/US-INS-16-information-famille-etapes.md) | Information de la famille à chaque étape, et trace opposable | 🔴 Critique | 13 | Fait (canal e-mail ; SMS à brancher) |
| [US-INS-17](../user-stories/US-INS-17-garde-completude-inscription.md) | Garde de complétude à l'inscription, avec dérogation tracée | 🟠 Haute | 3 | Fait |
| [US-INS-18](../user-stories/US-INS-18-ecran-unique-instruction.md) | Écran unique d'instruction — liste et tableau | 🟠 Haute | 8 | Fait |
| [US-INS-19](../user-stories/US-INS-19-fiche-allegee-entretien.md) | Fiche allégée et entretien de présentation | 🔴 Critique | 8 | Fait |
| [US-INS-20](../user-stories/US-INS-20-completude-dossier-page-instruction.md) | Complétude du dossier — page d'instruction et progression chiffrée | 🟠 Haute | 13 | Fait |
| [US-INS-21](../user-stories/US-INS-21-typage-saisies-inscription.md) | Typage des saisies d'inscription — contrôles de fond | 🟠 Haute | 5 | Fait |

**Reste ouvert après ce lot** — le paiement : `ACCEPTE_SOUS_RESERVE_PAIEMENT`
ne contrôle aucun versement et ne crée aucun échéancier. Soit l'état contrôle
un premier paiement (US-INS-12), soit il est renommé pour ne plus promettre ce
qu'il ne tient pas. Décision produit à rendre.

**Bloquant d'exploitation** — `SMTP_USER`/`SMTP_PASS` sont des valeurs
factices, `SMS_ENABLED=false` et `REDIS_ENABLED=false`. Le code du lot 5 est
livré et testé, mais aucun message ne partira tant que l'infrastructure
d'envoi ne sera pas configurée.

## ⚖️ Arbitrages de la direction — rendus le 2026-08-15

Ces sept points étaient des **contradictions internes aux documents transmis**. Aucun ne pouvait être tranché depuis le code : chacun change un montant ou une règle opposable. **Tous sont désormais arbitrés** ; le lot 4 est débloqué.

| # | Point | Ce que disaient les documents | ✅ Décision |
|---|-------|-------------------------------|-------------|
| 1 | Dates des échéances trimestrielles | L'engagement financier annonce 5 sept / 5 déc / 5 mars ; la grille annonce T2 avant le 5 janvier et T3 avant le 5 avril | **L'engagement financier fait foi** : 5 septembre, 5 décembre, 5 mars. Les dates de la grille sont caduques et à corriger sur le document. |
| 2 | Le CM2 | Proposé sur les deux formulaires (« CM2 · 2016 ») mais la grille ne tarife que « CP au CM1 » | **Le CM2 existe, au tarif élémentaire** (droits d'entrée 180 000 / 200 000, scolarité identique au CP→CM1). Le libellé « CP au CM1 » de la grille est à corriger en « CP au CM2 ». |
| 3 | Formule bébé sur les dossiers maternelle-élémentaire | « Journée complète sans cantine bébé de 2 à 12 mois » figure sur l'engagement financier M/E | **Report de la trame crèche, à supprimer.** La formule n'existe pas en maternelle-élémentaire et n'a donc pas à être tarifée. |
| 4 | Tranches d'âge des formules crèche | Grille : « bébé −12 mois sans cantine » et « bébé +6 mois avec cantine » se chevauchent entre 6 et 12 mois ; le formulaire dit « moins d'1 an », le règlement « de 2 à 12 mois » | **En dessous de 12 mois : journée complète sans cantine** (70 000 F/mois). La formule avec cantine s'applique à partir de 12 mois — le libellé « +6 mois » de la grille est donc trompeur et à corriger. |
| 5 | Remise fratrie | « −5 000 F sur les paiements mensuels » à partir de 2 enfants | **Par enfant, sur chaque échéance.** −5 000 par mensualité, −10 000 par trimestre, −20 000 sur l'annuel, pour chacun des enfants inscrits dès le 2ᵉ. |
| 6 | Demi-journée | Crèche 7h30–12h00 ; maternelle-élémentaire 7h30–12h30 | **Les deux horaires sont confirmés.** Trois catégories tarifaires et calendaires, pas deux. |
| 7 | Redoublement en maternelle-élémentaire | Tolérance de 12 mois codée pour la crèche, rien pour PS→CM2 | **Tolérance de 2 ans** en maternelle-élémentaire (un élève peut y avoir redoublé deux fois). La marge crèche reste à 12 mois. |

### Conséquence à porter à la connaissance de la direction

L'arbitrage n°5 (remise à chaque échéance) rend le **paiement mensuel plus avantageux que l'annuel** sur la remise fratrie : 45 000 F par enfant et par an en mensuel, contre 20 000 F en annuel. Cela inverse la logique du reste de la grille, qui récompense le paiement anticipé. La règle est appliquée telle qu'arbitrée ; un rééquilibrage des montants relève d'une décision commerciale ultérieure.

### Corrections à apporter aux documents papier

Les arbitrages 1, 2 et 4 révèlent trois erreurs dans les documents remis aux familles, à corriger avant la prochaine campagne : dates des trimestres 2 et 3 sur la grille, mention « CP au CM1 », et libellé « bébé +6 mois avec cantine ».

## 📐 Règles de gestion issues de la grille tarifaire

Vérifiées arithmétiquement à partir de `docs/Bintou/GRILLE TARRIFAIRE…pdf`. Voir [RG-INS](../../02-expression-besoin/REGLES_DE_GESTION.md) pour la formalisation.

**Droits d'entrée** (inscription/réinscription + fournitures, fêtes, tenues) — l'écart 1<sup>re</sup> inscription / réinscription est de +20 000 FCFA à tous les niveaux :

| Catégorie | Réinscription | 1<sup>re</sup> inscription |
|-----------|--------------:|---------------------------:|
| Crèche NIDO | 80 000 | 100 000 |
| Crèche TPS | 100 000 | 120 000 |
| Maternelle PS·MS·GS | 100 000 | 120 000 |
| Élémentaire CP→CM1 | 180 000 | 200 000 |

**Scolarité** — 6 couples catégorie × formule. Le mois de juin est réglé à l'inscription uniquement pour le plan mensuel, avec abattement ; en trimestriel et en annuel, il est inclus dans T3 ou dans l'annuel :

| Catégorie · formule | Mensuel | Juin | T1 | T2 | T3 | Annuel | Calendrier |
|---------------------|--------:|-----:|---:|---:|---:|-------:|------------|
| Crèche −12 mois sans cantine | 70 000 | 70 000 | 275 000 | 205 000 | 205 000 | 670 000 | sept→juin (10 mois, T1 = 4 mois) |
| Crèche +6 mois avec cantine | 85 000 | 85 000 | 335 000 | 250 000 | 250 000 | 820 000 | sept→juin (10 mois, T1 = 4 mois) |
| Maternelle demi-journée | 78 000 | 76 000 | 230 000 | 230 000 | 225 000 | 670 000 | oct→juin (9 mois) |
| Maternelle journée complète | 95 000 | 90 000 | 280 000 | 280 000 | 275 000 | 820 000 | oct→juin (9 mois) |
| Élémentaire demi-journée | 89 000 | 88 000 | 265 000 | 265 000 | 260 000 | 770 000 | oct→juin (9 mois) |
| Élémentaire journée complète | 117 000 | 112 000 | 345 000 | 345 000 | 345 000 | 1 020 000 | oct→juin (9 mois) |

**Constat déterminant pour la conception** : les remises trimestrielles varient de 10 000 à 15 000 FCFA et les remises annuelles de 28 000 à 30 000 FCFA, **sans logique dérivable**. Les montants sont *posés* par l'école, pas calculés. Le modèle doit donc **stocker un tableau d'échéances explicites**, jamais coder une formule. Cf. [ADR-018](../../06-conception/adr/ADR-018-dossier-scolarite.md).

**Règles annexes** :

- Remise fratrie dès 2 enfants, **par enfant et sur chaque échéance** (arbitrage n°5) : −5 000 par mensualité, −10 000 par trimestre, −20 000 sur l'annuel.
- Échéance mensuelle : avant le 5 du mois courant. **Trimestres : 5 septembre, 5 décembre, 5 mars** (arbitrage n°1). Annuel : au plus tard le 5 du mois de la rentrée.
- Le CM2 est tarifé comme l'élémentaire (arbitrage n°2). La formule « journée complète sans cantine » n'existe qu'en crèche, en dessous de 12 mois (arbitrages n°3 et n°4).
- Pénalité de récupération tardive : au-delà de 17h30 et de 20 minutes non signalées, 5 000 FCFA.
- Les frais d'inscription ne sont pas remboursables ; la scolarité est due même en cas d'absence.
- L'année scolaire en cours doit être **entièrement soldée avant la réinscription**.
- Moyens de règlement : espèces, Orange Money (frais de retrait à la charge du parent, reçu à transmettre), chèque à l'ordre d'ECOLE LADONISO WITUADES, virement AFG (ML089 / 010 / 3801085528001 / 09).

## ⚠️ Deux systèmes coexistent — bascule non faite

Le lot 2 a livré un chemin complet (`/dossiers-public` + `/dossiers`), mais **l'ancien reste celui qui sert** : le formulaire appelle toujours `POST /reinscriptions-public/:slug`, qui écrit dans `reinscriptions` avec le blob chiffré et rapproche l'élève **par correspondance de nom**.

Tant que la bascule n'est pas faite, le lot 2 ne protège rien en production. Séquence à respecter :

| # | Étape | État | Pourquoi cet ordre |
|---|-------|------|--------------------|
| 1 | Ouvrir une campagne | ⏳ acte de la direction — **écran livré** (`/dossiers`) | Sans campagne ouverte, la nouvelle route refuse tout dépôt — **et le formulaire affiche « les inscriptions ne sont pas ouvertes »** |
| 2 | Générer et remettre les jetons | ⏳ acte de la direction — **écran livré** (`/dossiers`) | Une réinscription sans jeton est refusée. Les codes ne s'affichent qu'une fois : la base n'en garde que l'empreinte |
| 3 | Faire porter au formulaire `typeDemande`, `jeton`, `idempotencyKey` | ✅ fait le 2026-08-15 | Le formulaire interroge `GET /dossiers-public/:slug/campagne`, propose le type d'entrée, exige le jeton en réinscription et affiche le numéro de dossier |
| 4 | Jouer la migration (`--dry-run` puis réel) | ⏳ non joué | Elle repositionne aussi les compteurs de numérotation |
| 5 | Retirer l'ancienne route et `resolveEleveDuDossier` | ⏳ à faire | Seulement une fois les 4 étapes validées |

⚠️ **Depuis l'étape 3, le portail public dépend d'une campagne ouverte.** Tant que l'étape 1 n'est pas faite, le formulaire refuse tout dépôt — c'est volontaire (aucun dossier orphelin), mais cela signifie que la bascule doit être terminée, pas laissée à mi-chemin.

## Dépendances

- **Internes** : `eleves` (fiche élève, `EleveAccessService`), `frais` + `paiements` (échéancier, recouvrement), `sections` (capacité, affectation), `schools` (années scolaires, slug), `upload` (MinIO, pièces justificatives), `crypto` (chiffrement au champ), `pointage` (pénalité de retard), `famille` (comptes parents ↔ foyers).
- **Décision d'architecture** : [ADR-018](../../06-conception/adr/ADR-018-dossier-scolarite.md).
- **Externes** : arbitrages de la directrice sur les 7 points ci-dessus — **tous rendus le 2026-08-15**, le lot 4 n'est plus bloqué.

## Risques

- **Migration de `reinscriptions`** : les dossiers existants sont dans un blob chiffré unique. La bascule vers des blocs structurés impose un script de migration déchiffrant/reventilant, à jouer avec sauvegarde préalable et mode dry-run.
- **Cloisonnement multi-tenant** : cinq nouvelles collections clés par `ecoleId`, plus des routes indexées par identifiant de ressource. Le `TenantGuard` ne voit que le `ecoleId` explicite — toute route en `:id` doit passer par une primitive d'assertion (cf. [[tenantguard-angle-mort-id]], [[cloisonnement-primitives-scope]]).
- **Route publique** : le dépôt de dossier est non authentifié. Sans campagne, idempotence ni limitation de débit, elle est exposée au remplissage massif (US-INS-08).
- **Données de santé** : la fiche médicale concentre des données sensibles au sens ARTCI. Chiffrement au champ obligatoire, minimisation de l'exposition à l'écran d'instruction, et durée de conservation à statuer avec le DPO.
- **Régression tarifaire** : une grille modifiée en cours d'année ne doit jamais réécrire un engagement déjà signé — d'où l'échéancier figé au moment de la signature.

## Notes

Épic créé le 2026-08-15 à partir de l'analyse des six documents transmis par la directrice (`docs/Bintou/`). Le lot 1 corrige des pertes de données **déjà en production** et ne dépend d'aucun arbitrage : il a été implémenté dans la foulée de la création de l'épic.

Le protocole de clôture d'année (`clotureAnnee`), l'affectation (`inscrire`, `changerSection`) et la mécanique de recouvrement de `frais`/`paiements` sont conservés en l'état — le nouveau modèle s'y branche plutôt que de les réécrire.
