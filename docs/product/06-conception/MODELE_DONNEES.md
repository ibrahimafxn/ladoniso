---
id: MODELE_DONNEES
titre: Modèle conceptuel et logique de données Donisô
version: 1.0
date: 2026-05-28
référentiels: [MCD Merise, MongoDB schema design]
owner: Lead Dev
statut: REVIEW
---

# 🗄️ Modèle de données

## 1. Entités principales — vue logique (MLD light)

```mermaid
erDiagram
    Ecole ||--o{ User : "héberge"
    Ecole ||--o{ Classe : "comprend"
    Ecole ||--o{ Section : "regroupe"
    Section ||--o{ Classe : "contient"
    Classe ||--o{ Eleve : "inscrit"
    Classe ||--o{ Enseignant : "affecte"
    Eleve ||--o{ Parent : "rattaché à"
    Eleve ||--o{ Presence : "génère"
    Eleve ||--o{ Bulletin : "reçoit"
    Eleve ||--o{ Competence : "acquiert"
    Eleve ||--o{ Consentement : "soumis à"
    Classe ||--o{ JournalVie : "documente"
    JournalVie ||--o{ MediaPiece : "contient"
    User ||--o{ Message : "envoie/reçoit"
    User ||--o{ AuditLog : "génère"
    Ecole ||--o{ Notification : "diffuse"

    Ecole {
        ObjectId _id
        string[] mfaRequiredRoles
        string slug
        string codeMENET
        string nom
        enum typeEtablissement
        string DREN
        string IEPP
        object adresse
        Date createdAt
        Date deletedAt
        string sourceDemo
    }

    User {
        ObjectId _id
        ObjectId ecoleId
        string email
        string phone
        string passwordHash
        string[] roles
        string mfaSecret
        string pendingMfaSecret
        string[] mfaRecoveryHashes
        boolean mfaEnabled
        Date lastLoginAt
    }

    Eleve {
        ObjectId _id
        ObjectId ecoleId
        ObjectId classeId
        string matriculeNational
        string nom
        string prenom
        enum sexe
        Date dateNaissance
        ObjectId[] parentsIds
        string anneeScol
    }

    Presence {
        ObjectId _id
        ObjectId ecoleId
        ObjectId eleveId
        Date date
        enum statut
        string source
        ObjectId enseignantId
    }

    JournalVie {
        ObjectId _id
        ObjectId ecoleId
        ObjectId classeId
        ObjectId enseignantId
        string texte
        ObjectId[] photoIds
        enum statut
        Date publishedAt
    }

    Consentement {
        ObjectId _id
        ObjectId ecoleId
        ObjectId eleveId
        ObjectId donneParUserId
        enum type
        boolean valeur
        Date date
        Date revokedAt
    }
```

## 2. Conventions de schéma MongoDB

### 2.1 Champs systématiques

Tout document métier comporte :

- `_id: ObjectId` — clé primaire
- `ecoleId: ObjectId` — clé d'isolation multi-tenant (indexée)
- `createdAt: Date` — auto
- `updatedAt: Date` — auto
- `deletedAt: Date | null` — soft delete
- `sourceDemo: string | null` — marker idempotent seeds

### 2.2 Index obligatoires

- `{ecoleId: 1}` sur tout document multi-tenant.
- `{ecoleId: 1, anneeScol: 1}` sur Eleve, Classe, Bulletin.
- `{ecoleId: 1, classeId: 1}` sur Eleve, Presence, JournalVie.
- `{ecoleId: 1, date: -1}` sur Presence, AuditLog.
- `{matriculeNational: 1}` unique sur Eleve.
- `{email: 1, ecoleId: 1}` unique sur User (`email_ecole_unique`) ; `ecoleId: null` pour la plateforme.

### 2.3 Validation Mongoose

```typescript
const eleveSchema = new Schema(
  {
    ecoleId: {
      type: Schema.Types.ObjectId,
      ref: "Ecole",
      required: true,
      index: true,
    },
    classeId: {
      type: Schema.Types.ObjectId,
      ref: "Classe",
      required: true,
      index: true,
    },
    matriculeNational: {
      type: String,
      required: true,
      unique: true,
      match: /^CI-\d{10}$/,
    },
    // ...
  },
  { timestamps: true },
);
```

## 3. Collections détaillées

### 3.1 `ecoles`

| Champ             | Type                            | Notes                                                    |
| ----------------- | ------------------------------- | -------------------------------------------------------- |
| \_id              | ObjectId                        |                                                          |
| codeMENET         | string                          | unique, format officiel                                  |
| nom               | string                          |                                                          |
| typeEtablissement | enum                            | prescolaire, maternelle, primaire, college, lycee, mixte |
| DREN, IEPP        | string                          | référentiels                                             |
| adresse           | { commune, region, lat?, lng? } |                                                          |
| logoUrl           | string                          | MinIO                                                    |
| settings          | object                          | feature flags école                                      |
| anneeScolaireActive | string                        | année par défaut, ex. `2026-2027`                       |
| anneesScolaires   | array                           | configuration locale des années scolaires                |

#### `ecoles.anneesScolaires[]`

| Champ       | Type   | Notes |
|-------------|--------|-------|
| code        | string | format `YYYY-YYYY+1`, unique par école |
| statut      | enum   | `preparation`, `active`, `cloturee`, `archivee` |
| dateDebut   | string | ISO date, par défaut `YYYY-09-01` |
| dateFin     | string | ISO date, par défaut `YYYY+1-07-31` |
| verrouillee | bool   | true pour clôturée/archivée, bloque les écritures courantes |
| periodes    | array  | trimestres/semestres configurables |

#### `ecoles.anneesScolaires[].periodes[]`

| Champ     | Type   | Notes |
|-----------|--------|-------|
| code      | string | `T1`, `T2`, `T3`, `S1`, `S2` |
| libelle   | string | libellé affichable |
| dateDebut | string | ISO date |
| dateFin   | string | ISO date |

`anneeScol` demeure présent dans les collections métier pour l'historique et
les exports. L'école ne duplique pas les données historiques : elle porte
uniquement le référentiel des années et la valeur active par défaut.

### 3.2 `users`

| Champ          | Type                 | Notes                                                                               |
| -------------- | -------------------- | ----------------------------------------------------------------------------------- |
| ecoleId        | string ou null       |                                                                                     |
| email          | string               | unique par école ou plateforme                                                                              |
| telephone      | string               | optionnel, sans unicité globale                                                                      |
| passwordHash   | string               | bcrypt cost 12                                                                      |
| roles          | enum[]               | ADMIN, DIRECTEUR, ENSEIGNANT, ATSEM, SURVEILLANT, PARENT, ELEVE, DREN, DGPE, DPS, DISI, MINISTRE |
| mfaEnabled     | boolean              |                                                                                     |
| mfaSecret      | string               | chiffré AES                                                                         |
| profilePicture | string               | MinIO                                                                               |
| optIns         | { sms, push, email } | préférences canal                                                                   |
| actif          | boolean              |                                                                                     |

### 3.3 `classes`

| Champ                 | Type               | Notes                    |
| --------------------- | ------------------ | ------------------------ |
| ecoleId               | ObjectId           |                          |
| sectionId             | ObjectId?          | si organisée en sections |
| niveau                | enum NiveauSection | CP1, CE1, ..., Tle       |
| libelle               | string             | "CM1 A"                  |
| enseignantPrincipalId | ObjectId           | User                     |
| anneeScol             | string             | "2025-2026"              |
| effectifMax           | number             |                          |

### 3.4 `eleves`

| Champ             | Type                                                  | Notes                       |
| ----------------- | ----------------------------------------------------- | --------------------------- |
| ecoleId           | ObjectId                                              |                             |
| classeId          | ObjectId                                              |                             |
| matriculeNational | string                                                | unique national             |
| nom, prenom       | string                                                |                             |
| sexe              | enum M/F                                              |                             |
| dateNaissance     | Date                                                  |                             |
| lieuNaissance     | string                                                |                             |
| parentIds         | ObjectId[]                                            | User PARENT — **socle du cloisonnement famille**, écrit à l'inscription effective (cf. [US-INS-15](../04-backlog/user-stories/US-INS-15-ouverture-acces-famille.md)) |
| anneeScol         | string                                                |                             |
| qrCode            | { code: string, generatedAt: Date, validUntil: Date } | rotation 24h                |
| paiInfo           | encrypted                                             | si applicable, donnée santé |

### 3.5 `presences`

| Champ        | Type      | Notes                       |
| ------------ | --------- | --------------------------- |
| ecoleId      | ObjectId  |                             |
| eleveId      | ObjectId  |                             |
| classeId     | ObjectId  |                             |
| date         | Date      | journée                     |

### 3.6 `notifications`

| Champ          | Type      | Notes |
|----------------|-----------|-------|
| ecoleId        | ObjectId  | isolation école, index obligatoire |
| destinataireId | ObjectId  | utilisateur destinataire |
| type           | enum      | catégorie métier (`ABSENCE_ENREGISTREE`, `BULLETIN_PUBLIE`, `INCIDENT_SECURITE`, etc.) |
| priorite       | enum      | `NORMALE`, `IMPORTANTE`, `URGENTE` |
| titre          | string    | titre court, non sensible |
| corps          | string    | texte utile, minimisé pour téléphone partagé |
| ressourceId    | ObjectId? | entité liée : élève, message, bulletin, export... |
| dedupeKey      | string?   | idempotence par événement et destinataire |
| lue            | boolean   | état centre de notifications |
| expireAt       | Date      | TTL 90 jours |

Les événements métier ne sont pas stockés comme collection dédiée à ce stade :
`NotificationRulesService` reçoit un `NotificationBusinessEvent`, applique les
règles de ciblage, puis délègue à `NotificationsService`. Si l'audit livraison
SMS/push devient facturable, une collection séparée `notificationDeliveries`
sera ajoutée pour tracer chaque canal et chaque tentative.

### 3.6 `reinscriptions`

Demandes publiques de réinscription déposées par les familles avant validation administrative.
Les informations complètes du dossier papier Ladonisô sont chiffrées AES-256-GCM dans
`donneesChiffrees`; seuls les champs de suivi minimum restent en clair.

| Champ                  | Type     | Notes                                             |
| ---------------------- | -------- | ------------------------------------------------- |
| ecoleId                | ObjectId | isolation tenant                                  |
| anneeScol              | string   | ex. `2026-2027`                                   |
| parcours               | enum     | `creche`, `maternelle-elementaire`                |
| niveauDemande          | string   | NIDO, NIDO+, TPS, PS, MS, GS, CP, CE1, CE2, CM1… |
| enfantNomComplet       | string   | résumé administratif                              |
| parentContactNom       | string   | résumé administratif                              |
| parentContactTelephone | string   | résumé administratif                              |
| parentContactEmail     | string   | résumé administratif                              |
| donneesChiffrees       | string   | payload complet chiffré                           |
| statut                 | enum     | `soumise`, `validee`, `rejetee`                   |
| valideeAt              | Date     | date de validation administrative                 |
| valideePar             | string   | identifiant utilisateur validateur                |
| demiJournee  | enum M/AM |                             |
| statut       | enum      | P, A, R, J                  |
| source       | enum      | QR, MANUEL, JUSTIFIE_PARENT |
| enseignantId | ObjectId? | si manuel                   |
| commentaire  | string?   |                             |

### 3.6 `journauxVie`

| Champ        | Type       | Notes                                         |
| ------------ | ---------- | --------------------------------------------- |
| ecoleId      | ObjectId   |                                               |
| classeId     | ObjectId   |                                               |
| enseignantId | ObjectId   |                                               |
| texte        | string     |                                               |
| photoIds     | ObjectId[] | MediaPiece                                    |
| statut       | enum       | DRAFT, PENDING_DIRECTION, PUBLISHED, REJECTED |
| validePar    | ObjectId?  | directeur                                     |
| publishedAt  | Date?      |                                               |

### 3.7 `messages`

| Champ       | Type              | Notes             |
| ----------- | ----------------- | ----------------- |
| ecoleId     | ObjectId          |                   |
| from        | ObjectId          | User              |
| to          | ObjectId[]        | User(s)           |
| classeId    | ObjectId?         | si message classe |
| sujet       | string            |                   |
| corps       | string            |                   |
| audioUrl    | string?           | message vocal     |
| attachments | ObjectId[]        | MediaPiece        |
| lu          | Map<userId, Date> |                   |

### 3.8 `bulletins`

| Champ           | Type                                            | Notes                 |
| --------------- | ----------------------------------------------- | --------------------- |
| ecoleId         | ObjectId                                        |                       |
| eleveId         | ObjectId                                        |                       |
| trimestre       | number 1-3                                      |                       |
| anneeScol       | string                                          |                       |
| notes           | [{ matiere, note, coef, appreciation, profId }] |                       |
| moyenneGenerale | number                                          |                       |
| rang            | number                                          |                       |
| decisionConseil | string                                          |                       |
| pdfUrl          | string                                          | MinIO                 |
| qrAuthCode      | string                                          | vérif authenticité    |
| statut          | enum                                            | DRAFT, VALIDE, PUBLIE |

### 3.9 `competences`

| Champ       | Type     | Notes                          |
| ----------- | -------- | ------------------------------ |
| ecoleId     | ObjectId |                                |
| eleveId     | ObjectId |                                |
| referentiel | enum     | PEC, PRIMAIRE, ...             |
| domaine     | string   |                                |
| competence  | string   |                                |
| statut      | enum     | ATTEINT, EN_COURS, NON_ATTEINT |
| evaluePar   | ObjectId | enseignant                     |
| date        | Date     |                                |

### 3.10 `consentements`

| Champ          | Type     | Notes                                                                  |
| -------------- | -------- | ---------------------------------------------------------------------- |
| ecoleId        | ObjectId |                                                                        |
| eleveId        | ObjectId | concerné                                                               |
| donneParUserId | ObjectId | responsable légal                                                      |
| type           | enum     | IMAGE_PUBLIQUE, IMAGE_INTERNE_CLASSE, NOTIF_SMS, NOTIF_PUSH, SANTE_PAI |
| valeur         | boolean  |                                                                        |
| date           | Date     | signature                                                              |
| revokedAt      | Date?    |                                                                        |
| ipSignature    | string   | trace consentement                                                     |

### 3.11 `auditLogs`

| Champ     | Type      | Notes                          |
| --------- | --------- | ------------------------------ |
| ecoleId   | ObjectId? | nullable pour actions globales |
| userId    | ObjectId  | acteur                         |
| action    | string    | code, ex: "ELEVE_UPDATE"       |
| target    | string    | type entité                    |
| targetId  | ObjectId? |                                |
| diff      | object    | avant/après                    |
| ip        | string    |                                |
| userAgent | string    |                                |
| date      | Date      |                                |

### 3.12 `notifications`

| Champ       | Type     | Notes                           |
| ----------- | -------- | ------------------------------- |
| ecoleId     | ObjectId |                                 |
| recipientId | ObjectId | User                            |
| canal       | enum     | PUSH, SMS, EMAIL                |
| sujet       | string   |                                 |
| corps       | string   |                                 |
| status      | enum     | QUEUED, SENT, DELIVERED, FAILED |
| sentAt      | Date?    |                                 |
| deliveredAt | Date?    |                                 |
| metadata    | object   |                                 |

### 3.13 `policy_documents`

| Champ           | Type     | Notes                                          |
| --------------- | -------- | ---------------------------------------------- |
| type            | enum     | privacy, security, rights, terms, role_charter |
| version         | string   | version fonctionnelle publiée                  |
| title           | string   | titre utilisateur                              |
| summary         | string   | résumé court affiché dans le parcours          |
| contentMarkdown | string   | texte complet versionné                        |
| applicableRoles | string[] | vide = tous les rôles                          |
| required        | boolean  | bloque l'accès si non accepté                  |
| active          | boolean  | version actuellement applicable                |
| effectiveAt     | Date     | date d'entrée en vigueur                       |
| checksum        | string   | SHA-256 du contenu                             |
| createdBy       | string   | system ou userId éditeur                       |

### 3.14 `policy_acceptances`

| Champ             | Type      | Notes                                     |
| ----------------- | --------- | ----------------------------------------- |
| userId            | ObjectId  | utilisateur acceptant                     |
| ecoleId           | ObjectId? | nullable pour comptes transversaux        |
| policyId          | ObjectId  | référence `policy_documents`              |
| policyType        | enum      | copie du type accepté                     |
| version           | string    | version acceptée                          |
| acceptedAt        | Date      | horodatage juridique                      |
| rolesAtAcceptance | string[]  | rôles du token au moment de l'acceptation |
| ipAddress         | string?   | trace technique                           |
| userAgent         | string?   | trace technique                           |
| checksum          | string    | checksum accepté                          |
| locale            | string    | langue du parcours                        |
| source            | string    | web, mobile                               |

### 3.15 `calendrier_scolaire`

Source de vérité des congés/vacances saisis par la directrice (cf. [ADR-013](adr/ADR-013-calendrier-scolaire-conges.md)). Consommée par les modules présences, météo de l'école et notifications ; projetée automatiquement vers `Evenement(type=CONGE)` pour l'affichage agenda existant.

| Champ              | Type      | Notes                                                                |
| ------------------ | --------- | --------------------------------------------------------------------- |
| ecoleId             | ObjectId  | isolation tenant, indexé                                             |
| anneeScolaireCode   | string    | lien souple vers `ecoles.anneesScolaires[].code`, ex. `2026-2027`     |
| libelle             | string    | "Vacances de Pâques", "Fête de l'Indépendance"                       |
| type                | enum      | `VACANCES`, `JOUR_FERIE`, `PONT`, `FERMETURE_EXCEPTIONNELLE`          |
| dateDebut           | Date      | inclusive                                                             |
| dateFin             | Date      | inclusive                                                             |
| recurrenceAnnuelle  | boolean   | fêtes fixes → pré-remplissage reconductible l'année suivante          |
| excluPresences      | boolean   | par défaut `true` : exclut la période des taux/alertes de présence   |
| visibleAgenda       | boolean   | par défaut `true` : projette un `Evenement(type=CONGE)` associé      |
| origine             | enum      | `SAISIE_DIRECTION`, `CALENDRIER_NATIONAL` (import officiel, R2.0+)   |
| creePar             | ObjectId  | User (DIRECTEUR/ADMIN)                                               |

Index : `{ecoleId: 1, dateDebut: 1, dateFin: 1}`. Écriture réservée aux rôles `DIRECTEUR`/`ADMIN`, cohérent avec le contrôle déjà appliqué à `TypeEvenement.CONGE` dans `AgendaController`.

### 3.16 `dossiers_scolarite.notificationsFamille[]`

Trace de ce que la famille a été informée, et quand (cf. [US-INS-16](../04-backlog/user-stories/US-INS-16-information-famille-etapes.md), [ADR-019](adr/ADR-019-acces-famille-suivi-dossier.md)).

Volontairement **distincte de `historique`**, qui retrace les décisions : une décision prise et une décision transmise sont deux faits différents, et c'est l'écart entre les deux que la direction doit voir avant de rappeler une famille. Les échecs y figurent au même titre que les succès — ne garder que les succès donnerait à lire un silence là où il y a eu une tentative.

| Champ         | Type      | Notes                                                                       |
| ------------- | --------- | --------------------------------------------------------------------------- |
| moment        | enum      | `RECU`, `PIECES_MANQUANTES`, `ACCEPTE`, `REFUSE`, `INSCRIT`                  |
| canal         | string    | `email` avant l'admission, `interne` à l'inscription ; `sms` à venir         |
| destinataire  | encrypted | **chiffré au champ** — c'est une copie de `responsables[].email` (ADR-018)   |
| succes        | boolean   | un échec est consigné comme un envoi                                        |
| erreur        | string    | cause en clair, pour que la direction sache quoi corriger                   |
| le            | Date      |                                                                              |

Écrit uniquement par `NotificationsFamilleService`, par `$push`. Le déchiffrement de `destinataire` passe par `transformerDossier`, donc l'adresse n'est lisible que via `GET /dossiers/:id` (instruction) — jamais par la route publique de suivi, qui ne projette pas ce champ.

**Valeur conformité** : constitue la preuve d'information de la personne concernée, attendue au dossier ARTCI.

### 3.17 `dossiers_scolarite.entretien`

Entretien de présentation de l'enfant (cf. [US-INS-19](../04-backlog/user-stories/US-INS-19-fiche-allegee-entretien.md), [ADR-019](adr/ADR-019-acces-famille-suivi-dossier.md)).

Depuis que la fiche en ligne ne collecte plus consentements ni engagement financier, ces données se recueillent en présence de la famille. Ce bloc atteste que l'entretien a eu lieu et qui l'a mené : sans lui, des `autorisations` renseignées ne prouveraient pas qu'un accord a été donné devant quelqu'un. **Sa présence conditionne l'inscription, sans dérogation possible.**

| Champ         | Type     | Notes                                                                     |
| ------------- | -------- | ------------------------------------------------------------------------- |
| faitLe        | Date     |                                                                            |
| faitPar       | string   | membre de la direction ayant mené l'entretien                             |
| signataireNom | string   | parent présent ; **prime** sur `responsables[0]` dans le registre          |

Nul tant que l'entretien n'a pas eu lieu. Écrit par `POST /dossiers/:id/entretien`, qui remplit dans le même mouvement `autorisations` (les sept consentements, plus les deux déclarations de santé et le seuil Doliprane) et `financier` (mode de paiement, engagement). Rejouable : c'est le dernier entretien qui fait foi, et il est refusé sur un dossier `INSCRIT`, `REFUSE` ou `ANNULE`.

### 3.18 Finances, grille tarifaire et engagements

La stratégie détaillée de configuration tarifaire, génération d'échéancier,
mise à jour du reste dû et notification parent est portée par
[FINANCES_GRILLE_TARIFAIRE_PAIEMENTS](FINANCES_GRILLE_TARIFAIRE_PAIEMENTS.md).

Collections cibles :

- `grilles_tarifaires` : référentiel versionné par `ecoleId` et `anneeScol`,
  avec échéances explicites par catégorie, formule et plan de paiement.
- `foyers` : rattachement validé des responsables et élèves d'une même famille,
  nécessaire à la remise fratrie.
- `engagements_financiers` : snapshot signé de la grille et de l'échéancier au
  moment de l'inscription.
- `frais` : échéances opérationnelles de recouvrement, enrichies avec
  `engagementId`, `dossierId`, `echeanceCode`, `planPaiement` et
  `remisesAppliquees`.
- `paiements` : encaissements immuables, reçus et preuves de paiement.

Principe structurant : `resteDu = montantDu - montantPaye`. Le reste dû n'est
pas saisi à la main ; il est recalculé après chaque paiement à partir des
échéances `frais` et des `paiements` confirmés.

## 4. Stratégie multi-tenant — patterns

### 4.1 Lecture

```typescript
// JAMAIS de .find({}) sans ecoleId
const presences = await Presence.find({
  ecoleId: req.user.ecoleId,
  classeId: req.user.classesAccessibles, // RBAC enseignant
  date: { $gte: aujourdhui, $lt: demain },
});
```

### 4.2 Écriture

```typescript
// ecoleId vient du token, jamais du body
const presence = await Presence.create({
  ...body,
  ecoleId: req.user.ecoleId, // override forcé
});
```

### 4.3 Suppression

- Soft delete (`deletedAt: Date`) sauf demande RGPD effacement.
- Effacement RGPD : hard delete + ligne `auditLogs` traçant l'effacement.

## 5. Volumétrie attendue (cible R2.0 et au-delà)

| Collection  | Volume R1.0  | Volume R3.0 (national) |
| ----------- | ------------ | ---------------------- |
| ecoles      | 1            | 16 000                 |
| users       | 500          | ~5 millions            |
| eleves      | 400          | ~4 millions            |
| classes     | 20           | ~150 000               |
| presences   | ~80 000 / an | ~800 millions / an     |
| journauxVie | ~500 / an    | ~3 millions / an       |
| messages    | ~5 000 / an  | ~50 millions / an      |
| auditLogs   | ~50 000 / an | ~500 millions / an     |

> Sharding préparé sur `ecoleId` dès que > 50 GB ou > 1 000 écoles.

## 6. Migrations

- Outil : `migrate-mongo` ou équivalent.
- Convention nommage : `YYYYMMDDHHmmss-titre.ts`.
- Toutes idempotentes (re-run safe).
- Test cross-tenant après chaque migration majeure.

## 7. Sauvegardes

- `mongodump` quotidien par école (filtré sur `ecoleId`).
- Compression + chiffrement AES-256.
- 2 sites de stockage (local + cloud souverain CI).
- Restore test trimestriel.

## 8. Données de test (seeds)

- Tous les seeds portent `sourceDemo: string` permettant l'idempotence.
- Au moins 3 écoles dans les seeds (test cross-tenant).
- 50 élèves, 10 enseignants, 30 parents, 1 directeur par école.

## Liens

- [ARCHITECTURE](ARCHITECTURE.md)
- [ADR-001](adr/ADR-001-mongodb-multitenant.md)
- [GLOSSAIRE](../GLOSSAIRE.md)
- [REGLES_DE_GESTION](../02-expression-besoin/REGLES_DE_GESTION.md)

## MFA et portail des écoles

`User.mfaSecret` et `pendingMfaSecret` contiennent une enveloppe AES-256-GCM versionnée et liée au titulaire, jamais la clé TOTP en clair après migration au démarrage. `mfaRecoveryHashes` contient uniquement les empreintes des codes personnels encore disponibles, consommés atomiquement. Voir [ADR-030](adr/ADR-030-mfa-personnelle-et-politique-ecole.md).

`School.mfaRequiredRoles` est une liste de rôles métier imposés par la supervision, vide par défaut. Le contrôle utilise l'école du compte authentifié. `School.slug` reste unique ; la supervision peut le modifier explicitement sans modifier l'identifiant multi-tenant `_id`. Voir [ADR-031](adr/ADR-031-modification-explicite-slug-ecole.md).

## Réinscription authentifiée et campagnes

`DossierScolarite.eleveReinscriptionId` désigne la fiche élève existante vérifiée par le rattachement `Eleve.parentIds`. La référence de dépôt est distincte de `eleveId` posé par le parcours d'admission. `reinscriptionKey` contient le triplet école/année/enfant et porte un index unique partiel sur les chaînes, pour protéger les nouveaux dépôts concurrents sans contrainte rétroactive sur les anciens dossiers. `CampagneInscription.typesDemandeOuverts` accepte inscription, réinscription ou les deux. Les relances manuelles sont filtrées par année et type. Voir [ADR-032](adr/ADR-032-campagnes-et-reinscription-famille.md).

### Unicité des comptes par établissement

Depuis [ADR-034](adr/ADR-034-comptes-par-ecole.md), une même adresse normalisée
peut désigner plusieurs utilisateurs, chacun avec son propre identifiant,
mot de passe, profil, secret MFA et codes de secours. L’index unique
`email_ecole_unique` porte sur `(email, ecoleId)` ; les comptes plateforme
restent dans l’espace `ecoleId: null`. Un compte d’une autre école n’est jamais
réutilisé pour rattacher un parent à un enfant.

La migration de démarrage crée cet index avant de retirer l’ancien index
unique sur `email`. Elle ne modifie aucun utilisateur. La connexion école
sélectionne `(email, schoolId)` ; la connexion plateforme sélectionne
`(email, null)`. Une connexion historique sans contexte est refusée si
plusieurs comptes correspondent. Les JWT et les opérations MFA continuent
de cibler l’identifiant du compte, jamais son adresse seule.
