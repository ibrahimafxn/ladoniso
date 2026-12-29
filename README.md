# DONISO — ENT pour les établissements scolaires de Côte d'Ivoire

Plateforme numérique de gestion scolaire (ENT) pour les établissements préscolaires, primaires et secondaires de Côte d'Ivoire. Centralise le suivi des élèves, la communication école-famille et la gestion pédagogique dans un environnement sécurisé, multi-tenant et conforme RGPD / loi ivoirienne 2013-450 (ARTCI).

---

## Dossier ministère

Documents prêts pour cadrer un échange avec le Ministère de l'Éducation Nationale et de l'Alphabétisation de Côte d'Ivoire :

- [`CHECKLIST_MINISTERE.md`](CHECKLIST_MINISTERE.md) — tableau de bord de préparation du rendez-vous
- [`ministere/note-ministerielle-doniso.md`](ministere/note-ministerielle-doniso.md) — note courte de décision
- [`ministere/plan-pilote-mena-ci.md`](ministere/plan-pilote-mena-ci.md) — pilote limité, mesurable et réversible
- [`ministere/dossier-conformite-artci.md`](ministere/dossier-conformite-artci.md) — trame conformité données enfants / ARTCI
- [`ministere/interop-sige-statmen.md`](ministere/interop-sige-statmen.md) — mapping de travail SIGE / STATMEN
- [`ministere/script-demo-ministere.md`](ministere/script-demo-ministere.md) — scénario de démonstration 8 à 10 minutes
- [`ministere/deck-ministre-doniso.md`](ministere/deck-ministre-doniso.md) — support de présentation slide par slide
- [`ministere/deck-ministre-doniso.pptx`](ministere/deck-ministre-doniso.pptx) — version PowerPoint du support

Positionnement à tenir : DONISO ne remplace pas le SIGE. DONISO fiabilise la donnée produite dans les établissements pour mieux alimenter le pilotage local, territorial et national.

---

## Dossier COSSEF — Mali

Support de présentation et inventaire fonctionnel préparés pour un échange avec la direction du Complexe Scolaire Bilingue SEKOU FOFANA (Kalaban-Coro, Bamako). Le catalogue distingue les fonctions présentes dans le dépôt des adaptations et développements à valider; il ne prétend pas que DONISO est déjà déployé ou conforme au contexte malien.

- [`docs/mali/README.md`](docs/mali/README.md) — index du dossier et statut documentaire
- [`docs/mali/FONCTIONNALITES_DONISO_COSSEF.md`](docs/mali/FONCTIONNALITES_DONISO_COSSEF.md) — inventaire fonctionnel et adéquation avec le COSSEF
- [`docs/mali/COSSEF_DONISO_Presentation.pptx`](docs/mali/COSSEF_DONISO_Presentation.pptx) — présentation modifiable
- [`docs/mali/COSSEF_DONISO_Presentation.pdf`](docs/mali/COSSEF_DONISO_Presentation.pdf) — présentation pour lecture et partage
- [`docs/mali/COSSEF_DONISO_Cadrage.md`](docs/mali/COSSEF_DONISO_Cadrage.md) — synthèse de l’audit du site et cadrage du pilote

---

## Documentation utilisateur

Documents destinés aux directeurs et administrateurs d'établissement :

- [`docs/Guide_Initialisation_Ecole.md`](docs/Guide_Initialisation_Ecole.md) — fiche de mise en route : étapes successives pour configurer l'environnement complet d'un nouvel établissement (12 phases + checklist)
- [`docs/Guide_Directeur_LadoniSo.md`](docs/Guide_Directeur_LadoniSo.md) — manuel d'utilisation au quotidien, rubrique par rubrique

---

## Fonctionnalités principales

### Gestion scolaire
- **Élèves** — CRUD complet, dossier numérique, archivage, photo de profil
- **Classes (Sections)** — TPS / PS / MS / GS, affectation enseignant, capacité, année scolaire
- **Inscriptions** — Affectation, transfert, clôture d'année
- **Présences** — Saisie Matin/Après-midi en masse, statistiques par élève et par classe, export CSV
- **Cantine** — Inscription persistante par élève, statut visible dans le dossier

### Pédagogie
- **Suivi des acquis** — Référentiel de compétences maternelle (TPS→GS), niveaux Acquis / En cours / Non évalué, saisie par période, synthèse de classe
- **Référentiel** — Import du référentiel standard, ajout de compétences, photos d'activités liées aux compétences (MinIO)
- **Appréciations** — Texte libre par élève et par période, visible par les parents
- **Export PDF** — Dossier complet (Art. 15 RGPD) + bulletin des acquis par élève, générés côté serveur (PDFKit)

### Espace parents
- **Tableau de bord parent** — Présences du mois, messages non lus, agenda, acquis validés
- **Journal de vie** — Timeline acquis + appréciations par enfant, triée par date
- **Galerie** — 4 modes : Grille, Blog, Polaroid (favoris), Saisons (masonry saisonnier)
- **Rewind de l'année** — Mini-film Ken Burns plein écran, transitions de mois, barre de progression
- **Mon année en chiffres** — 8 compteurs animés : présences, acquis, photos, humeurs, appréciations…
- **Partage album** — Lien JWT 7 jours, page publique sans auth pour grands-parents

### Communication
- **Messagerie** — Échanges école-famille chiffrés AES-256, non lus, historique
- **Agenda** — Événements école-famille, badge de notifications, RBAC créateur
- **Notifications** — In-app avec TTL 90 jours, polling

### Administration
- **Utilisateurs** — CRUD comptes (ADMIN / DIRECTEUR / ENSEIGNANT / ATSEM / PARENT), MFA, RBAC, isolation multi-tenant par école (`ecoleId`)
- **Santé / PAI** — Données médicales chiffrées AES-256-GCM (allergies, pathologies, traitements)
- **Consentements image** — Accord/refus par élève, révocation immédiate, export RGPD JSON (Art. 20)
- **RGPD** — Art. 15/17/20/21/30, anonymisation, purges automatiques (cron), logs d'accès (TTL 12 mois)
- **Annuaire / Recherche** — Accès rapide aux contacts et à l'ensemble des ressources

---

## Stack technique

| Couche | Technologies |
|--------|-------------|
| **Backend** | NestJS 11, MongoDB + Mongoose, JWT natif, bcrypt, AES-256-GCM |
| **Frontend** | Angular 21, standalone components, signals, i18n FR/EN/AR |
| **Stockage** | MinIO (S3-compatible) — photos, portfolios, fichiers |
| **Sécurité** | Helmet (CSP/HSTS), CORS strict, Prometheus métriques, Health checks |
| **PDF** | PDFKit (côté serveur) |
| **Infra** | Docker Compose, Nginx (TLS 1.2/1.3), Vault (secrets), GitHub Actions CI/CD |
| **Monitoring** | Prometheus + Grafana |

---

## Stratégie PWA

Le service worker Angular doit rester **commun à tous les utilisateurs** et ne couvrir que le socle non sensible:

| Couche | À mettre en cache globalement |
|--------|-------------------------------|
| App shell | `/index.html`, `/*.js`, `/*.css`, `/manifest.webmanifest`, `/favicon.ico` |
| Assets statiques | `/assets/icons/**`, `/assets/i18n/**`, autres ressources statiques |
| Référentiels partagés | `GET /api/v1/sections`, `GET /api/v1/agenda`, `GET /api/v1/animations`, `GET /api/v1/posts-du-jour` |
| Expérience offline | bannière hors-ligne, retry, détection de mise à jour, navigation rapide |

À garder en **live only**:

| Domaine | Endpoints à ne pas cacher globalement |
|---------|---------------------------------------|
| Authentification | `/api/v1/auth/**` |
| Données élève | `/api/v1/eleves/**`, `/api/v1/consentements/**`, `/api/v1/sante/**`, `/api/v1/portfolio/**`, `/api/v1/rgpd/**` |
| Vie scolaire | `/api/v1/presences/**`, `/api/v1/acquis/**`, `/api/v1/vie-quotidienne/**`, `/api/v1/appreciations/**` |
| Communication | `/api/v1/messages/**`, `/api/v1/notifications/**`, `/devices/push-token` |
| Finances / admin | `/api/v1/frais/**`, `/api/v1/subscriptions/**`, `/api/v1/users/**`, `/api/v1/parents`, `/api/v1/teacher-profiles/**` |
| Opérations | `/api/health/**`, `/metrics`, `/api/v1/dashboard/**`, `/api/v1/referentiel/**`, `/api/v1/sms/**` |

> Règle pratique: le PWA peut cachér ce qui est partagé, stable et peu sensible. Tout ce qui dépend d’un compte, d’un rôle, d’une mutation ou d’un contexte école doit rester en réseau direct.

---

## Prérequis

- Docker & Docker Compose
- Node.js 20+ (pour développement local)
- Un bucket MinIO ou service S3 compatible

---

## Démarrage rapide (développement)

```bash
# 1. Cloner le repo
git clone <url-du-repo>
cd doniso

# 2. Copier et remplir les variables d'environnement
cp backend/.env.example backend/.env
# Editer backend/.env : MONGO_URI, JWT_SECRET, MINIO_*, CRYPTO_KEY...

# 3. Lancer l'infrastructure
docker-compose up -d

# 4. Backend (NestJS)
cd backend
npm install
npm run start:dev

# 5. Frontend (Angular)
cd frontend
npm install
npm start
# → http://localhost:4200
```

---

## Déploiement production

```bash
# Variables d'environnement obligatoires (voir .env.example)
# NODE_ENV=production
# ALLOWED_ORIGINS=https://votre-domaine.com
# JWT_SECRET=<secret-fort>
# ENCRYPTION_KEY=<64-caracteres-hex> # openssl rand -hex 32
# REDIS_URL=<redis-url> # requis pour révocation JWT persistante
# DPO_NOM, DPO_EMAIL, RESIDENCY_ZONE_DB/STORAGE/CACHE
# MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, MINIO_BUCKET
# Notifications push PWA :
# WEB_PUSH_VAPID_PUBLIC_KEY=<cle-publique>
# WEB_PUSH_VAPID_PRIVATE_KEY=<cle-privee>
# WEB_PUSH_VAPID_SUBJECT=mailto:admin@doniso.ci
# Génération VAPID : npx web-push generate-vapid-keys

# Garde-fous avant déploiement
node --experimental-strip-types scripts/check-prod-env.ts .env
cd backend && npm test -- --runInBand && npm run build
cd ../frontend && npm test -- --runInBand && npm run build:pwa

docker-compose -f docker-compose.prod.yml up -d
```

Le fichier `docker-compose.prod.yml` inclut :
- Nginx avec TLS, rate-limiting et gzip
- Backend NestJS multi-stage (builder → production)
- MongoDB avec volume persistant
- MinIO pour le stockage objets
- Vault en mode fichier pour les secrets

---

## Structure du projet

```
doniso/
├── backend/                # NestJS API
│   └── src/
│       ├── acquis/         # Suivi des compétences
│       ├── agenda/         # Événements
│       ├── auth/           # JWT, MFA, RBAC
│       ├── eleves/         # Gestion élèves
│       ├── export/         # PDF (PDFKit)
│       ├── galerie/        # Photos + partage JWT
│       ├── messages/       # Messagerie chiffrée
│       ├── presences/      # Présences + stats
│       ├── referentiel/    # Compétences + photos activités
│       ├── rgpd/           # Export, purge, logs
│       ├── sante/          # PAI chiffré
│       └── sections/       # Classes TPS→GS
├── frontend/               # Angular 21
│   └── src/app/
│       ├── core/           # Auth, services API, guards
│       ├── features/       # Composants par fonctionnalité
│       └── shared/         # Nav, pagination, utilitaires
├── nginx/                  # Configuration Nginx prod
├── monitoring/             # Prometheus config
├── vault/                  # HashiCorp Vault config
├── docker-compose.yml      # Dev
└── docker-compose.prod.yml # Production
```

---

## RBAC — Rôles et permissions

| Fonctionnalité | PARENT | ENSEIGNANT | ATSEM | DIRECTEUR | ADMIN |
|----------------|:------:|:----------:|:-----:|:---------:|:-----:|
| Voir son enfant | ✅ | — | — | ✅ | ✅ |
| Liste élèves (par section) | — | ✅ | ✅ | ✅ | ✅ |
| Saisir présences | — | ✅ | ✅ | ✅ | ✅ |
| Gérer acquis | — | ✅ | — | ✅ | ✅ |
| Synthèse acquis (lecture) | — | ✅ | ✅ | ✅ | ✅ |
| Accéder santé/PAI | — | ✅ | — | ✅ | ✅ |
| Gérer utilisateurs | — | — | — | ✅ | ✅ |
| Révoquer consentement | — | — | — | ✅ | ✅ |
| Voir galerie | ✅ | ✅ | ✅ | ✅ | ✅ |
| Exporter RGPD | ✅* | — | — | ✅ | ✅ |

_* export limité aux données de ses propres enfants_

**Isolation multi-tenant** : tous les modules vérifient que la ressource demandée appartient à l'`ecoleId` du token JWT (`TenantGuard` + filtres service). Un directeur de l'école A ne peut accéder à aucune donnée de l'école B, même en connaissant les IDs des ressources.

---

## Conformité — RGPD + Loi ivoirienne 2013-450 (ARTCI)

Le système est conçu pour respecter à la fois le **RGPD (Règlement UE 2016/679)** et la **loi ivoirienne n°2013-450 du 19 juin 2013** relative à la protection des données à caractère personnel (autorité de tutelle : **ARTCI** — Autorité de Régulation des Télécommunications/TIC de Côte d'Ivoire).

- Chiffrement AES-256-GCM pour toutes les données médicales
- Droit d'accès (Art. 15 RGPD / Art. 28 loi 2013-450) : export PDF dossier complet
- Droit à l'oubli (Art. 17 RGPD / Art. 30 loi 2013-450) : suppression sur demande, purge automatique
- Portabilité (Art. 20 RGPD) : export JSON consentements + données
- Registre des traitements (Art. 30 RGPD / Art. 14 loi 2013-450) : logs d'accès TTL 12 mois
- Consentement image (Art. 7 RGPD / Art. 36 loi 2013-450) : accord/refus par enfant, révocation immédiate avec suppression des photos
- Isolation multi-tenant stricte : aucune fuite de données entre établissements (TenantGuard + filtre `ecoleId` systématique)
- Hébergement souverain possible : Docker + Vault + MinIO auto-hébergeables sur infrastructure ivoirienne

---

## Tests

```bash
# Backend — tests unitaires
cd backend && npm run test

# Backend — couverture
cd backend && npm run test:cov

# Backend — tests E2E
cd backend && npm run test:e2e
```

Niveaux de couverture atteints : 97–99% statements, 82–86% branches.

---

## Licence

Propriétaire — Tous droits réservés. Projet développé par ADAMA Systems pour les établissements scolaires de Côte d'Ivoire.
