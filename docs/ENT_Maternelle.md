# ENT Maternelle — École de Bamako (Mali)

## Document de Conception Détaillée

> **Document vivant** — Ce fichier évolue à chaque sprint. Toute nouvelle fonctionnalité impliquant un traitement de données doit faire l'objet d'une analyse préalable (*privacy by design*).

---

## Métadonnées du projet

| Champ | Valeur |
| --- | --- |
| **Nom du projet** | ENT Maternelle Bamako |
| **Client** | École maternelle — Bamako, Mali |
| **Version doc** | 1.3 |
| **Date création** | 20/03/2026 |
| **Responsable technique** | À définir |
| **Statut** | Initialisation |

---

## Règles de développement (non négociables)

```
✅ Coverage tests unitaires    ≥ 85%
✅ Coverage tests API          ≥ 90%
✅ Push GitHub                 Respecter uniquement le .gitignore
```

Ces trois règles sont des **prérequis bloquants** avant tout push sur la branche principale.

---

## 1. Contexte et spécificités du projet

### 1.1 Contexte local — Bamako, Mali

Ce projet est adapté au contexte malien avec les spécificités suivantes :

- **Langue principale de l'interface** : Français (langue officielle d'enseignement au Mali)
- **Connectivité** : Réseau parfois instable — l'application doit supporter un mode hors-ligne partiel (PWA)
- **Terminaux** : Smartphones Android dominants, tablettes et PC en salle des maîtres
- **Électricité** : Coupures possibles — états de session persistants côté client
- **Hébergement** : Serveur localisé en Afrique de l'Ouest (ADACEL ou équivalent certifié) OU hébergeur européen avec clause contractuelle de localisation des données

### 1.2 Population concernée

| Acteur | Rôle dans l'ENT | Niveau d'accès |
| --- | --- | --- |
| Enfants (2–6 ans) | N'interagissent **jamais** directement | — |
| Parents / tuteurs légaux | Intermédiaires exclusifs | Lecture + consentements |
| Enseignants | Utilisateurs principaux | Lecture/Écriture (classe) |
| Direction / Directeur | Administration pédagogique | Lecture/Écriture (école) |
| Personnel de service (ATSEM) | Saisie présences, cantine | Saisie partielle |
| Administrateur système | Gestion technique | Accès complet technique |

### 1.3 Périmètre fonctionnel — Modules

| Module | Description | Priorité Sprint |
| --- | --- | --- |
| **Authentification & Rôles** | SSO, MFA, RBAC | Sprint 1 |
| **Gestion des élèves** | Dossier, section, inscription | Sprint 1 |
| **Santé / PAI** | Allergies, pathologies, traitements | Sprint 2 |
| **Famille** | Responsables légaux, contacts, situation | Sprint 2 |
| **Droits à l'image** | Gestion consentements photos/vidéos | Sprint 2 |
| **Vie scolaire** | Présences, absences, cantine | Sprint 3 |
| **Pédagogie** | Portfolio enfant, suivi des acquis | Sprint 3 |
| **PWA Offline** | Mode hors-ligne partiel (présences, lecture) | Sprint 3 |
| **Communication** | Messagerie école–famille, agenda, notifications | Sprint 4 |
| **Administration RGPD** | Registre traitements, exports, purges | Sprint 4 |
| **Journaux & Audit** | Traçabilité des accès | Sprint 4 |

---

## 2. Architecture technique

### 2.1 Stack technologique

| Couche | Technologie | Justification |
| --- | --- | --- |
| **Frontend** | Angular 19+ + TypeScript | PWA, offline-first, Signals, architecture standalone |
| **Backend** | NestJS (Node.js) | Modules, decorators, compatible Angular DI |
| **Base de données** | MongoDB 7 (via Mongoose) | Schémas flexibles, documents imbriqués |
| **Cache** | Redis | Sessions, rate limiting |
| **Stockage fichiers** | MinIO (S3-compatible) | Photos isolées par établissement |
| **Authentification** | Keycloak (OIDC) | SSO, MFA, RBAC |
| **Chiffrement clés** | HashiCorp Vault | Gestion clés AES-256 |
| **CI/CD** | GitHub Actions | Tests automatiques avant merge |
| **Conteneurisation** | Docker + Docker Compose | Déploiement reproductible |
| **Monitoring** | Grafana + Prometheus | Alertes, métriques |
| **Logs** | Loki ou ELK Stack | Traçabilité 12 mois |
| **Offline client** | Angular Service Worker + IndexedDB | Mode hors-ligne partiel |

### 2.2 Architecture globale

```
┌─────────────────────────────────────────────────────┐
│                    CLIENTS                          │
│  [Navigateur PWA]  [App Mobile]  [Tablet Direction] │
│       │                                             │
│  [Service Worker + IndexedDB]  ← mode offline       │
└──────────────────────┬──────────────────────────────┘
                       │ HTTPS / TLS 1.3
┌──────────────────────▼──────────────────────────────┐
│               API GATEWAY / NGINX                   │
│         WAF · Rate Limiting · HSTS                  │
└──────────────────────┬──────────────────────────────┘
                       │
        ┌──────────────┼──────────────┐
        ▼              ▼              ▼
   [Auth Service]  [API REST]   [WebSocket]
   (Keycloak)     (NestJS)     (Notifications)
        │              │
        ▼              ▼
   [Redis Cache]  [MongoDB 7]
                       │
                  [MinIO S3]      [HashiCorp Vault]
                  (Photos)        (Clés AES-256)
```

### 2.3 Sécurité des données — Chiffrement

| Niveau | Méthode | Périmètre |
| --- | --- | --- |
| **Transit** | TLS 1.3 + HSTS | Toutes les connexions |
| **Repos (sensible)** | AES-256 (KMS Vault) | Santé, photos, documents |
| **Repos (standard)** | Chiffrement disque | Toutes les données |
| **Pseudonymisation** | UUID techniques dissociés | Identités ↔ données techniques |
| **Multi-tenant** | DB + S3 isolés par école | Cloisonnement strict |

### 2.4 Authentification et contrôle d'accès

```
Authentification :
  - OpenID Connect (OIDC) via Keycloak
  - MFA obligatoire : Enseignants, ATSEM, Directeur, Admin
  - Sessions JWT : 8h (actif) / 24h (inactif)
  - Mots de passe : 12 car. min, complexité, rotation annuelle, historique 10

Rôles RBAC (5 rôles) :
  PARENT > ENSEIGNANT > ATSEM > DIRECTEUR > ADMIN
```

### 2.5 Matrice des droits d'accès

| Donnée | Parent | Enseignant | ATSEM | Directeur | Admin |
| --- | --- | --- | --- | --- | --- |
| Dossier son enfant | Lecture | Lecture | — | Lect./Écrit. | Audit |
| Santé / PAI | — | Lecture | — | Lect./Écrit. | — |
| Photos enfant | Lecture | Lect./Écrit. | — | Lect./Écrit. | — |
| Tous élèves classe | — | Lecture | Lecture (partiel) | Lect./Écrit. | — |
| Présences/absences | Lecture (son enfant) | Lect./Écrit. | Saisie | Lect./Écrit. | — |
| Messagerie | Envoi/réception | Envoi/réception | Envoi/réception | Lecture | — |
| Journaux d'accès | — | — | — | Lecture | Complet |
| Config. système | — | — | — | Partielle | Complète |

### 2.6 Mode hors-ligne (PWA Offline — minimal)

**Périmètre offline couvert :**

| Fonctionnalité | Offline disponible | Stratégie |
| --- | --- | --- |
| Liste des élèves de la classe | ✅ Lecture seule | Cache IndexedDB, refresh au login |
| Saisie présences/absences | ✅ Queue locale | Sync auto au retour réseau |
| Consultation dossier élève (base) | ✅ Lecture seule | Cache IndexedDB |
| Messagerie | ❌ Non disponible | Réseau requis |
| Upload photos | ❌ Non disponible | Réseau requis |
| Données santé/PAI | ❌ Non disponible | Sécurité : pas de stockage local chiffré en v1 |

**Stratégie Service Worker :**

```
Assets statiques (JS, CSS, fonts)  → Cache-first (stale-while-revalidate)
API /eleves (liste classe)         → Network-first + fallback IndexedDB
API /presences (saisie)            → Queue offline → sync POST au retour réseau
Autres API                         → Network-only (échec gracieux avec message UI)
```

**Sync queue (présences offline) :**

```typescript
// Flux de synchronisation
1. Enseignant saisit présences → stockées en IndexedDB (queue)
2. Indicateur UI "mode hors-ligne" visible en permanence
3. Retour réseau détecté → sync automatique en arrière-plan
4. Conflit (saisie doublon sur même date/élève) → last-write-wins côté serveur
5. Confirmation UI après sync réussie
```

**Implémentation :**
- `@angular/pwa` — Service Worker généré automatiquement
- `ngsw-config.json` — configuration des stratégies de cache
- `IndexedDB` via `idb` (lib légère) — stockage local élèves + queue présences
- Indicateur de connectivité : `navigator.onLine` + événements `online`/`offline`
- Pas de mode offline pour les données sensibles (santé, PAI) en v1

---

## 3. Modèle de données

### 3.1 Schémas Mongoose (MongoDB)

> MongoDB est utilisé avec Mongoose. Les données sensibles (santé, situation familiale) sont chiffrées au niveau applicatif avant persistance. Chaque collection est isolée par `ecoleId` (multi-tenant).

```typescript
// eleve.schema.ts
{
  _id: ObjectId,
  ecoleId: ObjectId,          // isolation multi-tenant
  prenom: String,
  nom: String,
  dateNaissance: Date,
  sectionId: ObjectId,
  photoUrl: String,           // URL signée MinIO
  actif: Boolean,
  // Données sensibles chiffrées AES-256 (subdocument)
  sante: {
    allergies: String,        // chiffré
    pathologies: String,      // chiffré
    traitements: String,      // chiffré
    medecinContact: String,   // chiffré
    updatedAt: Date
  },
  responsablesLegaux: [{
    type: String,             // pere | mere | tuteur
    prenom: String,
    nom: String,
    telephone: String,
    email: String,
    situationFamiliale: String, // chiffrée
    autoritéParentale: Boolean
  }],
  consentementImage: {
    accord: Boolean,
    dateSignature: Date,
    fichierSigneUrl: String,
    dateRetrait: Date         // null si actif
  },
  createdAt: Date,
  updatedAt: Date
}

// presence.schema.ts
{
  _id: ObjectId,
  ecoleId: ObjectId,
  eleveId: ObjectId,
  date: Date,
  statut: String,             // present | absent | justifie | cantine
  note: String,
  saisiPar: ObjectId,         // userId
  createdAt: Date
}

// message.schema.ts
{
  _id: ObjectId,
  ecoleId: ObjectId,
  expediteurId: ObjectId,
  destinataireId: ObjectId,
  sujet: String,
  corps: String,              // chiffré au repos
  lu: Boolean,
  createdAt: Date,
  expireAt: Date              // TTL index MongoDB — purge auto 1 an
}

// journal-acces.schema.ts
{
  _id: ObjectId,
  ecoleId: ObjectId,
  userId: ObjectId,
  action: String,             // enum : LOGIN | ACCESS_SANTE | EXPORT | DELETE | ...
  ressource: String,
  ipAddress: String,
  userAgent: String,
  timestamp: Date,
  alerteGeneree: Boolean
}
// Index TTL : expireAfterSeconds: 31536000 (12 mois)
```

### 3.2 Index MongoDB essentiels

```typescript
// Performance + isolation multi-tenant
eleve:          { ecoleId: 1, actif: 1 }
eleve:          { ecoleId: 1, sectionId: 1 }
presence:       { ecoleId: 1, eleveId: 1, date: -1 }
presence:       { ecoleId: 1, date: -1 }               // saisie bulk par classe
message:        { expireAt: 1 }                         // TTL index
journalAcces:   { timestamp: 1 }                        // TTL index (12 mois)
journalAcces:   { ecoleId: 1, userId: 1, timestamp: -1 }
```

### 3.3 Durées de conservation (automatisées)

| Donnée | Conservation active | Archivage | Purge |
| --- | --- | --- | --- |
| Dossier scolaire | Durée scolarité | 5 ans | Automatique |
| Santé / PAI | Année scolaire | Non archivé | Purge annuelle |
| Photos / droits image | Durée consentement | Non archivé | Sur retrait |
| Présences / absences | Année + 1 an | 3 ans (stats anonymes) | Anonymisation |
| Journaux d'accès | — | 6–12 mois | Rotation automatique |
| Messages famille | 1 an scolaire | Non archivé | Purge automatique |

---

## 4. API — Endpoints principaux

### Convention

```
Base URL   : /api/v1
Auth       : Bearer JWT (header Authorization)
Format     : JSON
Pagination : ?page=1&limit=20
```

### 4.1 Authentification

```
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/logout
POST   /api/v1/auth/mfa/verify
```

### 4.2 Élèves

```
GET    /api/v1/eleves                  # Liste (filtré par rôle)
POST   /api/v1/eleves                  # Créer (Directeur)
GET    /api/v1/eleves/:id              # Détail
PUT    /api/v1/eleves/:id              # Modifier
DELETE /api/v1/eleves/:id              # Archiver (soft delete)
GET    /api/v1/eleves/:id/export       # Export PDF (droit accès Art.15)
```

### 4.3 Santé / PAI

```
GET    /api/v1/eleves/:id/sante        # Directeur + Enseignant
PUT    /api/v1/eleves/:id/sante        # Directeur uniquement
```

### 4.4 Présences

```
GET    /api/v1/presences               # Par classe + date
POST   /api/v1/presences/bulk          # Saisie groupée
PUT    /api/v1/presences/:id
GET    /api/v1/presences/stats         # Statistiques (anonymisées)
```

### 4.5 Consentements image

```
GET    /api/v1/consentements/:eleve_id
POST   /api/v1/consentements           # Nouveau consentement
DELETE /api/v1/consentements/:id       # Retrait immédiat
```

### 4.6 Messagerie

```
GET    /api/v1/messages                # Boîte de réception
POST   /api/v1/messages
GET    /api/v1/messages/:id
DELETE /api/v1/messages/:id
```

### 4.7 RGPD — Droits des personnes

```
GET    /api/v1/rgpd/export/:eleve_id      # Portabilité (JSON/CSV)
DELETE /api/v1/rgpd/effacement/:eleve_id  # Droit à l'oubli
POST   /api/v1/rgpd/opposition            # Opposition traitement
GET    /api/v1/rgpd/registre              # Admin DPO uniquement
```

---

## 5. Plan de sprints

> **Principe d'ordonnancement** : toute l'infrastructure Docker est levée dès le Sprint 1. Les sprints suivants activent et utilisent les services, ils ne les installent pas.

### Sprint 1 — Fondations & Authentification

**Objectif** : Infrastructure complète opérationnelle, authentification sécurisée, gestion des rôles, module élèves de base.

**Services Docker Compose démarrés (une fois pour toutes) :**
- MongoDB 7
- Redis
- Keycloak
- MinIO
- HashiCorp Vault *(initialisé, non encore utilisé pour le chiffrement)*
- Prometheus + Grafana *(monitoring dès le départ)*

**Livrables fonctionnels :**
- [ ] Initialisation monorepo (`backend/`, `frontend/`, `docker-compose.yml`)
- [ ] Docker Compose complet — tous les services infra
- [ ] Authentification OIDC + JWT + Refresh token (Keycloak)
- [ ] MFA (TOTP) pour rôles sensibles
- [ ] RBAC — 5 rôles implémentés et testés
- [ ] Module élèves — CRUD de base (sans données sensibles)
- [ ] Upload photo élève → MinIO (URL signée)
- [ ] `.gitignore` complet et validé
- [ ] Pipeline CI/CD GitHub Actions (lint + tests + coverage)
- [ ] **Coverage ≥ 85% unitaires / ≥ 90% API**

---

### Sprint 2 — Données sensibles & Consentements

**Objectif** : Santé/PAI, famille, droits image — données critiques avec chiffrement actif.

**Prérequis Sprint 1 :** Vault initialisé, MongoDB opérationnel, RBAC en place.

**Activation Sprint 2 :**
- HashiCorp Vault → configuration des clés AES-256 et intégration NestJS
- Chiffrement applicatif actif sur toutes les collections sensibles

**Livrables fonctionnels :**
- [ ] Intégration Vault — service de chiffrement/déchiffrement NestJS
- [ ] Module Santé/PAI (chiffrement AES-256, accès restreint Directeur + Enseignant)
- [ ] Module Responsables légaux (situation familiale chiffrée)
- [ ] Gestion consentements droits à l'image (accord, retrait immédiat, suppression photo)
- [ ] Logs d'accès aux données sensibles avec alertes (collection `journalAcces`)
- [ ] Tests d'isolation multi-tenant (un `ecoleId` ne voit jamais les données d'un autre)
- [ ] **Coverage ≥ 85% unitaires / ≥ 90% API**

---

### Sprint 3 — Vie scolaire, Pédagogie & Offline

**Objectif** : Fonctionnalités quotidiennes enseignants + mode hors-ligne opérationnel.

**Prérequis Sprint 2 :** Chiffrement Vault actif, consentements image validés.

**Livrables fonctionnels :**
- [ ] Saisie présences/absences (bulk par classe, par date)
- [ ] Gestion cantine
- [ ] Portfolio enfant (upload fichiers → MinIO)
- [ ] Suivi des acquis (compétences maternelle)
- [ ] Export PDF dossier élève
- [ ] **PWA Offline — liste élèves en cache IndexedDB**
- [ ] **PWA Offline — saisie présences en queue locale + sync automatique**
- [ ] Indicateur UI mode hors-ligne persistant
- [ ] `ngsw-config.json` configuré (cache-first assets, network-first API élèves)
- [ ] **Coverage ≥ 85% unitaires / ≥ 90% API**

---

### Sprint 4 — Communication, RGPD & Audit

**Objectif** : Messagerie, droits RGPD, traçabilité complète, purges automatisées.

**Prérequis Sprint 3 :** Offline opérationnel, présences stables.

**Livrables fonctionnels :**
- [ ] Messagerie famille ↔ école (corps chiffré au repos)
- [ ] Notifications push (PWA)
- [ ] Agenda partagé
- [ ] Dashboard RGPD (DPO)
- [ ] Export portabilité (JSON/CSV)
- [ ] Procédure d'effacement automatisée
- [ ] Registre des traitements (Art. 30)
- [ ] Purges automatiques planifiées (cron — TTL MongoDB + tâches NestJS)
- [ ] Procédure violation 72h — workflow documenté et testé
- [ ] **Coverage ≥ 85% unitaires / ≥ 90% API**

---

## 6. Tests

### 6.1 Stratégie de tests

```
Backend (NestJS)
  Unitaires      → Jest + @nestjs/testing
  API            → Supertest + Jest (mongodb-memory-server pour isolation)
  E2E            → Jest E2E (NestJS built-in)

Frontend (Angular 19+)
  Unitaires      → Jest + jest-preset-angular (Signals compatibles)
  Composants     → Angular Testing Library
  E2E            → Playwright (parcours critiques)
  Offline        → Playwright + simulation réseau (offline mode Chrome DevTools Protocol)

Transversal
  Sécurité       → OWASP ZAP (automatisé CI)
  Performance    → k6 (réseau instable simulé)
```

> **Angular 19+ — points clés pour les tests :**
>
> - Composants **standalone** par défaut — pas de `TestBed` NgModule à configurer
> - **Signals** testés via `effect()` et `TestBed.flushEffects()`
> - `mongodb-memory-server` côté backend pour l'isolation totale de la BD de test
> - Index TTL et index composites à valider dans les tests d'intégration (pas seulement le CRUD)

### 6.2 Cas de test prioritaires (API ≥ 90%)

- Auth : login succès / échec / MFA valide / MFA invalide / token expiré
- RBAC : chaque endpoint × chaque rôle (autorisation + refus)
- Isolation multi-tenant : parent ne voit pas les enfants d'une autre école
- Santé/PAI : accès refusé Parent/ATSEM
- Consentement : retrait immédiat + suppression photo associée
- RGPD : export complet + effacement + purge
- Logs : vérification que chaque action sensible génère un log
- Offline sync : queue de présences → sync correcte au retour réseau

### 6.3 Configuration couverture minimale

```json
// jest.config.json (backend NestJS)
{
  "coverageThreshold": {
    "global": {
      "branches": 85,
      "functions": 85,
      "lines": 85,
      "statements": 85
    }
  }
}
```

```json
// angular.json (frontend Angular) — extrait
{
  "test": {
    "options": {
      "codeCoverageExclude": ["src/environments/**"],
      "coverageThreshold": {
        "global": {
          "branches": 85,
          "functions": 85,
          "lines": 85,
          "statements": 85
        }
      }
    }
  }
}
```

---

## 7. RGPD & Conformité

### 7.1 Bases légales par module

| Module | Base légale | Article RGPD |
| --- | --- | --- |
| Gestion élèves | Mission de service public | Art. 6.1.e |
| Santé / PAI | Obligation légale | Art. 6.1.c + Art. 9 |
| Famille | Mission de service public | Art. 6.1.e |
| Droits à l'image | Consentement explicite | Art. 6.1.a |
| Vie scolaire | Mission de service public | Art. 6.1.e |
| Pédagogie | Mission de service public | Art. 6.1.e |
| Communication | Mission de service public | Art. 6.1.e |

### 7.2 Droits des personnes — Délais de réponse

| Droit | Délai | Implémentation |
| --- | --- | --- |
| Accès (Art. 15) | 1 mois | Export PDF depuis profil |
| Rectification (Art. 16) | 1 mois | Formulaire mise à jour |
| Effacement (Art. 17) | 1 mois | Procédure de purge |
| Opposition (Art. 21) | Immédiat | Désactivation par module |
| Portabilité (Art. 20) | 1 mois | Export JSON / CSV |
| Retrait consentement | **Immédiat** | Bouton désactivation droits image |

### 7.3 Checklist avant mise en production

- [ ] AIPD rédigée et validée (DPO + collectivité / direction école)
- [ ] DPA signé avec l'hébergeur
- [ ] Registre des traitements à jour (Art. 30)
- [ ] DPO ou référent RGPD désigné et notifié
- [ ] Test de pénétration initial réalisé
- [ ] Formulaires consentement droits image déployés
- [ ] Formation RGPD de tout le personnel
- [ ] Procédure de notification violation 72h rédigée et testée
- [ ] Purges automatiques testées et planifiées

---

## 8. Gestion des violations de données

### 8.1 Chronologie de réponse

| Phase | Délai | Actions | Acteur |
| --- | --- | --- | --- |
| Détection | H+0 | Identifier nature et périmètre | Tech / Admin |
| Confinement | H+2 | Isoler système, révoquer accès | Tech |
| Qualification | H+4 | Évaluer risque enfants/parents | DPO + Direction |
| Notification autorité | H+72 max | Déposer auprès de l'autorité compétente | DPO |
| Notification parents | Immédiat si risque élevé | Via ENT + courrier | Direction |
| Documentation | J+7 | Consigner dans le registre (Art. 33.5) | DPO |
| Analyse post-incident | J+30 | Rapport + mesures correctives | DPO + Tech |

> **Note Mali** : En l'absence d'autorité de contrôle équivalente à la CNIL au Mali (l'APDP — Autorité de Protection des Données Personnelles — est en cours de structuration), les procédures RGPD seront appliquées comme standard de référence. La notification sera adressée à l'autorité compétente dès qu'elle sera opérationnelle.

---

## 9. Gouvernance du projet

### 9.1 Responsabilités

| Acteur | Responsabilités |
| --- | --- |
| Direction de l'école | Valide les consentements, désigne un référent local |
| Référent RGPD/DPO | Conseil, contrôle, point de contact autorité + parents |
| Directeur d'école | Gestion consentements, formation équipe, signalement incidents |
| Éditeur ENT (dev) | Implémentation technique, tests sécurité, audits |
| Enseignants / ATSEM | Respect règles d'usage, signalement anomalies |
| Parents | Exercice des droits, gestion consentements |

### 9.2 Audits et contrôles

| Contrôle | Fréquence | Responsable |
| --- | --- | --- |
| Test de pénétration (pentest) | Annuel | Prestataire indépendant |
| Revue journaux d'accès | Mensuelle (Admin) / Trimestrielle (DPO) | Admin + DPO |
| Test isolation multi-tenant | Trimestriel (automatisé) | CI/CD |
| Revue droits d'accès | Semestrielle | Admin |
| Mise à jour registre traitements | À chaque évolution fonctionnelle | DPO |

---

## 10. Structure du repository GitHub

```
ent-maternelle-bamako/
├── .github/
│   └── workflows/
│       ├── ci.yml              # Tests + coverage avant merge
│       └── deploy.yml          # Déploiement (staging/prod)
├── backend/                    # NestJS
│   ├── src/
│   │   ├── auth/
│   │   ├── eleves/
│   │   │   ├── eleve.schema.ts
│   │   │   ├── eleves.controller.ts
│   │   │   ├── eleves.service.ts
│   │   │   └── eleves.module.ts
│   │   ├── sante/
│   │   ├── famille/
│   │   ├── presences/
│   │   ├── messages/
│   │   ├── rgpd/
│   │   └── logs/
│   ├── test/                   # Tests E2E NestJS
│   ├── jest.config.json
│   └── package.json
├── frontend/                   # Angular 19+
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/           # Guards, interceptors, services auth
│   │   │   ├── shared/         # Composants réutilisables
│   │   │   ├── features/
│   │   │   │   ├── eleves/
│   │   │   │   ├── presences/
│   │   │   │   ├── messages/
│   │   │   │   └── rgpd/
│   │   │   └── app.routes.ts   # Standalone routing
│   │   └── environments/
│   ├── ngsw-config.json        # Service Worker config (offline)
│   ├── angular.json
│   └── package.json
├── docker-compose.yml          # MongoDB, Redis, Keycloak, MinIO, Vault, Grafana
├── docker-compose.prod.yml
├── .gitignore
└── docs/
    └── ENT_Maternelle.md       # Ce document
```

### .gitignore (base)

```gitignore
# Dépendances
node_modules/
.pnp
.pnp.js

# Build Angular
dist/
.angular/
out/

# Environnement (JAMAIS commité)
.env
.env.local
.env.*.local
*.env

# Logs
logs/
*.log
npm-debug.log*

# Éditeurs
.DS_Store
.vscode/
.idea/
*.suo

# Tests / Coverage
coverage/
.nyc_output/

# Docker volumes locaux
mongo_data/
redis_data/
minio_data/
keycloak_data/
vault_data/

# Certificats locaux
*.pem
*.key
*.crt
```

---

## Historique des versions

| Version | Date | Auteur | Modifications |
| --- | --- | --- | --- |
| 1.0 | 20/03/2026 | Direction projet | Création initiale |
| 1.1 | 20/03/2026 | Direction projet | Stack mise à jour : Angular (front) + MongoDB/Mongoose (BD) |
| 1.2 | 20/03/2026 | Direction projet | Angular version portée à 19+ (Signals, standalone par défaut) |
| 1.3 | 20/03/2026 | Claude | Corrections : diagramme MongoDB, cohérence sprints, mode offline minimal ajouté |

---

*Ce document est mis à jour à chaque sprint. Toute nouvelle fonctionnalité impliquant un traitement de données fait l'objet d'une analyse RGPD préalable (privacy by design).*
