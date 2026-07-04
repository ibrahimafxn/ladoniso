---
id: BPMN-BULL
titre: Workflow — Génération et validation d'un bulletin trimestriel
version: 1.0
date: 2026-05-29
référentiel: BPMN 2.0
owner: PO + Pédagogue conseil + Lead Dev
trace_us: [EF-BULL-01 à 05]
conformite: DECO_MENA
---

# 📋 Workflow — Bulletin trimestriel (format DECO)

> Workflow critique car le bulletin est un **document officiel** reconnu par la DECO. Toute erreur impacte l'orientation scolaire de l'élève.

## 1. Acteurs

| Lane | Acteur | Système |
|------|--------|---------|
| L1 | **Enseignant matière** | Web direction |
| L2 | **Enseignant principal classe** | Web direction |
| L3 | **Direction école** | Web direction |
| L4 | **Système Donisô** | NestJS + Mongo + MinIO |
| L5 | **Parents** | App mobile |
| L6 | **DREN/IEPP/DPS** | API SIGE (R1.5+) |

## 2. Diagramme principal

```mermaid
flowchart TD
    Start([Fin de trimestre approche]) --> A1[Système : générer<br/>structure bulletin vide<br/>pour chaque élève]
    A1 --> A2[Statut: DRAFT]
    A2 --> B1[Pour chaque matière]
    B1 --> B2[Enseignant matière<br/>saisit notes + appréciations]
    B2 --> B3[Validation enseignant<br/>matière statut: SUBMITTED]
    B3 --> C1{Toutes matières<br/>validées ?}
    C1 -->|Non| B1
    C1 -->|Oui| D1[Enseignant principal<br/>contrôle cohérence]

    D1 --> D2{Tout cohérent ?}
    D2 -->|Non| D3[Demande correction<br/>enseignant matière]
    D3 --> B2
    D2 -->|Oui| D4[Statut: PENDING_DIRECTION<br/>+ système calcule<br/>moyenne générale + rang]

    D4 --> E1[Direction consulte<br/>bulletin pour validation]
    E1 --> E2{Direction conseil<br/>de classe ?}

    E2 -->|Décision conseil| E3[Direction saisit<br/>décision conseil]
    E3 --> E4{Décision}
    E4 -->|Admis| F1[Statut: VALIDE]
    E4 -->|Redouble| F1
    E4 -->|Autre| F1

    E2 -->|Refus / modif| E5[Demande modification<br/>à enseignant principal]
    E5 --> D1

    F1 --> S1[Système verrouille<br/>les notes]
    S1 --> S2[Génération PDF<br/>format DECO]
    S2 --> S3[QR Code authenticité<br/>signature direction]
    S3 --> S4[Upload MinIO<br/>+ archivage]
    S4 --> S5[Statut: PUBLIE]
    S5 --> S6[Notif parents :<br/>'Bulletin disponible']

    S6 --> P1[Parents consultent<br/>PDF + résumé]
    P1 --> End1([Bulletin officiel publié])

    S5 -.->|Asynchrone| Z1[Job batch<br/>remontée SIGE/DPS<br/>R1.5+]

    style A1 fill:#FFE4B5
    style F1 fill:#90EE90
    style S2 fill:#ADD8E6
    style End1 fill:#90EE90
```

## 3. Sous-workflow — Génération PDF DECO

```mermaid
flowchart TD
    Start([Statut: VALIDE]) --> P1[Récupérer données :<br/>élève + matières + notes<br/>+ moyennes + appréciations]
    P1 --> P2[Récupérer info école :<br/>en-tête officiel<br/>logo MENET + école]
    P2 --> P3[Calculer rang<br/>+ moyenne classe<br/>+ comparaison]
    P3 --> P4[Render template PDF<br/>conforme arrêté DECO]
    P4 --> P5[Générer QR code<br/>authenticité<br/>signed payload]
    P5 --> P6[Ajouter filigrane<br/>'Bulletin officiel - Donisô']
    P6 --> P7[Calculer hash SHA-256<br/>du PDF]
    P7 --> P8[Stocker PDF + hash<br/>MinIO bucket bulletins-pdf]
    P8 --> P9[URL signée TTL 24h<br/>pour parent]
    P9 --> End([PDF disponible])
```

## 4. Diagramme de séquence

```mermaid
sequenceDiagram
    autonumber
    actor EM as Enseignant Matière
    actor EP as Enseignant Principal
    actor Dir as Direction
    participant API as API NestJS
    participant DB as MongoDB
    participant PDF as PDF Service
    participant MinIO as MinIO
    actor Par as Parent

    Note over API,DB: J-15 fin trimestre
    API->>DB: Crée bulletins DRAFT (job nightly)

    EM->>API: GET bulletins (matière X, classe Y)
    EM->>API: PUT bulletin/:id (note + apprec)
    API->>DB: Update + audit log
    EM->>API: PUT bulletin/:id (statut=SUBMITTED matière X)

    EP->>API: GET bulletins (classe Y)
    Note right of EP: Vérifie cohérence inter-matières
    EP->>API: PUT bulletin (statut=PENDING_DIRECTION)
    API->>API: Calcule moyenne générale + rang

    Dir->>API: GET pending (classe Y)
    Dir->>API: Valide tous OU demande modif

    alt Validation conseil de classe
        Dir->>API: PUT bulletin (decisionConseil)
        Dir->>API: PUT bulletin (statut=VALIDE)
        API->>DB: Lock notes (immuable)
        API->>PDF: Génère PDF DECO
        PDF->>MinIO: Upload PDF + hash
        PDF-->>API: pdfUrl + qrAuthCode
        API->>DB: Update statut=PUBLIE + pdfUrl
        API->>Par: Push notif 'Bulletin disponible'
        Par->>API: GET bulletin/:id (PDF URL signée)
    end

    Note over API: Async R1.5+
    API->>API: Job SIGE : push agrégé DPS
```

## 5. Règles de gestion appliquées

| Règle | Référence | Application |
|-------|-----------|-------------|
| Bulletin trimestriel (3/an) | RG-BULL-01 | Cycle J-15 fin trimestre |
| Génération auto après validation conseil | RG-BULL-02 | Étape F1 → S2 |
| Format DECO obligatoire | RG-BULL-03 + DECO_MENA | Sous-workflow PDF |
| QR code authenticité | RG-BULL-04 | Étape S3 |
| Archivage 10 ans minimum | RG-BULL-05 | MinIO bucket lifecycle |
| Notif parent à publication | RG-BULL-06 | Étape S6 |
| Verrouillage notes après validation conseil | RG-NOT-06 | Étape S1 |
| Modif post-publication = trace audit | RG-NOT-05 | auditLogs |

## 6. États du bulletin

```
DRAFT → SUBMITTED (par matière) → PENDING_DIRECTION → VALIDE → PUBLIE → ARCHIVED (post-année)
                                ↘ REJECTED (demande correction)
```

## 7. Champs critiques (cf. conformité DECO)

Voir [DECO_MENA §3](../../10-conformite/DECO_MENA.md) pour la liste complète. Synthèse :

| Section | Contenu |
|---------|---------|
| En-tête institutionnel | République CI + MENET-FP + logos |
| Identification élève | Nom, prénom, sexe, date naissance, lieu, matricule |
| École | Nom, code, DREN, IEPP |
| Période | Année scolaire, trimestre |
| Par matière | Note, coef, moyenne, rang, appréciation, signature prof |
| Synthèse | Moyenne générale, rang général, total points |
| Décision | Conseil de classe (admis/redouble/etc.) |
| Signatures | Enseignant principal, directeur |
| Authenticité | QR code + signature numérique |

## 8. Données

### Collection `bulletins`
Voir [MODELE_DONNEES §3.8](../MODELE_DONNEES.md).

Champs spécifiques workflow :
- `statut` : DRAFT / SUBMITTED / PENDING_DIRECTION / VALIDE / PUBLIE / ARCHIVED
- `notes[].validePar` : enseignant matière qui a soumis
- `lockedAt` : datetime du verrouillage post-validation
- `pdfUrl` : URL MinIO
- `qrAuthCode` : code de vérification
- `pdfHash` : SHA-256 anti-tampering

### Audit log obligatoire
- Création DRAFT
- Saisie chaque note (qui, quand, valeur précédente)
- Validation matière
- Validation principal
- Décision conseil de classe
- Publication
- Toute modif post-validation (rare, audit renforcé)

## 9. Indicateurs

| KPI | Cible |
|-----|-------|
| Délai génération PDF | < 5s |
| Délai entre validation et notif parent | < 1 min |
| Taux bulletins validés sans correction | ≥ 80% |
| % bulletins publiés avant date butoir DECO | 100% |
| Erreurs de calcul moyenne / rang | 0 |

## 10. Tests à dériver

| TC | Scénario |
|----|---------|
| TC-BULL-01 | Saisie note enseignant matière |
| TC-BULL-02 | Calcul automatique moyenne pondérée (coef) |
| TC-BULL-03 | Calcul rang dans classe |
| TC-BULL-04 | Verrouillage post-validation conseil |
| TC-BULL-05 | Génération PDF format DECO conforme |
| TC-BULL-06 | QR Code authenticité valide |
| TC-BULL-07 | Notif parent à publication |
| TC-BULL-08 | Cross-tenant : enseignant école A ne peut valider école B |
| TC-BULL-09 | Modification post-publication tracée (audit) |
| TC-BULL-10 | Format adapté par cycle (maternelle vs primaire vs secondaire) |

## 11. Points d'attention

- ⚠️ **Conformité DECO** : la validation officielle DECO (M7 — voir [JALONS_LIVRABLES](../../05-roadmap/JALONS_LIVRABLES.md)) conditionne le caractère "officiel" du bulletin.
- ⚠️ **Verrouillage immuable** : après validation conseil, notes en lecture seule pour préserver intégrité.
- ⚠️ **Modification d'urgence** : si erreur grave détectée, procédure formelle (audit + signatures multiples).
- ⚠️ **Performance** : génération PDF en batch nuit pour ne pas saturer (job Bull).
- ⚠️ **Maternelle** : pas de notes, format compétences PEC (template différent).
- ⚠️ **Lycée séries** : adaptation barème selon série (A, C, D, etc.).

## Liens

- [EF-BULL](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [REGLES_DE_GESTION §RG-BULL, §RG-NOT](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [DECO_MENA §3](../../10-conformite/DECO_MENA.md)
- [MODELE_DONNEES §3.8](../MODELE_DONNEES.md)
- [WORKFLOW-PUBLICATION-JV](WORKFLOW-PUBLICATION-JV.md) (pattern de validation similaire)
- [JALONS_LIVRABLES M7](../../05-roadmap/JALONS_LIVRABLES.md)
