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
- `{email: 1}` unique sur User (+ `{phone: 1}` unique partielle).

### 2.3 Validation Mongoose

```typescript
const eleveSchema = new Schema({
  ecoleId: { type: Schema.Types.ObjectId, ref: 'Ecole', required: true, index: true },
  classeId: { type: Schema.Types.ObjectId, ref: 'Classe', required: true, index: true },
  matriculeNational: { type: String, required: true, unique: true, match: /^CI-\d{10}$/ },
  // ...
}, { timestamps: true });
```

## 3. Collections détaillées

### 3.1 `ecoles`
| Champ | Type | Notes |
|-------|------|------|
| _id | ObjectId | |
| codeMENET | string | unique, format officiel |
| nom | string | |
| typeEtablissement | enum | prescolaire, maternelle, primaire, college, lycee, mixte |
| DREN, IEPP | string | référentiels |
| adresse | { commune, region, lat?, lng? } | |
| logoUrl | string | MinIO |
| settings | object | feature flags école |

### 3.2 `users`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| email | string | unique |
| phone | string | unique partiel |
| passwordHash | string | bcrypt cost 12 |
| roles | enum[] | ADMIN, DIRECTEUR, ENSEIGNANT, ATSEM, PARENT, ELEVE, DREN, DGPE, DPS, DISI, MINISTRE |
| mfaEnabled | boolean | |
| mfaSecret | string | chiffré AES |
| profilePicture | string | MinIO |
| optIns | { sms, push, email } | préférences canal |
| actif | boolean | |

### 3.3 `classes`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| sectionId | ObjectId? | si organisée en sections |
| niveau | enum NiveauSection | CP1, CE1, ..., Tle |
| libelle | string | "CM1 A" |
| enseignantPrincipalId | ObjectId | User |
| anneeScol | string | "2025-2026" |
| effectifMax | number | |

### 3.4 `eleves`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| classeId | ObjectId | |
| matriculeNational | string | unique national |
| nom, prenom | string | |
| sexe | enum M/F | |
| dateNaissance | Date | |
| lieuNaissance | string | |
| parentsIds | ObjectId[] | User PARENT |
| anneeScol | string | |
| qrCode | { code: string, generatedAt: Date, validUntil: Date } | rotation 24h |
| paiInfo | encrypted | si applicable, donnée santé |

### 3.5 `presences`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| eleveId | ObjectId | |
| classeId | ObjectId | |
| date | Date | journée |
| demiJournee | enum M/AM | |
| statut | enum | P, A, R, J |
| source | enum | QR, MANUEL, JUSTIFIE_PARENT |
| enseignantId | ObjectId? | si manuel |
| commentaire | string? | |

### 3.6 `journauxVie`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| classeId | ObjectId | |
| enseignantId | ObjectId | |
| texte | string | |
| photoIds | ObjectId[] | MediaPiece |
| statut | enum | DRAFT, PENDING_DIRECTION, PUBLISHED, REJECTED |
| validePar | ObjectId? | directeur |
| publishedAt | Date? | |

### 3.7 `messages`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| from | ObjectId | User |
| to | ObjectId[] | User(s) |
| classeId | ObjectId? | si message classe |
| sujet | string | |
| corps | string | |
| audioUrl | string? | message vocal |
| attachments | ObjectId[] | MediaPiece |
| lu | Map<userId, Date> | |

### 3.8 `bulletins`

Le bulletin exposé par l'API est discriminé par cycle. Au primaire, il est calculé depuis les acquis du référentiel officiel du niveau ; au collège et au lycée, il est calculé depuis les évaluations par matière.

| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| eleveId | ObjectId | |
| trimestre | number 1-3 | |
| anneeScol | string | |
| format | enum | `competences` (primaire) ou `notes` (secondaire) |
| niveau | enum NiveauSection | niveau de la section active |
| notes | [{ matiere, note, coef, appreciation, profId }]? | secondaire uniquement |
| parDomaine | [{ domaine, items, acquis, enCours, nonEvalue }]? | primaire uniquement |
| sourceReferentiel | { organisme, version, niveau, url, consulteLe }? | primaire uniquement |
| moyenneGenerale | number? | secondaire uniquement |
| rang | number? | secondaire uniquement |
| decisionConseil | string | |
| pdfUrl | string | MinIO |
| qrAuthCode | string | vérif authenticité |
| statut | enum | DRAFT, VALIDE, PUBLIE |

### 3.9 `competences`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| eleveId | ObjectId | |
| referentiel | enum | PEC, PRIMAIRE, ... |
| domaine | string | |
| competence | string | |
| statut | enum | ATTEINT, EN_COURS, NON_ATTEINT |
| evaluePar | ObjectId | enseignant |
| date | Date | |

### 3.9 bis `referentiel_competences`

| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | périmètre établissement |
| niveau | enum NiveauSection | TPS à Tle ; le schéma ne se limite pas à la maternelle |
| domaine | string | Français, Mathématiques, EDHC, AEC, EPS, etc. |
| libelle | string | acquis observable |
| ordre | number | ordre d'affichage officiel dans le niveau |
| photos | string[] | chemins MinIO optionnels |

### 3.10 `consentements`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| eleveId | ObjectId | concerné |
| donneParUserId | ObjectId | responsable légal |
| type | enum | IMAGE_PUBLIQUE, IMAGE_INTERNE_CLASSE, NOTIF_SMS, NOTIF_PUSH, SANTE_PAI |
| valeur | boolean | |
| date | Date | signature |
| revokedAt | Date? | |
| ipSignature | string | trace consentement |

### 3.11 `auditLogs`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId? | nullable pour actions globales |
| userId | ObjectId | acteur |
| action | string | code, ex: "ELEVE_UPDATE" |
| target | string | type entité |
| targetId | ObjectId? | |
| diff | object | avant/après |
| ip | string | |
| userAgent | string | |
| date | Date | |

### 3.12 `notifications`
| Champ | Type | Notes |
|-------|------|------|
| ecoleId | ObjectId | |
| recipientId | ObjectId | User |
| canal | enum | PUSH, SMS, EMAIL |
| sujet | string | |
| corps | string | |
| status | enum | QUEUED, SENT, DELIVERED, FAILED |
| sentAt | Date? | |
| deliveredAt | Date? | |
| metadata | object | |

## 4. Stratégie multi-tenant — patterns

### 4.1 Lecture
```typescript
// JAMAIS de .find({}) sans ecoleId
const presences = await Presence.find({
  ecoleId: req.user.ecoleId,
  classeId: req.user.classesAccessibles, // RBAC enseignant
  date: { $gte: aujourdhui, $lt: demain }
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

| Collection | Volume R1.0 | Volume R3.0 (national) |
|-----------|-------------|-----------------------|
| ecoles | 1 | 16 000 |
| users | 500 | ~5 millions |
| eleves | 400 | ~4 millions |
| classes | 20 | ~150 000 |
| presences | ~80 000 / an | ~800 millions / an |
| journauxVie | ~500 / an | ~3 millions / an |
| messages | ~5 000 / an | ~50 millions / an |
| auditLogs | ~50 000 / an | ~500 millions / an |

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
