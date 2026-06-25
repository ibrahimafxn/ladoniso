---
id: BPMN-JV
titre: Workflow — Publication au journal de vie (consentement image)
version: 1.0
date: 2026-05-29
référentiel: BPMN 2.0
owner: PO + Lead Dev
trace_us: [US-JV-01, US-JV-02, US-SEC-01]
trace_ef: [EF-JV-01, EF-JV-02, EF-JV-04, EF-SEC-02, EF-PUB-01, EF-PUB-02, EF-PUB-04]
---

# 📋 Workflow — Publication au journal de vie

> Workflow critique car il croise le **consentement image** (donnée à risque), la **validation direction** et la **diffusion limitée**. Toute publication non conforme = risque réglementaire majeur.

## 1. Acteurs (lanes BPMN)

| Lane | Acteur | Système |
|------|--------|---------|
| L1 | **Enseignant** (P2) | App mobile + web |
| L2 | **Système Donisô** | NestJS + Mongo + MinIO |
| L3 | **Directeur** (P3) | App web |
| L4 | **Parents de la classe** (P1) | App mobile (PWA + Capacitor R1.5) |

## 2. Diagramme principal

```mermaid
flowchart TD
    Start([Enseignant veut publier]) --> A1[Saisir texte<br/>+ ajouter photos]
    A1 --> A2{Photo enfant<br/>présente ?}

    A2 -->|Non| A5[Soumettre<br/>pour validation]
    A2 -->|Oui| A3[Système vérifie<br/>consentement image<br/>pour CHAQUE enfant]

    A3 --> A4{Tous les enfants<br/>ont consentement<br/>actif ?}
    A4 -->|Non| Err1[Refus côté UI<br/>+ listing enfants<br/>sans consentement]
    Err1 --> A1
    A4 -->|Oui| A5

    A5 --> S1[Statut: PENDING_DIRECTION<br/>Notif push directeur]
    S1 --> D1{Directeur consulte<br/>publication ?}

    D1 -->|SLA dépassé 24h| Esc1[Escalade : 2e notif<br/>+ rappel SMS direction]
    Esc1 --> D1

    D1 -->|Oui| D2{Conforme ?}
    D2 -->|Refus| D3[Saisir motif<br/>+ retour enseignant]
    D3 --> D4[Statut: REJECTED<br/>Notif enseignant]
    D4 --> End1([Workflow terminé])

    D2 -->|OK avec modif| D5[Demander modif<br/>+ commentaire]
    D5 --> A1

    D2 -->|Valider| D6[Statut: PUBLISHED<br/>publishedAt = now]
    D6 --> S2[Vérification finale<br/>consentements actifs<br/>RE-CHECK juste avant push]

    S2 --> S3{Consentements<br/>toujours actifs ?}
    S3 -->|Révoqué entre temps| Err2[Rejeter publication<br/>Notif enseignant<br/>Audit log]
    Err2 --> End1

    S3 -->|OK| S4[Push parents<br/>de la classe<br/>uniquement]
    S4 --> S5[Audit log<br/>destinataires + timestamp]
    S5 --> P1[Parents lisent<br/>+ marquent lu]
    P1 --> End2([Publication active])

    style A3 fill:#ff6b6b,stroke:#333,stroke-width:3px
    style S2 fill:#ff6b6b,stroke:#333,stroke-width:3px
    style D6 fill:#90EE90
    style End2 fill:#90EE90
    style Err1 fill:#ffcccc
    style Err2 fill:#ffcccc
    style D4 fill:#ffcccc
```

## 3. Sous-workflow — Révocation de consentement post-publication

```mermaid
flowchart TD
    P1[Parent révoque<br/>consentement image] --> S1[API: PUT /consentements/:id]
    S1 --> S2[Set revokedAt = now]
    S2 --> S3[Job batch:<br/>chercher toutes publications<br/>publiées contenant<br/>photo de cet enfant]
    S3 --> S4{Publications<br/>concernées ?}
    S4 -->|Non| End1([Aucune action])
    S4 -->|Oui| S5[Pour chaque publication]
    S5 --> S6{Toutes photos<br/>sont OK<br/>sans cet enfant ?}
    S6 -->|Oui| S7[Garder publication<br/>mais flagger photo enfant]
    S6 -->|Non| S8[Retirer publication<br/>du feed parent]
    S7 --> S9[Audit log<br/>+ purge cache CDN]
    S8 --> S9
    S9 --> S10[Notif parent :<br/>'votre demande<br/>a été prise en compte']
    S10 --> End2([Conformité art. 17 RGPD])
```

## 4. Diagramme de séquence (acteurs ↔ système)

```mermaid
sequenceDiagram
    autonumber
    actor Ens as Enseignant
    participant App as App Mobile/Web
    participant API as API NestJS
    participant DB as MongoDB
    participant MinIO as MinIO
    participant Queue as Bull Queue
    actor Dir as Directeur
    actor Par as Parents classe

    Ens->>App: Compose JV (texte + photos)
    App->>App: Sélection enfants (auto via tagging)
    App->>API: POST /journauxVie (draft)
    API->>DB: Insert journal (statut=DRAFT)
    API->>MinIO: Upload photos (URLs signées)
    API->>API: Vérif consentement image par enfant
    alt Consentement OK
        API-->>App: 201 Created
        Ens->>App: "Soumettre validation"
        App->>API: PUT /journauxVie/:id (statut=PENDING)
        API->>DB: Update statut
        API->>Queue: Push notif directeur
        Queue->>Dir: Push: "JV à valider"
        Dir->>App: Ouvre liste pending
        App->>API: GET /journauxVie?statut=PENDING
        API-->>App: Liste
        Dir->>App: Valide (ou rejette/demande modif)
        App->>API: PUT /journauxVie/:id (statut=PUBLISHED, validePar)
        API->>API: RE-CHECK consentements (anti-race)
        alt Consentements toujours OK
            API->>DB: Update + publishedAt
            API->>Queue: Push parents classe
            Queue->>Par: Push: "Nouvelle publication"
            Par->>App: Ouvre publication
            App->>API: GET /journauxVie/:id
            API->>DB: Mark lu
        else Consentement révoqué entre temps
            API->>DB: Rollback to REJECTED
            API->>Queue: Notif enseignant
        end
    else Consentement KO
        API-->>App: 422 + liste enfants sans consentement
    end
```

## 5. Règles de gestion appliquées

| Règle | Référence | Application BPMN |
|-------|-----------|------------------|
| Toute publication doit être validée par direction | RG-PUB-01 | Étape D1-D6 |
| Photo enfant nécessite consentement image vérifié | RG-PUB-02 | Étapes A3, S2 (re-check) |
| Diffusion limitée à la classe | RG-PUB-03 | Étape S4 (push parents classe uniquement) |
| Modération a posteriori possible | RG-PUB-04 | Sous-workflow révocation |
| SLA validation direction : 24h ouvré | RG-PUB-05 | Escalade Esc1 |
| Pas de contenu commercial | RG-PUB-06 | Modération (D2 conforme ?) |

## 6. États de la publication (cycle de vie)

```
DRAFT → PENDING_DIRECTION → PUBLISHED → (ARCHIVED post-année)
                          ↘ REJECTED (motif)
PUBLISHED ↘ FLAGGED_CONSENT_REVOKED → (retirée ou photo flaggée)
```

| État | Visible par | Modifiable par |
|------|------------|----------------|
| DRAFT | Enseignant | Enseignant |
| PENDING_DIRECTION | Enseignant + Direction | Enseignant (re-soumission) |
| PUBLISHED | Enseignant + Direction + Parents classe | Direction (retrait), Enseignant (modif → re-validation) |
| REJECTED | Enseignant + Direction | Enseignant (re-soumission) |
| ARCHIVED | Direction (read-only) | — |

## 7. Données impliquées

### Collection `journauxVie`
- `ecoleId` (multi-tenant — cf. RG-DATA-01)
- `classeId`, `enseignantId`, `texte`
- `photoIds[]` (références MediaPiece)
- `tagsEleves[]` (élèves identifiables sur photos)
- `statut`, `validePar`, `publishedAt`, `rejectedReason`
- `consentements_snapshot[]` (snapshot des consentements au moment de la publication — preuve audit)

### Collection `consentements` (lecture critique)
- Recherche par `eleveId + type=IMAGE_*` + `revokedAt == null`

### Collection `auditLogs`
- Toute transition d'état → ligne `auditLogs` avec acteur, diff, timestamp

## 8. Indicateurs

| KPI | Cible |
|-----|-------|
| Délai validation direction (médiane) | < 12h |
| % publications validées sans modification | ≥ 80% |
| Taux refus pour défaut de consentement | 0 (bloqué en amont) |
| Taux publications retirées après révocation | suivi |
| Délai retrait après révocation | < 5 min |

## 9. Tests à dériver

| TC | Scénario | Référence backlog |
|----|---------|-------------------|
| TC-JV-01 | Publication conforme → push parents | US-JV-01 |
| TC-JV-02 | Workflow validation direction | US-JV-02 |
| TC-JV-03 | Photo sans consentement → refus | US-SEC-01 |
| TC-JV-04 | Révocation consentement après publication → retrait | RG-PUB-04 + RGPD art. 17 |
| TC-JV-05 | Cross-tenant : enseignant école A ne peut pas publier sur classe école B | EF-MT |
| TC-JV-06 | Enseignant non titulaire classe ne peut pas publier | RBAC enseignant |
| TC-JV-07 | Diffusion strictement limitée à parents classe (anti cross-classe) | RG-PUB-03 |

## 10. Points d'attention sécurité

- ⚠️ **Race condition** : un parent peut révoquer son consentement entre la soumission et la publication. → re-check obligatoire à l'étape S2.
- ⚠️ **Cache CDN** : retirer une publication doit aussi purger les caches (sinon photo reste accessible via URL signée).
- ⚠️ **Audit log** : preuve juridique → tracer **qui a validé**, **quand**, **avec quels consentements valides**.
- ⚠️ **Anti-cross-tenant** : TenantGuard + RbacGuard à chaque endpoint.
- ⚠️ **Snapshot consentements** au moment de la publication = preuve juridique en cas de litige.

## Liens

- [US-JV-01](../../04-backlog/user-stories/US-JV-01-publication-activites.md)
- [US-JV-02](../../04-backlog/user-stories/US-JV-02-validation-direction.md)
- [US-SEC-01](../../04-backlog/user-stories/US-SEC-01-consentement-image.md)
- [EF-JV](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [REGLES_DE_GESTION §RG-PUB](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [AIPD-004 Photos](../../10-conformite/templates/aipd-AIPD-004-photos.md)
- [MODELE_DONNEES §3.6, §3.10](../MODELE_DONNEES.md)
- [ARCHITECTURE](../ARCHITECTURE.md)
