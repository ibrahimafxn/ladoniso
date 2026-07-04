---
id: C4-CONTEXTE
titre: Diagramme C4 — Niveau 1 (Contexte)
version: 1.0
date: 2026-05-29
référentiel: C4 Model (Simon Brown)
owner: Lead Dev + Architecte
---

# 🌍 C4 Niveau 1 — Contexte système

> Vue système d'ensemble : qui interagit avec Donisô, et avec quels systèmes externes Donisô dialogue.

## 1. Diagramme

```mermaid
C4Context
    title Diagramme de contexte — Donisô

    Person(parent, "Parent / Responsable légal", "Suit la scolarité de son enfant, reçoit les alertes, communique avec l'école")
    Person(enseignant, "Enseignant", "Saisit présences, publie carnet et journal de vie, communique parents")
    Person(directeur, "Directeur d'école", "Pilote l'école, valide publications, supervise bulletins")
    Person(atsem, "ATSEM (maternelle)", "Saisit observations enfants, suit repas/sieste, gère santé PAI")
    Person(eleve, "Élève (>13 ans)", "Consulte ses notes, son carnet, ses messages")
    Person(iepp, "IEPP / DREN", "Pilote sa circonscription / région, consolide indicateurs")
    Person(ministere, "Cabinet ministère / DGPE / DPS", "Pilotage national, statistiques, politique éducative")
    Person(disi, "DISI", "Sécurité, infrastructure, supervision technique")

    System(doniso, "Donisô", "ENT scolaire multi-tenant souverain Côte d'Ivoire")

    System_Ext(sige, "SIGE / DPS", "Système national MENET de gestion éducative")
    System_Ext(deco, "DECO", "Direction des Examens et Concours — format bulletins officiels")
    System_Ext(artci, "ARTCI", "Autorité de Régulation des Télécommunications de Côte d'Ivoire")
    System_Ext(sms, "Opérateurs SMS", "Orange CI / MTN CI / Moov Africa")
    System_Ext(push, "Push notification services", "Firebase Cloud Messaging (Android) / APNs (iOS)")
    System_Ext(money, "Mobile Money", "Wave / Orange Money / MTN Money (R1.5+)")
    System_Ext(email, "Email transactionnel", "SMTP self-hosted CI")

    Rel(parent, doniso, "Utilise", "HTTPS mobile/web")
    Rel(enseignant, doniso, "Utilise", "HTTPS mobile/web")
    Rel(directeur, doniso, "Utilise", "HTTPS web")
    Rel(atsem, doniso, "Utilise", "HTTPS mobile")
    Rel(eleve, doniso, "Consulte", "HTTPS web/mobile")
    Rel(iepp, doniso, "Pilote", "HTTPS web")
    Rel(ministere, doniso, "Pilote", "HTTPS web")
    Rel(disi, doniso, "Supervise", "HTTPS admin")

    Rel(doniso, sige, "Exporte effectifs, présences, bulletins", "REST API v1")
    Rel(sige, doniso, "Fournit référentiels écoles, calendrier", "REST API DPS")
    Rel(doniso, deco, "Conforme format bulletins", "PDF + QR validation")
    Rel(doniso, artci, "Déclarations + notifications violation 72h", "Portail + email")
    Rel(doniso, sms, "Envoie SMS notifications", "REST API")
    Rel(doniso, push, "Envoie push notifications", "HTTPS/gRPC")
    Rel(doniso, money, "Initie paiements + webhooks", "REST API + webhook")
    Rel(doniso, email, "Envoie emails transactionnels", "SMTP")
```

## 2. Vue narrative

### 2.1 Mission de Donisô
Connecter en temps réel les **8 catégories d'acteurs** de l'écosystème éducatif ivoirien autour de la scolarité d'un enfant, dans le respect de la souveraineté nationale et de la protection des données personnelles.

### 2.2 Acteurs principaux

| Acteur | Rôle | Volume cible R3.0 |
|--------|------|-------------------|
| Parent | Premier bénéficiaire de la valeur produite | ~800 K |
| Enseignant | Premier producteur de valeur (saisies) | ~50 K |
| Directeur | Pilote local + modération | ~16 K |
| ATSEM | Spécialiste maternelle | ~5 K |
| Élève (>13 ans) | Bénéficiaire direct | ~500 K |
| IEPP/DREN | Pilotage intermédiaire | ~150 |
| Ministère | Pilotage national | ~50 |
| DISI | Supervision technique | ~10 |

### 2.3 Systèmes externes

| Système | Rôle | Criticité |
|---------|------|-----------|
| **SIGE / DPS** | Interopérabilité ministère | 🔴 Critique |
| **DECO** | Format bulletins officiels | 🔴 Critique |
| **ARTCI** | Conformité données personnelles | 🔴 Critique |
| **Opérateurs SMS** | Notifications fallback | 🔴 Critique |
| **FCM / APNs** | Push notifications | 🟠 Important |
| **Mobile Money** | Paiements (R1.5+) | 🟠 Important |
| **Email** | Communications transactionnelles | 🟢 Standard |

## 3. Limites du système

### 3.1 Inclus
- Gestion scolaire complète (présences, notes, bulletins, communication)
- Multi-tenant strict (cloisonnement écoles)
- Pilotage à tous les niveaux (école → ministère)
- Conformité ARTCI / RGPD
- Mobile-first + offline

### 3.2 Exclu
- Apprentissage en ligne (LMS) — pas un MOOC
- Gestion RH école (paie, contrats) — domaine RH dédié
- Comptabilité école (au-delà des paiements scolarité)
- Application LMS / contenus pédagogiques
- Mise en relation parents-tuteurs externes

## 4. Hypothèses & contraintes contextuelles

- **Souveraineté** : toutes les données hébergées en CI
- **Hétérogénéité réseau** : 3G dégradée majoritaire, coupures fréquentes
- **Diversité utilisateurs** : du parent illettré au cabinet ministériel
- **Cycle scolaire CI** : 3 trimestres (sept-juillet)
- **Régulation** : Loi 2013-450 + RGPD (référence) + cadre ARTCI

## 5. Vue géographique

```mermaid
flowchart TB
    subgraph CI[Côte d'Ivoire]
        subgraph Abidjan[Abidjan]
            DC1[Site primaire<br/>Donisô]
        end
        subgraph Bouake[Bouaké]
            DC2[Site DR<br/>Donisô]
        end
        subgraph Ecoles[16 000 écoles à terme]
            E1[Écoles pilote<br/>Yamoussoukro]
            E2[Écoles R1.5<br/>3 écoles]
            E3[Écoles R2.0<br/>10 DREN]
            E4[Écoles R3.0<br/>500+]
        end
    end

    subgraph SaaS[Services tiers hors CI]
        FCM_G[Google FCM]
        APNs_A[Apple APNs]
        Wave[Wave HQ]
    end

    DC1 <-->|Réplication| DC2
    Ecoles --> DC1
    DC1 -.->|Tokens uniquement<br/>pas de PII| FCM_G
    DC1 -.->|Tokens uniquement<br/>pas de PII| APNs_A
    DC1 -->|Paiements anonymisés| Wave

    style DC1 fill:#90EE90
    style DC2 fill:#FFE4B5
```

## 6. Cycle de vie système

| Phase | Période | État du système |
|-------|---------|----------------|
| Build | 2026-Q1-Q2 | Développement intensif |
| Pré-prod | 2026-Q3 | Tests internes + audit |
| Pilote (R1.0) | 2026-Q3-Q4 | 1 école, suivi rapproché |
| Extension (R1.5/R2.0) | 2027 | 4 → 13 écoles, multi-DREN |
| Scale (R2.5/R3.0) | 2028+ | 50 → 500+ écoles |
| Maturité (R3.x) | 2029+ | National stable |

## 7. Liens

- [C4 CONTAINER](CONTAINER.md) — niveau 2
- [ARCHITECTURE (vue détaillée intégrée)](../ARCHITECTURE.md)
- [INTEGRATIONS](../INTEGRATIONS.md) — détail systèmes externes
- [Personas](../../03-personas-parcours/INDEX.md)
- [CHARTE_PROJET](../../00-pilotage-projet/CHARTE_PROJET.md)
