# Fiche d'initialisation — Mise en route d'un établissement sur Donisô

> **Version :** 2025-2026
> **Destinataires :** Directeurs et Administrateurs d'un nouvel établissement
> **Objet :** Étapes successives pour configurer l'environnement complet de l'application, de l'activation du compte jusqu'à l'ouverture aux familles.
> **Document complémentaire :** [`Guide_Directeur_LadoniSo.md`](Guide_Directeur_LadoniSo.md) — manuel d'utilisation au quotidien.

---

## Comment utiliser cette fiche

La mise en route se fait **dans l'ordre** : chaque phase dépend de la précédente. Une section (classe) ne peut pas exister sans l'établissement ; un élève ne peut pas être inscrit sans section ; un enseignant ne peut être affecté que s'il a un compte.

Suivez les phases **1 → 12**. La [checklist récapitulative](#checklist-récapitulative) en fin de document permet de cocher l'avancement.

| Phase | Objet | Bloquant pour |
|-------|-------|---------------|
| 1 | Activation du compte | Tout le reste |
| 2 | Identité de l'établissement | Programme, sections, conformité |
| 3 | Abonnement | Sortie de la période d'essai |
| 4 | Programme & référentiel pédagogique | Acquis, évaluations, bulletins |
| 5 | Comptes du personnel | Affectation des sections |
| 6 | Sections (classes) | Inscriptions |
| 7 | Élèves | Inscriptions, dossiers |
| 8 | Inscriptions | Présences, acquis |
| 9 | Comptes parents | Espace famille |
| 10 | Frais scolaires | Suivi des paiements |
| 11 | Notifications & SMS | Communication automatique |
| 12 | Vie scolaire & conformité | Ouverture complète |

---

## Phase 1 — Activer le compte et se connecter

L'établissement est créé de deux façons :

- **Auto-inscription** : un responsable a rempli le formulaire d'inscription en ligne (nom, ville, type d'établissement, e-mail administrateur).
- **Enrôlement par Donisô** : l'équipe Donisô a créé l'établissement directement.

**Étapes :**

1. Ouvrir l'**e-mail d'activation** reçu à l'adresse administrateur déclarée.
2. Cliquer sur le lien d'activation (valable **24 heures** — en cas d'expiration, demander un renvoi).
3. Définir le **mot de passe directeur** (8 caractères minimum), saisir **prénom** et **nom**.
4. Le compte est créé avec le rôle **DIRECTEUR**. Un e-mail de bienvenue confirme l'activation.
5. Se connecter avec l'adresse e-mail et le mot de passe choisi.

> ℹ️ Le nouvel établissement démarre en statut **« période d'essai »** valable **30 jours**. Toutes les fonctions sont disponibles pendant cette période.

> 🔐 **Recommandé dès la première connexion :** activer l'authentification à deux facteurs (MFA) sur le compte directeur.

---

## Phase 2 — Renseigner l'identité de l'établissement

> **Rubrique :** Mon école

C'est la configuration **la plus importante** : le **type d'établissement** détermine les niveaux de classe disponibles, le programme pédagogique et les modules affichés. À faire **avant toute autre chose**.

**Champs à compléter :**

| Champ | Détail |
|-------|--------|
| Nom de l'établissement | Dénomination officielle |
| Ville | Localité |
| **Type d'établissement** | `Préscolaire` · `Primaire` · `Collège` · `Lycée` · `Mixte` (plusieurs cycles) |
| Type de gestion | `Privé laïc` · `Privé catholique` · `Privé protestant` · `Privé musulman` · `Public` · `Communautaire` |
| Numéro d'agrément | Agrément MENA (établissements privés) |
| Code IEPP | Rattachement à l'Inspection de l'Enseignement Préscolaire et Primaire |
| Région DRENA | Direction Régionale de l'Éducation Nationale et de l'Alphabétisation |
| Téléphone / Adresse | Coordonnées de contact |

> ⚠️ **Choisir le bon type d'établissement.** Un établissement « Préscolaire » fonctionne avec des **compétences et domaines** (TPS→GS) ; un établissement « Primaire / Collège / Lycée » fonctionne avec des **matières notées, coefficients et bulletins chiffrés**. Un établissement **« Mixte »** couvre plusieurs cycles. Ce choix conditionne tout le reste.

> ℹ️ Le couple **Code IEPP / Région DRENA** sert à l'agrégation des statistiques officielles (STATMEN / pilotage territorial et national). À renseigner avec soin.

---

## Phase 3 — Activer l'abonnement

> **Rubrique :** Abonnement

L'établissement reste en **période d'essai (30 jours)**. Pour assurer la continuité du service au-delà :

1. Consulter les **offres** disponibles.
2. **Initier l'abonnement** (paiement Mobile Money via le prestataire intégré).
3. Vérifier le passage du statut **« essai »** à **« actif »**.
4. L'**historique** des règlements reste consultable à tout moment.

> ℹ️ Cette étape peut être réalisée pendant la période d'essai, sans interrompre la configuration.

---

## Phase 4 — Initialiser le programme et le référentiel pédagogique

L'étape dépend du **type d'établissement** choisi en Phase 2.

### 4.a — Établissements primaire / collège / lycée (programme MENA-CI)

> **Rubrique :** Référentiel → Programme

1. Lancer le **bootstrap du programme** : initialise automatiquement les **matières officielles MENA-CI** (libellés, coefficients, horaires hebdomadaires) pour chaque niveau, et chaque série pour le lycée.
2. **Ajuster** si nécessaire : coefficients, horaires, ajout/suppression de matières selon le projet pédagogique de l'établissement.

### 4.b — Établissements préscolaire (référentiel de compétences)

> **Rubrique :** Référentiel

1. **Importer le référentiel standard** : charge en masse les compétences du programme officiel maternelle, organisées par **niveau** (TPS/PS/MS/GS) et par **domaine** d'apprentissage.
2. **Compléter / ajuster** : ajouter des compétences propres à l'établissement, corriger l'ordre d'affichage.

> ⚠️ Lancer l'import **une seule fois** en début d'année — une exécution répétée peut créer des doublons.

> ℹ️ Un établissement **mixte** réalise **les deux** étapes (4.a et 4.b).

---

## Phase 5 — Créer les comptes du personnel

> **Rubrique :** Utilisateurs

À faire **avant** la création des sections, car chaque section est affectée à un enseignant.

Créer un compte par membre du personnel :

| Rôle | Périmètre d'accès |
|------|-------------------|
| **DIRECTEUR** | Accès complet à toutes les rubriques |
| **ADMIN** | Accès système complet |
| **ENSEIGNANT** | Sa section : présences, acquis/évaluations, portfolio |
| **ATSEM** | Présences et liste des élèves de sa section |

Pour chaque compte : **e-mail** (obligatoire), **mot de passe** (obligatoire), **prénom**, **nom**, **rôle**.

> 🔐 Communiquer à chaque agent ses identifiants de manière sécurisée et l'inviter à changer son mot de passe à la première connexion.

---

## Phase 6 — Créer les sections (classes)

> **Rubrique :** Sections

Dans **Paramètres de l’école**, vérifiez l’année active et enregistrez tout changement. Ouvrir une campagne ou publier une grille pour la rentrée suivante laisse l’année active inchangée.

Dans **Classes**, choisissez **Nouvelle classe**. DONISO affiche l’année active et les droits publiés pour le niveau choisi. Deux classes du même niveau, comme TPS A et TPS B, utilisent la même grille de l’école pour cette année. La classe peut être créée avant la publication des tarifs.

**Pour chaque classe, renseigner :**

| Champ | Exemple |
|-------|---------|
| Nom | « Petite Section A », « 6e B », « Tle D 1 » |
| Niveau | `TPS/PS/MS/GS` · `CP1→CM2` · `6e→3e` · `2nde/1ère/Tle` |
| Série (lycée uniquement) | A1, A2, C, D, E, séries techniques/professionnelles |
| Année scolaire | Année active renseignée automatiquement |
| Capacité | Effectif maximum (1 à 80, défaut 25) |
| Enseignant(e) | Sélectionner un compte créé en Phase 5 |

Depuis un dossier accepté, choisissez une classe du niveau retenu ou gardez l’affectation automatique à la première place disponible. Si la classe manque, utilisez **Créer une classe** puis **Revenir au dossier**. L’inscription reste à confirmer.

---

## Phase 7 — Créer les dossiers élèves

> **Rubrique :** Élèves

Deux méthodes :

### 7.a — Saisie individuelle

Bouton **+ Nouvel élève** : prénom, nom, date de naissance, genre (`Garçon` / `Fille`).

### 7.b — Import en masse (recommandé pour un grand effectif)

1. **Télécharger le modèle** d'import (fichier CSV pré-formaté).
2. Remplir une ligne par élève.
3. **Importer le fichier** : les dossiers sont créés en lot.

### Compléter chaque dossier

Depuis la fiche détaillée de l'élève :

- **Responsables légaux** — Père / Mère / Tuteur : coordonnées, situation familiale, autorité parentale.
- **Personnes autorisées** — adultes habilités à venir chercher l'enfant (avec photo).
- **Cantine** — inscription persistante si l'enfant déjeune sur place.
- **Santé / PAI** — voir Phase 12.

---

## Phase 8 — Inscrire les élèves dans les sections

> **Rubrique :** Inscriptions

1. Dans **Inscriptions → Dossiers**, ouvrir le dossier de l’enfant. La fiche **Enfant et famille** regroupe les corrections. Le volet **Entretien** recueille les consentements et l’engagement financier.
2. Vérifier que l’année du dossier est active et qu’une classe du niveau existe. Si la famille accepte l’engagement financier, publier la grille du niveau pour cette année (phase 10).
3. Dans **Paiement**, ouvrir la preuve déposée par le parent. Vérifier la transaction auprès de l’école. Saisir le montant effectivement reçu, le moyen et la référence, puis confirmer. En cas de refus, indiquer un motif que la famille pourra consulter dans **Mon dossier**. Sans preuve en attente, la direction peut enregistrer un encaissement au guichet.
4. Un premier versement confirmé, même partiel, suffit. Le solde reste dû. Une grille publiée avec des droits à zéro dispense du premier versement. Une dérogation documentaire ne dispense ni du paiement ni de l’entretien.
5. Contrôler les pièces, valider l’entretien puis choisir la classe dans **Décision** et cliquer sur **Inscrire et affecter à une classe**. La validation du paiement seule ne déclenche aucune inscription.
6. Si la finalisation reste en attente, vérifier le détail de l’erreur puis choisir **Reprendre la finalisation**. Ne pas saisir le versement une deuxième fois.

> ℹ️ Les transferts de classe en cours d'année se font depuis cette même rubrique ou depuis le dossier de l'élève.

---

## Phase 9 — Créer et lier les comptes parents

> **Rubrique :** Élèves → fiche élève → Compte parent

Le parent qui crée son compte depuis le lien WhatsApp choisit **Père**, **Mère** ou **Tuteur ou tutrice**. Ce lien est repris à chaque dépôt connecté et peut être modifié pour un enfant. L’adresse de contact du dossier peut différer de l’adresse de connexion. Le parent garde ses identifiants.

Le parent connecté peut joindre une preuve de paiement par enfant au dépôt ou la transmettre plus tard depuis **Mon dossier**. Une preuve reçue reste en attente de vérification par la direction.

Pour un ancien dossier, si un compte affiche **Lien à préciser**, vérifier son identité puis le sélectionner dans **Ajouter un compte** pour l’associer au bon responsable. Seuls les comptes créés au moment de l’admission peuvent recevoir de nouveaux identifiants provisoires.

Le parent accède alors à l'espace famille : présences, acquis, messages, agenda, galerie, bulletins de ses enfants.

> ℹ️ Un même compte parent peut être lié à plusieurs enfants de l'établissement.

---

## Phase 10 — Configurer les frais scolaires

### Préparer les tarifs de la rentrée

La direction ou un administrateur ouvre **Finances → Grilles tarifaires**. Depuis un dossier accepté avec engagement financier, **Configurer la grille tarifaire** ouvre directement l’année et le niveau du dossier.

1. Sélectionner l’année scolaire. Depuis un dossier, l’année est verrouillée pour éviter une publication sur une autre rentrée.
2. Ajouter le niveau voulu et vérifier les droits d’inscription et de réinscription. Les valeurs proposées proviennent du modèle Ladoniso de juin 2026.
3. Vérifier les deux formules de scolarité et les trois plans de paiement. Chaque échéance comporte un montant en FCFA et une date. Pour le plan mensuel, choisir si juin doit être réglé à l’inscription.
4. Vérifier **Remises et pénalités**. La remise fratrie concerne les engagements associés à un foyer. La pénalité de retard au départ est un paramètre enregistré, sans facturation automatique.
5. Contrôler le récapitulatif et les niveaux couverts. **Enregistrer le brouillon** conserve le travail sans modifier les tarifs en vigueur.
6. Choisir **Publier la grille** puis confirmer. La publication remplace la grille de cette année pour toute l’école. Un niveau omis ne pourra plus recevoir de nouvelles inscriptions avec engagement. Les engagements existants conservent leur version.
7. Si la configuration vient d’une inscription, choisir **Revenir au dossier**, vérifier le montant et la classe puis **Inscrire et affecter à une classe**.

L’historique permet de reprendre une version antérieure. Son enregistrement crée une nouvelle version. En cas de modification simultanée, recharger la dernière version et vérifier les montants avant de recommencer.

### Enregistrer un frais ponctuel

Dans **Finances → Frais scolaires**, saisir les champs suivants pour un frais individuel. Ce formulaire et le montant de la campagne ne publient aucune grille.

| Champ | Détail |
|-------|--------|
| Libellé | Intitulé du frais |
| Type | `INSCRIPTION` · `MENSUALITE` · `SORTIE` · `MATERIEL` · `CANTINE` · `AUTRE` |
| Montant | En francs CFA (XOF) |
| Échéance | Date limite de règlement |
| Élève / Classe concerné | Périmètre d'application |

Les **paiements** s'enregistrent ensuite par mode : `Espèces`, `Mobile Money`, `Virement`, `Chèque`. Un **reçu** est généré et le tableau de bord financier suit les **impayés** et permet l'envoi de **rappels**.

---

## Phase 11 — Paramétrer les notifications et les SMS

> **Rubrique :** Paramètres → SMS

Configurer les messages automatiques envoyés aux familles :

| Notification SMS | Par défaut |
|------------------|-----------|
| Absence d'un élève | Activé |
| Nouveau message | Activé |
| Bulletin disponible | Activé |
| Retard de paiement | Activé |
| Création de compte | Activé |
| Rappel d'agenda (J-1) | Désactivé |

Renseigner également l'**identifiant expéditeur** (`senderId`, 11 caractères max) affiché sur les SMS reçus par les familles.

> ℹ️ Les notifications **in-app** (présence, absence, photo, message, événement, devoir) sont activées par défaut ; chaque utilisateur peut les ajuster dans son profil.

---

## Phase 12 — Vie scolaire et conformité

Dernières étapes avant l'ouverture complète aux familles.

### 12.a — Emplois du temps

> **Rubrique :** Emploi du temps

Pour chaque section : créer les créneaux (jour, heure de début/fin, matière ou activité).

### 12.b — Agenda

> **Rubrique :** Agenda

Saisir les premiers événements de l'année (rentrée, réunions de parents, congés scolaires) et indiquer ceux **visibles par les parents**.

### 12.c — Consentements à l'image (RGPD)

> **Rubrique :** Consentements

Enregistrer, pour chaque élève, l'**accord ou le refus** des parents concernant l'utilisation de l'image de l'enfant (galerie, portfolio). Obligatoire avant toute publication de photo.

### 12.d — Dossiers santé / PAI

> **Rubrique :** Santé

Renseigner les informations médicales sensibles (allergies, pathologies, traitements, médecin traitant). Ces données sont **chiffrées**, à accès restreint et **journalisé** (conformité RGPD / loi ivoirienne 2013-450).

---

## Checklist récapitulative

> Cocher au fur et à mesure. Ordre impératif : chaque ligne dépend des précédentes.

```
PHASE 1  — Activation du compte
  [ ] Lien d'activation utilisé (sous 24 h)
  [ ] Mot de passe directeur défini
  [ ] Première connexion réussie
  [ ] MFA activée (recommandé)

PHASE 2  — Identité de l'établissement
  [ ] Type d'établissement choisi          ⚠️ détermine tout le reste
  [ ] Type de gestion renseigné
  [ ] Numéro d'agrément saisi
  [ ] Code IEPP / Région DRENA renseignés
  [ ] Coordonnées (téléphone, adresse)

PHASE 3  — Abonnement
  [ ] Offre choisie et abonnement initié
  [ ] Statut « actif » confirmé

PHASE 4  — Programme & référentiel
  [ ] Programme MENA-CI initialisé (primaire/secondaire)
  [ ] Référentiel de compétences importé (préscolaire)
  [ ] Coefficients / compétences ajustés

PHASE 5  — Comptes du personnel
  [ ] Comptes enseignants créés
  [ ] Comptes ATSEM créés
  [ ] Comptes directeurs/admin complémentaires créés

PHASE 6  — Sections (classes)
  [ ] Toutes les classes de l'année créées
  [ ] Année scolaire et capacités renseignées
  [ ] Un enseignant affecté à chaque section

PHASE 7  — Élèves
  [ ] Dossiers élèves créés (saisie ou import CSV)
  [ ] Responsables légaux renseignés
  [ ] Personnes autorisées renseignées
  [ ] Statut cantine renseigné

PHASE 8  — Inscriptions
  [ ] Tous les élèves affectés à une section
  [ ] Référentiel appliqué aux élèves (préscolaire)

PHASE 9  — Comptes parents
  [ ] Comptes parents créés / liés aux dossiers élèves

PHASE 10 — Frais scolaires
  [ ] Grille tarifaire définie

PHASE 11 — Notifications & SMS
  [ ] Paramètres SMS configurés
  [ ] Identifiant expéditeur renseigné

PHASE 12 — Vie scolaire & conformité
  [ ] Emplois du temps créés
  [ ] Premiers événements d'agenda saisis
  [ ] Consentements image enregistrés
  [ ] Dossiers santé / PAI renseignés
```

---

## Maintenance par année scolaire

Cette fiche couvre l'**initialisation**. Au passage à une nouvelle année scolaire, répéter principalement :

- **Phase 6** — créer les sections de la nouvelle année scolaire ;
- **Phase 8** — réinscrire / faire monter les élèves de classe ;
- **Phase 4** — réimporter ou vérifier le référentiel si le programme a évolué ;
- **Clôture d'année** — archiver les élèves sortants, générer les bulletins de fin d'année.

L'identité de l'établissement, les comptes du personnel et l'abonnement restent acquis d'une année sur l'autre.

---

*Document d'initialisation — Plateforme Donisô (ENT pour les établissements scolaires de Côte d'Ivoire). À utiliser conjointement avec le [Guide du Directeur](Guide_Directeur_LadoniSo.md).*