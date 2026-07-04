---
id: UML-CLASS-CORE
titre: Diagramme de classes — Domaine métier core Donisô
version: 1.0
date: 2026-05-29
référentiel: UML 2.5 (Class Diagram)
owner: Lead Dev + Architecte
---

# 📐 UML — Diagramme de classes (domaine core)

> Modèle conceptuel des entités métier principales de Donisô. Complémente le [MODELE_DONNEES](../MODELE_DONNEES.md) qui décrit la persistance MongoDB.

## 1. Vue d'ensemble

```mermaid
classDiagram
    class Ecole {
        +ObjectId _id
        +string codeMENET
        +string nom
        +TypeEtablissement type
        +string DREN
        +string IEPP
        +Adresse adresse
        +string logoUrl
        +EcoleSettings settings
        +bool actif
        +Date createdAt
        +Date deletedAt?
    }

    class Section {
        +ObjectId _id
        +ObjectId ecoleId
        +string libelle
        +NiveauSection niveau
        +CycleScolaire cycle
        +string anneeScol
    }

    class Classe {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId sectionId?
        +NiveauSection niveau
        +string libelle
        +ObjectId enseignantPrincipalId
        +string anneeScol
        +int effectifMax
    }

    class User {
        +ObjectId _id
        +ObjectId ecoleId
        +string email
        +string phone
        +string passwordHash
        +Role[] roles
        +bool mfaEnabled
        +string mfaSecretEncrypted?
        +OptIns optIns
        +bool actif
        +Date lastLoginAt
    }

    class Eleve {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId classeId
        +string matriculeNational
        +string nom
        +string prenom
        +Sexe sexe
        +Date dateNaissance
        +string lieuNaissance
        +ObjectId[] parentsIds
        +string anneeScol
        +QrCode qrCode
        +EncryptedString paiInfo?
    }

    class Parent {
        <<role User>>
        +ObjectId[] enfantsIds
    }

    class Enseignant {
        <<role User>>
        +ObjectId[] classesAccessibles
        +ObjectId[] matieresAffectees
    }

    class Directeur {
        <<role User>>
        +ObjectId ecoleId
    }

    Ecole "1" *-- "0..*" Section : héberge
    Ecole "1" *-- "0..*" Classe : héberge
    Ecole "1" *-- "0..*" User : héberge
    Section "1" o-- "1..*" Classe : regroupe
    Classe "1" *-- "0..*" Eleve : inscrit
    Classe "1" --> "1" Enseignant : principal
    Eleve "0..*" -- "1..2" Parent : enfant de
    User <|-- Parent
    User <|-- Enseignant
    User <|-- Directeur
```

## 2. Sous-domaine — Présences

```mermaid
classDiagram
    class Eleve {
        +ObjectId _id
    }
    class Classe {
        +ObjectId _id
    }
    class User {
        +ObjectId _id
    }
    class Presence {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId eleveId
        +ObjectId classeId
        +Date date
        +DemiJournee demiJournee
        +StatutPresence statut
        +SourcePresence source
        +ObjectId enseignantId?
        +ObjectId justifiéParUserId?
        +string commentaire?
        +Date timestamp
    }

    class SessionAppel {
        +ObjectId classeId
        +Date date
        +DemiJournee demiJournee
        +ObjectId validéParId
        +Date validatedAt
        +int totalPresents
        +int totalAbsents
        +int totalRetards
    }

    class QrCodeEleve {
        +ObjectId eleveId
        +string code
        +Date generatedAt
        +Date validUntil
        +string signature
    }

    class AlerteAbsence {
        +ObjectId _id
        +ObjectId presenceId
        +ObjectId[] parentsIds
        +AlerteCanal[] canauxTentés
        +Date triggeredAt
        +Date acquittéePar?
    }

    Eleve "1" --> "0..*" Presence : génère
    Classe "1" --> "0..*" Presence : agrège
    Presence "1" --> "0..1" AlerteAbsence : déclenche
    Eleve "1" --> "1" QrCodeEleve : possède
    User "1" --> "0..*" Presence : saisit (enseignantId)
    Classe "1" --> "0..*" SessionAppel : tient
```

## 3. Sous-domaine — Journal de vie

```mermaid
classDiagram
    class JournalVie {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId classeId
        +ObjectId enseignantId
        +string texte
        +ObjectId[] photoIds
        +ObjectId[] tagsEleves
        +StatutJV statut
        +ObjectId validéPar?
        +Date publishedAt?
        +ConsentementSnapshot[] consentSnapshot
    }

    class MediaPiece {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId uploadParId
        +TypeMedia type
        +string minioUrl
        +string mimeType
        +int sizeBytes
        +Date createdAt
    }

    class Consentement {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId eleveId
        +ObjectId donneParUserId
        +TypeConsentement type
        +bool valeur
        +Date date
        +Date revokedAt?
        +string ipSignature
    }

    class ConsentementSnapshot {
        +ObjectId eleveId
        +TypeConsentement type
        +bool valeur
        +Date snapshotDate
    }

    class ReactionParent {
        +ObjectId journalVieId
        +ObjectId parentId
        +TypeReaction type
        +Date date
    }

    JournalVie "1" *-- "1..N" MediaPiece : contient
    JournalVie "1" --> "0..*" Eleve : tague
    JournalVie "1" *-- "1..N" ConsentementSnapshot : preuve
    JournalVie "1" --> "0..*" ReactionParent : reçoit
    Eleve "1" --> "0..*" Consentement : soumis à
    User "1" --> "0..*" Consentement : donne (responsable légal)
```

## 4. Sous-domaine — Bulletins & compétences

```mermaid
classDiagram
    class Bulletin {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId eleveId
        +int trimestre
        +string anneeScol
        +NoteMatiere[] notes
        +decimal moyenneGenerale
        +int rang
        +int rangTotal
        +string decisionConseil
        +string pdfUrl
        +string qrAuthCode
        +string pdfHash
        +StatutBulletin statut
        +Date lockedAt?
    }

    class NoteMatiere {
        +string matiereCode
        +decimal note
        +int coefficient
        +string appreciation
        +ObjectId enseignantId
        +Date validéLe
    }

    class Competence {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId eleveId
        +ReferentielType referentiel
        +string domaine
        +string libelle
        +StatutCompetence statut
        +ObjectId evaluéParId
        +Date date
    }

    class Matiere {
        +string code
        +string libelle
        +decimal coefficientDefault
        +Cycle cycleApplicable
    }

    Eleve "1" --> "0..*" Bulletin : reçoit
    Bulletin "1" *-- "1..N" NoteMatiere : contient
    NoteMatiere "1" --> "1" Matiere : référence
    Eleve "1" --> "0..*" Competence : acquiert
    User "1" --> "0..*" Competence : évalue
```

## 5. Sous-domaine — Communication

```mermaid
classDiagram
    class Message {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId fromUserId
        +ObjectId[] toUserIds
        +ObjectId classeId?
        +string sujet
        +string corps
        +string audioUrl?
        +ObjectId[] attachmentIds
        +Map readBy
        +Date sentAt
    }

    class Notification {
        +ObjectId _id
        +ObjectId ecoleId
        +ObjectId recipientUserId
        +TypeNotif type
        +CanalNotif canal
        +string sujet
        +string corps
        +StatutNotif status
        +Date sentAt?
        +Date deliveredAt?
        +object metadata
        +string externalId?
    }

    class AgendaEvent {
        +ObjectId _id
        +ObjectId ecoleId
        +ScopeEvent scope
        +ObjectId scopeId
        +string titre
        +string description
        +Date debut
        +Date fin
        +string lieu?
        +TypeEvent type
    }

    class RsvpAgenda {
        +ObjectId eventId
        +ObjectId userId
        +RsvpResponse response
        +Date respondedAt
    }

    User "1" --> "0..*" Message : envoie
    User "0..*" --> "0..*" Message : reçoit
    User "1" --> "0..*" Notification : reçoit
    AgendaEvent "1" --> "0..*" RsvpAgenda : reçoit
    Classe "0..1" --> "0..*" AgendaEvent : porte
```

## 6. Sous-domaine — Audit & sécurité

```mermaid
classDiagram
    class AuditLog {
        +ObjectId _id
        +ObjectId? ecoleId
        +ObjectId userId
        +string action
        +string target
        +ObjectId? targetId
        +object? diff
        +string ip
        +string userAgent
        +Date date
        +string? signature
    }

    class RefreshToken {
        +string tokenHash
        +ObjectId userId
        +Date issuedAt
        +Date expiresAt
        +bool revoked
    }

    class LoginAttempt {
        +string ipOrEmail
        +int count
        +Date firstAttempt
        +Date lastAttempt
        +bool locked
    }

    class ApiKey {
        +ObjectId _id
        +string keyHash
        +string clientName
        +Role[] roles
        +Date expiresAt
        +bool revoked
    }

    User "1" --> "0..*" RefreshToken : possède
    User "1" --> "0..*" AuditLog : génère
```

## 7. Énumérations

```mermaid
classDiagram
    class TypeEtablissement {
        <<enum>>
        PRESCOLAIRE
        MATERNELLE
        PRIMAIRE
        COLLEGE
        LYCEE
        MIXTE
    }

    class CycleScolaire {
        <<enum>>
        PRESCOLAIRE
        PRIMAIRE
        COLLEGE
        LYCEE
    }

    class NiveauSection {
        <<enum>>
        TPS
        PS
        MS
        GS
        CP1
        CP2
        CE1
        CE2
        CM1
        CM2
        SIXIEME
        CINQUIEME
        QUATRIEME
        TROISIEME
        SECONDE
        PREMIERE
        TERMINALE
    }

    class Role {
        <<enum>>
        ADMIN
        DIRECTEUR
        ENSEIGNANT
        ATSEM
        PARENT
        ELEVE
        DREN
        DGPE
        DPS
        DISI
        MINISTRE
    }

    class StatutPresence {
        <<enum>>
        P : Présent
        A : Absent
        R : Retard
        J : Justifié
    }

    class TypeConsentement {
        <<enum>>
        IMAGE_AUCUNE
        IMAGE_CLASSE
        IMAGE_ECOLE
        NOTIF_PUSH
        NOTIF_SMS
        NOTIF_EMAIL
        SANTE_PAI
    }

    class StatutJV {
        <<enum>>
        DRAFT
        PENDING_DIRECTION
        PUBLISHED
        REJECTED
        FLAGGED_CONSENT_REVOKED
        ARCHIVED
    }

    class StatutBulletin {
        <<enum>>
        DRAFT
        SUBMITTED
        PENDING_DIRECTION
        VALIDE
        PUBLIE
        ARCHIVED
    }
```

## 8. Invariants métier (à enforcer)

### 8.1 Multi-tenant
- Tout document avec `ecoleId` ne peut être accédé qu'avec `user.ecoleId === document.ecoleId` (sauf rôles transverses).
- Migrations data : interdiction de croiser entre `ecoleId`.

### 8.2 Cycle
- Élève appartient à **1 et une seule** classe à un instant T (RG-ELV-01).
- Bulletin existe pour 1 élève × 1 trimestre × 1 année (unicité composite).

### 8.3 Sécurité
- `passwordHash` jamais sérialisé en API response.
- `mfaSecretEncrypted` jamais en clair en mémoire.
- `paiInfo` accessible uniquement aux rôles `PAI_ACCESS`.

### 8.4 Workflow
- `JournalVie.statut === PUBLISHED` implique `validéPar !== null` + `consentSnapshot.length > 0`.
- `Bulletin.statut === VALIDE` implique `lockedAt !== null`.
- `Consentement.revokedAt` ne peut être antérieur à `date`.

### 8.5 Référentiel
- `Classe.anneeScol` doit correspondre au format "YYYY-YYYY+1".
- `Bulletin.trimestre` ∈ {1, 2, 3}.
- `Eleve.dateNaissance` < `now()` et > `now() - 25 ans` (sanity check).

## 9. Mapping logique → physique

| Classe UML | Collection MongoDB | Voir |
|-----------|---------------------|------|
| Ecole | `ecoles` | [MODELE_DONNEES §3.1](../MODELE_DONNEES.md) |
| User | `users` | §3.2 |
| Classe | `classes` | §3.3 |
| Eleve | `eleves` | §3.4 |
| Presence | `presences` | §3.5 |
| JournalVie | `journauxVie` | §3.6 |
| Message | `messages` | §3.7 |
| Bulletin | `bulletins` | §3.8 |
| Competence | `competences` | §3.9 |
| Consentement | `consentements` | §3.10 |
| AuditLog | `auditLogs` | §3.11 |
| Notification | `notifications` | §3.12 |

## 10. Liens

- [MODELE_DONNEES](../MODELE_DONNEES.md) — persistance MongoDB
- [ARCHITECTURE](../ARCHITECTURE.md)
- [C4 CONTAINER](../C4/CONTAINER.md)
- [REGLES_DE_GESTION](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [EXIGENCES_FONCTIONNELLES](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [GLOSSAIRE](../../GLOSSAIRE.md)
