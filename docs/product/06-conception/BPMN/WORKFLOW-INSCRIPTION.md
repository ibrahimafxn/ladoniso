---
id: BPMN-INSCRIPTION
titre: Workflow — Inscription d'un élève + rattachement parent + consentements
version: 1.0
date: 2026-05-29
référentiel: BPMN 2.0
owner: PO + Lead Dev
trace_us: [EF-USR-04, EF-ELV, EF-AUTH-01, EF-SEC-02]
conformite: RGPD art. 8 (mineurs), Loi 2013-450 CI
---

# 📋 Workflow — Inscription élève + rattachement parent

> ⚠️ **PARTIELLEMENT CADUC (2026-08-18).** Ce diagramme décrit la saisie d'un
> dossier **papier** par la direction, telle qu'elle existait en mai 2026. La
> chaîne en vigueur part désormais d'un **dépôt en ligne par la famille**
> (portail public → dossier → instruction → entretien → inscription), décrite
> par [ADR-019](../adr/ADR-019-acces-famille-suivi-dossier.md) et les stories
> US-INS-15 à US-INS-21. Restent valables ici : la vérification du lien
> parent-enfant, le consentement du responsable légal et les opt-in
> notifications — mais le recueil des consentements a lieu à l'entretien de
> présentation (US-INS-19), plus au moment de la saisie.

> Workflow critique car il établit la **vérification du lien parent-enfant** (responsable légal), le **consentement parental** pour mineur (art. 8 RGPD) et configure les **opt-in/opt-out** notifications dès le départ.

## 1. Acteurs

| Lane | Acteur | Système |
|------|--------|---------|
| L1 | **Direction école** | Web direction |
| L2 | **Parent (responsable légal)** | App mobile / SMS / présence physique |
| L3 | **Système Donisô** | NestJS + Mongo |
| L4 | **Système SMS** | Opérateur (Orange / MTN / Moov) |

## 2. Diagramme principal

```mermaid
flowchart TD
    Start([Rentrée scolaire<br/>Dossier inscription papier reçu]) --> A1[Direction saisit<br/>fiche élève]

    A1 --> A2[Saisie identification :<br/>nom, prénom, sexe, dateNaissance,<br/>lieuNaissance, matriculeNational]

    A2 --> A3{Matricule national<br/>déjà existant ?}
    A3 -->|Oui, dans autre école| A4[⚠️ Alerte :<br/>élève déjà inscrit ailleurs<br/>→ procédure transfert]
    A4 --> A5[Workflow transfert<br/>séparé]
    A5 --> End0([Transfert traité])

    A3 -->|Non / cohérent| A6[Saisir classe + cycle<br/>+ anneeScol]
    A6 --> A7[Système crée élève<br/>statut: PENDING_PARENT]

    A7 --> B1[Saisir info parent(s) :<br/>nom, prénom, lien lien parental<br/>téléphone, email optionnel]

    B1 --> B2{Parent déjà compte Donisô<br/>(téléphone match) ?}

    B2 -->|Oui| B3[Système propose<br/>rattachement existant<br/>+ validation visuelle direction]
    B3 --> B4{Direction confirme<br/>même personne ?}
    B4 -->|Oui| C1[Lien parent-enfant créé<br/>statut: ACTIVE]
    B4 -->|Non| B5[Créer nouveau<br/>compte parent]

    B2 -->|Non| B5
    B5 --> C2[Créer compte parent<br/>statut: PENDING_ACTIVATION]

    C1 --> D1[Saisir consentements<br/>parent en présence direction]
    C2 --> D1

    D1 --> D2[Consentement T-001 scolarité :<br/>requis si mineur < 13 ans]
    D2 --> D3[Consentement T-004 image :<br/>optionnel, choix granulaire :<br/>aucune / classe / école]
    D3 --> D4{Élève a PAI ?<br/>(santé)}
    D4 -->|Oui| D5[Consentement T-008 santé :<br/>EXPLICITE + signature]
    D4 -->|Non| D6[Skip T-008]
    D5 --> D6

    D6 --> D7[Préférences notifications :<br/>opt-in push / SMS / email<br/>par défaut: push critique ON]
    D7 --> D8[Enregistrer consentements<br/>+ IP signature + horodatage]

    D8 --> E1{Compte parent<br/>existant ?}
    E1 -->|Oui| E2[Notif push parent :<br/>'Votre enfant a été rattaché<br/>à Donisô école X classe Y']
    E1 -->|Non| E3[SMS d'activation :<br/>lien magique + code OTP]

    E3 --> E4[Parent reçoit SMS<br/>+ ouvre lien]
    E4 --> E5[Parent crée mot de passe<br/>+ active compte]
    E5 --> E6{MFA recommandé ?<br/>(parent désire ?)}
    E6 -->|Oui| E7[Setup TOTP]
    E6 -->|Non| E8[Skip MFA optionnel parent]
    E7 --> F1[Statut parent: ACTIVE]
    E8 --> F1

    E2 --> F1
    F1 --> G1[Statut élève: ACTIVE<br/>Visible direction + parent + enseignant principal classe]

    G1 --> G2[Génération QR Code élève<br/>TTL 24h rotation]
    G2 --> G3[Notif parent :<br/>'Bienvenue ! Configurez vos préférences']

    G3 --> End1([Élève actif sur Donisô])

    style A4 fill:#ffcccc
    style D5 fill:#ff6b6b,stroke:#333,stroke-width:3px
    style D8 fill:#ADD8E6
    style End1 fill:#90EE90
```

## 3. Sous-workflow — Cas dégradés

### 3.1 Parent sans téléphone mobile
```mermaid
flowchart TD
    A[Parent sans tél mobile] --> B{Autre parent<br/>a un mobile ?}
    B -->|Oui| C[Second parent reçoit accès<br/>partagé avec mention]
    B -->|Non| D[Direction crée<br/>compte 'mode papier']
    D --> E[Direction relaye<br/>infos critiques par<br/>convocation papier]
    C --> End([Inscription complète])
    D --> End
```

### 3.2 Élève orphelin / tuteur légal
```mermaid
flowchart TD
    A[Élève sans parent classique] --> B{Type tuteur ?}
    B -->|Tuteur légal officiel| C[Saisir tuteur<br/>+ pièce officielle scannée]
    B -->|Famille élargie| D[Saisir personne référente<br/>+ document école]
    B -->|Institution éducative| E[Compte 'INSTITUTION'<br/>+ référent identifié]
    C --> F[Workflow standard<br/>avec tuteur = responsable légal]
    D --> F
    E --> F
```

### 3.3 Élève > 13 ans (compte personnel)
```mermaid
flowchart TD
    A[Élève > 13 ans] --> B[Workflow standard parent]
    B --> C[Option : créer compte<br/>élève personnel ?]
    C -->|Oui| D[Élève + responsable légal<br/>signent consentement éclairé]
    D --> E[Compte ELEVE créé<br/>droits lecture seule + messagerie]
    E --> End([Compte élève actif])
    C -->|Non| End
```

## 4. Diagramme de séquence

```mermaid
sequenceDiagram
    autonumber
    actor Dir as Direction
    participant App as Web direction
    participant API as API NestJS
    participant DB as MongoDB
    participant SMS as SMS Gateway
    actor Par as Parent

    Dir->>App: Ouvre formulaire inscription
    Dir->>App: Saisit fiche élève
    App->>API: POST /eleves (PENDING_PARENT)
    API->>API: Vérifier matricule national unique
    API->>DB: Insert élève
    Dir->>App: Saisit info parent
    App->>API: GET /users?phone=... (recherche existant)
    API-->>App: User exists OR not

    alt User exists
        App-->>Dir: Affiche profil + photo
        Dir->>App: Confirme rattachement
        App->>API: POST /eleve-parent-link
    else User new
        Dir->>App: Saisit consentements
        App->>API: POST /users (PARENT, PENDING_ACTIVATION)
        App->>API: POST /consentements (T-001, T-004, T-008?)
        API->>DB: Insert + audit log
        API->>SMS: Send activation SMS
        SMS->>Par: SMS reçu (lien + OTP)
        Par->>App: Clic lien → page activation
        Par->>API: POST /auth/activate (OTP + new password)
        API->>DB: Update PARENT (ACTIVE)
        API->>Par: Push welcome + onboarding
    end

    API->>DB: Update élève (ACTIVE) + génère QR
    API->>Par: Push : Élève actif
```

## 5. Règles de gestion appliquées

| Règle | Référence | Application |
|-------|-----------|-------------|
| Élève appartient à 1 classe à un T | RG-ELV-01 | Étape A6 |
| Au moins 1 responsable légal déclaré | RG-ELV-02 | Étape B1+ obligatoire |
| Max 2 responsables légaux | RG-ELV-03 | Validation côté UI |
| Matricule national unique | RG-ELV-04 | Étape A3 (check) |
| Pas d'inscription multi-écoles simultanée | RG-ELV-06 | Étape A3-A5 (transfert) |
| Consentement parent obligatoire (mineur) | RG-ELV-07 | Étapes D1-D8 |
| Élève > 13 ans : compte propre possible | RG-ELV-08 | Sous-workflow 3.3 |
| Vérification lien parent-enfant à inscription | RG-PAR-03 | Étape B3-B4 (direction valide) |
| Notif opt-in par défaut sur critiques | RG-PAR-04 | Étape D7 |
| Consentement image révocable | RG-PAR-06 | Pas dans ce workflow, mais préparé |

## 6. États

### Élève
```
PENDING_PARENT → ACTIVE → (INACTIVE en cas de transfert/départ) → ARCHIVED (post + 10 ans)
```

### Parent
```
(création) → PENDING_ACTIVATION → ACTIVE → (DEACTIVATED si demande)
```

### Lien parent-enfant
```
PENDING_VALIDATION → ACTIVE → (REVOQUE si tutelle change)
```

## 7. Consentements collectés (snapshot)

À l'inscription, **collection obligatoire** :

| Consentement | Statut par défaut | Modifiable à tout moment ? |
|--------------|-------------------|--------------------------|
| T-001 Scolarité (base légale mission service public) | Information uniquement | N/A (base légale) |
| T-004 Image classe | OPT-IN explicite obligatoire | Oui |
| T-004 Image école (publique) | OPT-IN explicite obligatoire | Oui |
| T-007 Notifications push | OPT-IN (recommandé) | Oui |
| T-007 Notifications SMS | OPT-IN (recommandé pour critiques) | Oui |
| T-007 Notifications email | OPT-OUT (si email fourni) | Oui |
| T-008 Santé PAI | **EXPLICITE + signature** (si PAI) | Oui |

## 8. Données impliquées

### Insertion `eleves`
Voir [MODELE_DONNEES §3.4](../MODELE_DONNEES.md).

### Insertion `users` (parent)
Voir §3.2.

### Insertion `consentements` (1 par type)
- `ecoleId`, `eleveId`, `donneParUserId`, `type`, `valeur`, `date`, `ipSignature`

### Audit logs
- Création élève
- Création parent
- Création chaque consentement
- Activation parent (lien magique)
- Génération QR

## 9. Indicateurs

| KPI | Cible |
|-----|-------|
| Temps inscription d'1 élève (direction) | < 5 min |
| Taux d'activation parent post-SMS | ≥ 90% à J+7 |
| Délai SMS reçu | < 1 min |
| Taux d'erreur matricule duplicate | 0 (bloqué) |
| Taux de complétude consentements | 100% (obligatoire saisie) |

## 10. Tests à dériver

| TC | Scénario |
|----|---------|
| TC-INSC-01 | Inscription élève + parent existant |
| TC-INSC-02 | Inscription élève + nouveau parent + SMS activation |
| TC-INSC-03 | Matricule national déjà existant → procédure transfert |
| TC-INSC-04 | 2 responsables légaux saisis |
| TC-INSC-05 | Consentement T-008 santé obligatoirement explicite |
| TC-INSC-06 | Élève > 13 ans crée compte personnel |
| TC-INSC-07 | Parent sans téléphone → mode papier |
| TC-INSC-08 | Cross-tenant : direction école A ne peut inscrire élève en école B |
| TC-INSC-09 | QR Code élève généré et fonctionnel |
| TC-INSC-10 | Activation parent : OTP correct/incorrect |
| TC-INSC-11 | Audit logs complets sur tout le parcours |

## 11. Points d'attention

- ⚠️ **Vérification d'identité parent** : la direction doit s'assurer en présentiel ou par documentation que la personne enregistrée est bien le responsable légal. Aucune vérification automatique côté système.
- ⚠️ **Documents officiels scannés** : envisager R1.5 (carte d'identité parent + extrait de naissance enfant) pour preuve renforcée.
- ⚠️ **Bug consentement** : si interruption pendant D1-D8, ne pas activer l'élève (rollback transaction).
- ⚠️ **Données mineurs** : RGPD art. 8 et Loi 2013-450 imposent procédure renforcée → mentions claires.
- ⚠️ **SMS** : coût pris en charge par l'école (RG-NOTIF-04, C-ECO-01).
- ⚠️ **Audit légal** : ce workflow doit être tracé intégralement (responsabilité légale en cas de litige).

## Liens

- [EF-USR-04, EF-ELV](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [REGLES_DE_GESTION §RG-ELV, §RG-PAR](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [RGPD §6 (mineurs)](../../10-conformite/RGPD.md)
- [AIPD-001](../../10-conformite/templates/aipd-AIPD-001-scolarite.md)
- [AIPD-008](../../10-conformite/templates/aipd-AIPD-008-sante-pai.md)
- [MODELE_DONNEES §3.4, §3.10](../MODELE_DONNEES.md)
