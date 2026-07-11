# Backlog Projet Doniso

> 📌 **Nouvelle structure Product Owner (depuis 2026-05-28)**
>
> Ce backlog historique est conservé pour traçabilité. La **structure PO formalisée** se trouve désormais dans :
>
> - **Backlog structuré (15 épics × 81 user stories)** → [`docs/product/04-backlog/`](docs/product/04-backlog/INDEX.md)
> - **DoR / DoD** → [`docs/product/04-backlog/DOR_DOD.md`](docs/product/04-backlog/DOR_DOD.md)
> - **Roadmap 2026** → [`docs/product/05-roadmap/ROADMAP_2026.md`](docs/product/05-roadmap/ROADMAP_2026.md)
> - **Vision produit + OKR** → [`docs/product/01-vision-strategie/`](docs/product/01-vision-strategie/)
> - **Personas** → [`docs/product/03-personas-parcours/`](docs/product/03-personas-parcours/INDEX.md)
> - **Index master** → [`docs/product/README.md`](docs/product/README.md)
> - **Punch-list fichiers manquants** → [`docs/product/FICHIERS_MANQUANTS.md`](docs/product/FICHIERS_MANQUANTS.md)
>
> Toute nouvelle story / épic doit être créée dans `docs/product/04-backlog/`.
> Le contenu ci-dessous reste consultable mais est progressivement migré vers la structure PO.
>
> **Réconciliation 2026-06-25** : les statuts opérationnels ont été réalignés dans le backlog structuré. Les éléments historiques ci-dessous peuvent indiquer un besoin initial ; la source de vérité de statut est désormais [`docs/product/04-backlog/INDEX.generated.md`](docs/product/04-backlog/INDEX.generated.md).
>
> **SNPE 2026-07-11** : l'état réel du code face à la vision nationale est suivi dans [`docs/product/04-backlog/SNPE_ETAT_ET_ROADMAP.md`](docs/product/04-backlog/SNPE_ETAT_ET_ROADMAP.md).

---

## Légende priorités

- 🔴 **Haute** — Bloquant ou critique
- 🟠 **Moyenne** — Important, à planifier
- 🟢 **Basse** — Nice-to-have
- 🟣 **Innovation** — Différenciant, à cadrer avec sécurité et conformité

---

## À faire (To Do)

### Roadmap Espace Parent V1.0 — expérience ministère / parents (2026-05-20)

> Détail produit : [`docs/ROADMAP_ESPACE_PARENT_V1.md`](docs/ROADMAP_ESPACE_PARENT_V1.md)
> Plan d'exécution : [`docs/PLAN_EXECUTION_ESPACE_PARENT_V1.md`](docs/PLAN_EXECUTION_ESPACE_PARENT_V1.md)
> Objectif : améliorer l'espace parent autour des informations critiques, du contenu école-famille, de la confidentialité et des effets différenciants.

| ID    | Titre                             | Priorité      | Description                                                                                                                                                                                    |
| ----- | --------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EP-01 | Tableau de bord parent 2.0        | 🔴 Haute      | Un écran mobile-first avec présence du jour, dernières photos, derniers messages, prochain événement, devoirs/activités du jour et alertes santé/absence/retard. Critique visible sans scroll. |
| EP-02 | Gestion multi-enfants parent      | 🔴 Haute      | Switch enfant en header/menu, couleur par enfant, badges notifications par enfant, isolation stricte des données. Changement cible < 300 ms.                                                   |
| EP-03 | Notifications intelligentes       | 🔴 Haute      | Types présence, absence, photo, message, événement, devoir ; priorité normale/importante/urgente ; préférences de désactivation ; objectif livraison < 3 s sans doublons.                      |
| EP-04 | Journal de vie enrichi            | 🟠 Moyenne    | Photos + vidéos courtes (≤ 20 s), filtres activité/date/enseignant, réactions, commentaires modérés, visibilité limitée à la famille autorisée.                                                |
| EP-05 | Rewind mensuel automatique        | 🟠 Moyenne    | Résumé automatique mensuel : photos, activités, présences, progrès ; page scrollable + PDF téléchargeable ; génération cible < 5 s.                                                            |
| EP-06 | Messagerie enrichie               | 🟠 Moyenne    | Messages vocaux (≤ 60 s), pièces jointes PDF/image, accusés de lecture, traduction FR ↔ langues locales, lecture Android/iOS.                                                                  |
| EP-07 | Suivi des progrès simplifié       | 🟠 Moyenne    | Vue parent sans jargon : acquis / en cours / à renforcer, conseils maison, historique mensuel, mise à jour temps réel.                                                                         |
| EP-08 | Devoirs et activités à la maison  | 🟠 Moyenne    | Liste par date, ressources PDF/images/vidéos, notification "devoir ajouté", chargement cible < 2 s, isolation par enfant.                                                                      |
| EP-09 | Contrôle parental avancé          | 🟠 Moyenne    | Permissions voir photos, commenter, recevoir messages, accès de l'autre parent, mode parent séparé, application temps réel.                                                                    |
| EP-10 | Consentement image dynamique      | 🟠 Moyenne    | Niveaux aucune diffusion / classe uniquement / école entière, historique des consentements, application immédiate aux photos.                                                                  |
| EP-11 | Transport scolaire                | 🟢 Basse      | Suivi bus GPS ou manuel, notifications bus arrivé/en retard, liste des arrêts.                                                                                                                 |
| EP-12 | Cantine parent et paiement mobile | 🟢 Basse      | Menu du jour, allergies, paiement mobile scolarité/cantine/activités via Wave / Orange Money / MTN Money, reçus automatiques.                                                                  |
| EP-13 | Assistant parental IA             | 🟣 Innovation | Aide devoirs, conseils éducatifs, aide comportementale, suggestions d'activités, cadrage strict sur données enfants.                                                                           |
| EP-14 | Analyse émotionnelle photo        | 🟣 Innovation | Détection optionnelle sourire/concentration/activité sans stockage des visages, traitement local ou serveur sécurisé, validation juridique préalable.                                          |

Priorités immédiates recommandées : EP-01, EP-03, EP-04, EP-05, EP-09 + EP-10.

### Plan d'exécution Espace Parent V1.0 — 6 sprints / 12 semaines

| Sprint | Périmètre                              | Durée      | Dépendances                                                          | Sortie attendue                                                                                                                                       |
| ------ | -------------------------------------- | ---------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| EP-S1  | Tableau de bord parent + multi-enfants | 2 semaines | Auth parent, enfants rattachés, présences, messages, agenda, galerie | `/parent/dashboard`, `ParentDashboardComponent`, `ChildSwitcherComponent`, API `/parent/summary/:childId`, cache local 5 min, tests anti-fuite enfant |
| EP-S2  | Notifications intelligentes            | 2 semaines | EP-S1, modèle notifications existant                                 | Canal temps réel SSE/WebSocket, `/notifications/settings`, préférences parent, anti-doublon, PWA push préparé                                         |
| EP-S3  | Journal de vie enrichi                 | 2 semaines | Galerie/portfolio, MinIO, consentements                              | Photos + vidéos ≤ 20 s, réactions, filtres activité/date, tests visibilité famille                                                                    |
| EP-S4  | Rewind mensuel + PDF                   | 2 semaines | EP-S1, EP-S3, export PDF existant                                    | Cron mensuel, page "Mon mois en images", API `/parent/rewind/:month`, PDF mobile                                                                      |
| EP-S5  | Contrôle parental + consentement image | 2 semaines | EP-S1, EP-S3                                                         | Page confidentialité, API `/parent/privacy`, historique consentements, filtrage backend photos, mode parent séparé                                    |
| EP-S6  | Messagerie enrichie                    | 2 semaines | Messagerie existante, stockage fichiers                              | Upload vocal, player audio, pièces jointes, lu/non lu, compression audio, tests Android/iOS                                                           |

### Sprint 11 — Blog Visuel Parents (2026-03-27)

> Objectif : offrir une expérience visuelle mémorable aux parents, différenciante face à la concurrence.

| ID          | Titre                                   | Priorité | Description                                                                                                                                  |
| ----------- | --------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~S11-01~~  | ~~"Mon année en chiffres"~~             | ✅ Fait  | Page `/annee-en-chiffres` — 8 compteurs animés (présences, acquis, photos, humeurs…), radar domaines, baromètre humeurs — 2026-03-27         |
| ~~S11-02~~  | ~~Mur Polaroid dans la galerie parent~~ | ✅ Fait  | Mode Polaroid dans `/galerie` : cards inclinées, hover redressement, ❤️ Ma collection persistée localStorage — 2026-03-27                    |
| ~~S11-03b~~ | ~~Widget "Mon année" dans dashboard~~   | ✅ Fait  | Carte gradient nuit étoilée + CTA dans le parent dashboard + raccourci actions rapides — 2026-03-27                                          |
| ~~S11-04~~  | ~~"Rewind de l'année" — mini-film~~     | ✅ Fait  | Bouton ▶ Rewind dans la galerie, plein écran Ken Burns, transitions de mois, barre de progression, play/pause — 2026-03-27                   |
| ~~S11-03~~  | ~~Timeline saisonnière narrative~~      | ✅ Fait  | Vue Saisons dans `/galerie` : 4 saisons (🍂❄️🌸☀️), gradient animé, mosaïque masonry avec grandes cases, séparateurs décoratifs — 2026-03-27 |
| ~~S11-05~~  | ~~Partage sécurisé famille élargie~~    | ✅ Fait  | `POST /galerie/partage` → JWT 7j, page publique `/partage-album/:token`, modale avec copie lien, no-auth grandparents — 2026-03-27           |

---

### Sprint 10 — Portail Parents (2026-03-24)

| ID         | Titre                                   | Priorité | Description                                                                                                                           |
| ---------- | --------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| ~~S10-01~~ | ~~Tableau de bord parent~~              | ✅ Fait  | `/parent-dashboard` avec widgets présences mois, messages non lus, agenda, acquis validés — redirection auto admin/staff — 2026-03-24 |
| ~~S10-02~~ | ~~Présences enfant en lecture seule~~   | ✅ Fait  | Backend `GET /presences/enfant/:eleveId` (PARENT), service frontend `getByEleveMonth`, stats dans le widget dashboard — 2026-03-24    |
| ~~S10-03~~ | ~~Bulletin accessible depuis le menu~~  | ✅ Fait  | Nav parent : 🏡 Mon espace + 📄 Bulletin. Fiche enfant : bouton bulletin visible + Écrire à l'enseignant — 2026-03-24                 |
| ~~S10-07~~ | ~~Raccourci « Écrire à l'enseignant »~~ | ✅ Fait  | Bouton « ✉️ Écrire à l'enseignant » dans la fiche enfant pour les parents → messagerie — 2026-03-24                                   |
| ~~S10-04~~ | ~~Journal de vie (timeline parent)~~    | ✅ Fait  | `/journal-de-vie` — timeline acquis + appréciations par enfant, triée par date — 2026-03-24                                           |
| ~~S10-05~~ | ~~Gestion des consentements photo~~     | ✅ Fait  | `/consentements` — statut droit à l'image par enfant + export RGPD JSON (Art. 20) — 2026-03-24                                        |
| ~~S10-06~~ | ~~Notification badge Agenda~~           | ✅ Fait  | `AgendaBadgeService` (localStorage seen IDs) — badge rouge sur nav Agenda parents — mark seen au chargement — 2026-03-24              |
| ~~S10-08~~ | ~~Export RGPD accessible depuis l'UI~~  | ✅ Fait  | Bouton téléchargement JSON dans `/consentements`, appel `/rgpd/export/:eleveId` (déjà PARENT) — 2026-03-24                            |

---

### Sprint 9 — Fonctionnalités métier (cahier des charges 2026-03-24)

| ID        | Titre                                                  | Priorité | Description                                                                                                          |
| --------- | ------------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------- |
| ~~S9-01~~ | ~~Présences après-midi~~                               | ✅ Fait  | Session Matin/Après-midi backend+frontend, unique index mis à jour — 2026-03-24                                      |
| ~~S9-02~~ | ~~Masquer le module Portfolio~~                        | ✅ Fait  | Route commentée dans app.routes.ts, nav masquée — code conservé — 2026-03-24                                         |
| ~~S9-03~~ | ~~Statistiques de présences par élève et par classe~~  | ✅ Fait  | Endpoint `/stats-eleves`, onglet Statistiques avec tableau + export CSV — 2026-03-24                                 |
| ~~S9-04~~ | ~~Renommer « Section » en « Classe »~~                 | ✅ Fait  | i18n FR/EN/AR mis à jour — 2026-03-24                                                                                |
| ~~S9-05~~ | ~~Export PDF des acquis d'un élève~~                   | ✅ Fait  | `GET /export/:id/export-acquis?periode=`, PDFKit groupé par domaine, bouton dans vue staff + vue parent — 2026-03-27 |
| ~~S9-06~~ | ~~Renommer « En cours » → « En cours d'acquisition »~~ | ✅ Fait  | i18n FR/EN/AR + niveauLabels frontend — 2026-03-24                                                                   |
| ~~S9-07~~ | ~~Ajouter le niveau « Non évalué » dans les acquis~~   | ✅ Fait  | enum backend `NON_EVALUE`, default changé, stats étendues, frontend + i18n — 2026-03-24                              |
| ~~S9-08~~ | ~~Ajout de compétences par admin/enseignant~~          | ✅ Fait  | Domaine requis (backend+frontend), ENSEIGNANT autorisé, formulaire protégé par rôle — 2026-03-24                     |
| ~~S9-10~~ | ~~Inscription d'un élève à la cantine~~                | ✅ Fait  | `PATCH /eleves/:id/cantine`, `inscritCantine: boolean` schema, toggle UI dans eleve-detail — 2026-03-27              |
| ~~S9-09~~ | ~~Photos d'activités liées aux compétences~~           | ✅ Fait  | `POST/DELETE/GET /:id/photo(-url)` backend MinIO, panel photo dans référentiel avec upload/suppression — 2026-03-27  |

---

### Backlog général

| ID      | Titre                                         | Priorité   | Description                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------- | --------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~B03~~ | ~~Rédiger le README principal~~               | ✅ Fait    | README complet : stack, fonctionnalités, RBAC, RGPD, démarrage, structure — 2026-03-27                                                                                                                                                                                                                                                                                                                                                      |
| ~~B04~~ | ~~Créer les premières issues GitHub~~         | ✅ Fait    | 6 issues créées (tests S9-11, push notifs, mobile, KPIs directeur, multi-école, emploi du temps) + labels — 2026-03-28                                                                                                                                                                                                                                                                                                                      |
| ~~B05~~ | ~~Définir les conventions de code~~           | ✅ Fait    | `docs/CONVENTIONS.md` : nommage, signals, RBAC, i18n, git, sécurité — 2026-03-28                                                                                                                                                                                                                                                                                                                                                            |
| B06     | Animations pédagogiques visuelles (direction) | 🟠 Moyenne | La direction crée un événement multimédia : titre, classe ou élève ciblé(s), upload photos/vidéos → animation fluide et stylée diffusée aux parents (diaporama Ken Burns, transitions douces, musique optionnelle). RBAC : ADMIN/DIRECTION uniquement en création ; PARENT en lecture. Stockage MinIO. Accessible depuis la galerie parent et le dashboard parent. Archivage automatique après 365 jours (cron TTL, purge MinIO + MongoDB). |

---

## En cours (In Progress)

### Sprint Sécurité / Multi-tenant (2026-05-16)

| ID         | Titre                                                 | Priorité | Description                                                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~SEC-01~~ | ~~Isolation multi-tenant module Santé~~               | ✅ Fait  | TenantGuard + filtre `ecoleId` dans `getSante`/`updateSante`. Empêche tout accès cross-tenant aux données médicales chiffrées — 2026-05-16                                                                                                                                                                 |
| ~~SEC-02~~ | ~~Isolation multi-tenant module Élèves~~              | ✅ Fait  | `findOne` + routes "personnes autorisées" vérifient `ecoleId` du token contre celui de l'élève — 2026-05-16                                                                                                                                                                                                |
| ~~SEC-03~~ | ~~Isolation multi-tenant module Acquis~~              | ✅ Fait  | `findByEleve`, `getSynthese`, `remove` appliquent le filtre `ecoleId` — 2026-05-16                                                                                                                                                                                                                         |
| ~~SEC-04~~ | ~~Fix audit log Messages (ACCESS_MESSAGE)~~           | ✅ Fait  | Ajout `ActionLog.ACCESS_MESSAGE` ; corrige un `ACCESS_SANTE` mal posé qui polluait le registre RGPD Art. 30 — 2026-05-16                                                                                                                                                                                   |
| ~~SEC-05~~ | ~~Fix STATMEN req.user.ecole_id → ecoleId~~           | ✅ Fait  | Correction de la lecture du JWT payload (snake_case → camelCase). L'export ministériel XLSX est de nouveau fonctionnel — 2026-05-16                                                                                                                                                                        |
| ~~SEC-06~~ | ~~TenantGuard sur module Frais~~                      | ✅ Fait  | Ajout `TenantGuard` au FraisController + correction `req.user.sub` → `userId` — 2026-05-16                                                                                                                                                                                                                 |
| ~~SEC-07~~ | ~~Audit cross-tenant E2E (matrice complète)~~         | ✅ Fait  | `cross-tenant-matrix.e2e-spec.ts` autonome (MongoMemoryServer) — 11 tests sur Élèves / Évaluations / Bulletin / Bulletin PDF / Frais / Paiements Mobile / Santé / Acquis / Sections (POST via body) ; ADMIN bypass légitime vérifié ; fix Mongoose `type: String` sur `NiveauSection` schémas — 2026-05-17 |
| ~~SEC-08~~ | ~~MFA obligatoire pour DIRECTEUR/ADMIN/ENSEIGNANT~~   | ✅ Fait  | Réconciliation 2026-06-25 : MFAGuard impose la vérification MFA aux rôles sensibles, y compris ADMIN/DIRECTEUR/ENSEIGNANT et profils institutionnels.                                                                                                                                                      |
| ~~SEC-09~~ | ~~Blocklist Redis pour refresh tokens~~               | ✅ Fait  | TokenBlocklistService (Redis via ioredis, fallback mémoire) ; JTI UUID sur chaque refresh ; rotation auto au refresh ; logout effectif (blocklist JTI) ; POST /auth/revoke-all/:userId réservé ADMIN ; 12 tests (6 blocklist + 6 rotation) — 2026-05-17                                                    |
| ~~SEC-10~~ | ~~Rate-limit dédié sur `/auth/login` (5 req/min)~~    | ✅ Fait  | Throttlers nommés `default` (100/min) + `login` (5/min) ; `@Throttle({login})` sur `/login` et `/mfa/verify` ; `/refresh` à 20/min ; `/logout` SkipThrottle ; ThrottlerGuard global ; `trust proxy` activé — 2026-05-17                                                                                    |
| SEC-11     | Renommage Bamako → Côte d'Ivoire                      | ✅ Fait  | Swagger title, description, TOTP issuer, README, export.service, rgpd.service.registre — 2026-05-16                                                                                                                                                                                                        |
| SEC-12     | Alignement docs RBAC (ATSEM, README, Guide directeur) | ✅ Fait  | Synchronisation utilisateurs.md / Guide_Directeur / README sur la matrice de rôles réelle du backend — 2026-05-16                                                                                                                                                                                          |

---

## Backlog stratégique — Adaptation Côte d'Ivoire

### Sprint CI-1 — Identité produit & extension niveaux scolaires

| ID        | Titre                                             | Priorité | Description                                                                                                                                                                      |
| --------- | ------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~CI-01~~ | ~~Étendre `typeEtablissement` (lycée)~~           | ✅ Fait  | Enum étendu : `prescolaire` / `maternelle` / `primaire` / `college` / `lycee` / `mixte`. Label FR dans mail.service — 2026-05-16                                                 |
| ~~CI-02~~ | ~~Niveaux scolaires CI complets~~                 | ✅ Fait  | `NiveauSection` étendu : TPS→GS, CP1→CM2, 6e→3e, 2nde→Tle. Enum `CycleScolaire` + mapping `NIVEAU_TO_CYCLE`. Capacité max 80 (classes publiques CI) — 2026-05-16                 |
| ~~CI-03~~ | ~~Module Évaluations (notes /20)~~                | ✅ Fait  | Schema Evaluation (matière, type, note, barème, coefficient, trimestre T1/T2/T3), service avec moyennes pondérées + classement, controller RBAC, 11 tests unitaires — 2026-05-16 |
| CI-04     | Bulletin DECO/MENA-CI (PDF)                       | 🔴 Haute | Modèle PDF officiel ministériel (PDFKit). Header établissement + tableau matières/moyennes/coef/rang + appréciation. À valider DECO                                              |
| CI-05     | Conseils de classe & appréciations multi-matières | 🟠 Moy.  | Workflow de validation des bulletins, signature numérique du chef d'établissement                                                                                                |
| CI-15     | Référentiel matières par cycle (CI)               | 🟠 Moy.  | Liste officielle des matières + coefficients par cycle (primaire CEPE, collège BEPC, lycée série A/C/D). Actuellement matière = champ libre                                      |

### Sprint CI-2 — Vie scolaire & paiements

| ID    | Titre                                          | Priorité | Description                                                                                                                                                          |
| ----- | ---------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI-06 | Discipline (retards, billets, sanctions)       | 🟠 Moy.  | Module vie scolaire avec workflow surveillant général                                                                                                                |
| CI-07 | Mobile Money intégration (Orange / MTN / Wave) | 🔴 Haute | En cours : module paiements mobile via CinetPay présent pour les frais scolaires. Reste à recetter les parcours opérateurs, rapprochements et échecs/remboursements. |
| CI-08 | SMS opérateurs CI (Orange / MTN / Moov)        | 🟠 Moy.  | Compléter `sms/` avec passerelles locales CI                                                                                                                         |
| CI-09 | Transport scolaire                             | 🟢 Basse | Tracking optionnel des bus, fiche conducteur                                                                                                                         |

### Sprint CI-3 — Pilotage ministériel

| ID    | Titre                                  | Priorité | Description                                                                                                                                    |
| ----- | -------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| CI-10 | Vue consolidée IEPP / DRENA / National | 🔴 Haute | En cours : modules pilotage national/territorial et vues institutionnelles présents. Reste validation indicateurs MENET-FP et recette terrain. |
| CI-11 | Suivi candidats examens nationaux      | 🟠 Moy.  | Modules CEPE (primaire), BEPC (collège), BAC (lycée) — inscriptions, résultats, archivage                                                      |
| CI-12 | Référentiel pédagogique officiel CI    | 🔴 Haute | En cours : socle référentiel CI présent. Reste import/validation officielle des programmes complets et coefficients par cycle.                 |

### Sprint CI-4 — Conformité juridique

| ID    | Titre                            | Priorité | Description                                                                                       |
| ----- | -------------------------------- | -------- | ------------------------------------------------------------------------------------------------- |
| CI-13 | Mentions légales ARTCI complètes | 🟠 Moy.  | Page `/mentions-legales` avec références loi 2013-450, identification DPO, droits utilisateurs CI |
| CI-14 | Procédure de déclaration ARTCI   | 🟠 Moy.  | Documenter le formalisme de déclaration des traitements auprès de l'ARTCI                         |

---

## Backlog Donisô — Version 2 (Stratégique & Ministérielle) — 2026-05-27

> **Objectif général** : faire de Donisô une plateforme nationale alignée avec les priorités du MENET-FP — digitalisation des écoles, suivi pédagogique, lutte contre l'absentéisme, remontée statistique, conformité ARTCI, interopérabilité SIGE.

### 🟦 V2-1x — Modules prioritaires (Ministère)

| ID    | Titre                               | Priorité | Description                                                                                                                                                                           |
| ----- | ----------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2-11 | Tableau de bord national multi-vue  | 🔴 Haute | En cours : dashboards/pilotage national et territorial présents. Reste temps réel, indicateurs officiels et recette institutionnelle. Étend CI-10.                                    |
| V2-12 | Interopérabilité SIGE               | 🔴 Haute | En cours : exports JSON/CSV/XML, schéma, validation, delta et score qualité présents. Reste auth machine-to-machine, webhooks, contrat DISI et synchronisation programmée production. |
| V2-13 | Cartographie nationale géolocalisée | 🟠 Moy.  | Géolocalisation des écoles, indicateurs visuels (effectifs, infrastructures, besoins), alertes classes surchargées / bâtiments dégradés. Vues DREN + Ministère.                       |
| V2-14 | Suivi des élèves vulnérables        | 🟠 Moy.  | Champs orphelins / handicap / difficultés scolaires sur la fiche élève, alertes sociales automatiques, historique de suivi, accès restreint (DREN + assistance sociale).              |
| V2-15 | Journal d'audit exportable DISI     | 🔴 Haute | En cours : logs d'accès/audit existants et exports sensibles journalisés. Reste export DISI structuré, rétention validée et preuve d'immutabilité.                                    |

### 🟩 V2-2x — Modules pédagogiques (DGPE / DSP)

| ID    | Titre                                         | Priorité | Description                                                                                                                                                     |
| ----- | --------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2-21 | Journal de vie enrichi (validation direction) | 🟠 Moy.  | Étend EP-04 : photos + vidéos + compétences associées + workflow de validation par la direction avant publication aux parents, historique par classe.           |
| V2-22 | Carnet numérique de l'élève                   | 🔴 Haute | En recette : carnet numérique, observations, vue parent et export PDF présents. Reste validation modèle officiel DECO-MENA et continuité inter-cycles complète. |
| V2-23 | Assistant pédagogique IA                      | 🟣 Innov | Suggestions d'activités contextualisées, ressources pédagogiques associées au référentiel CI, IA de synthèse des progrès élève. Validation juridique préalable. |

### 🟧 V2-3x — Modules administratifs (Écoles / DREN)

| ID    | Titre                              | Priorité | Description                                                                                                                                  |
| ----- | ---------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| V2-31 | Présences numériques avancées      | 🟠 Moy.  | Appel par QR code, appel manuel, appel automatique (IA patterns), alertes parents instantanées. Étend le module présences existant.          |
| V2-32 | Gestion des infrastructures        | 🟠 Moy.  | Inventaire salles + bâtiments + état + besoins urgents, photos justificatives, agrégation DREN pour priorisation des interventions.          |
| V2-33 | Rapports automatiques multi-niveau | 🟠 Moy.  | Rapports hebdomadaires + mensuels par classe / école / DREN, exports SIGE programmés, livraison automatique aux destinataires hiérarchiques. |

### 🟥 V2-4x — Modules avancés (Différenciation concurrentielle)

| ID    | Titre                                     | Priorité | Description                                                                                                                                                  |
| ----- | ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V2-41 | IA détection d'absences anormales         | 🟣 Innov | Détection automatique de patterns (absences répétées, jour précis, après-incident), alertes direction + DREN, historique des anomalies détectées.            |
| V2-42 | Analyse prédictive                        | 🟣 Innov | Modèles prédictifs : risques de décrochage, surcharge de classes, défaillance d'infrastructures. Tableau de bord de prévention.                              |
| V2-43 | Mode Ministère (vue consolidée nationale) | 🔴 Haute | En cours : profils institutionnels, pilotage national et exports présents. Reste temps réel, alertes cross-DREN, indicateurs officiels et recette ministère. |

### 🟪 V2-5x — Conformité & Sécurité

| ID    | Titre                          | Priorité | Description                                                                                                                                                                        |
| ----- | ------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V2-51 | Conformité ARTCI complète      | 🔴 Haute | En cours : consentements, confidentialité publique, RGPD et logs présents. Reste portail DSAR complet, suppression effective recettée et dossier ARTCI. Étend CI-13 + CI-14.       |
| V2-52 | Sécurité renforcée bout-à-bout | 🔴 Haute | En cours : MFA, RBAC, rate limit, blocklist, chiffrement sensible et audit logs présents. Reste E2E messages sensibles, immutabilité audit et validation hébergement souverain CI. |

### 🟫 V2-6x — Mobile

| ID    | Titre                                 | Priorité | Description                                                                                                                   |
| ----- | ------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| V2-61 | App parent native (iOS + Android)     | 🟠 Moy.  | Wrapper natif Capacitor/Tauri de la PWA actuelle, publication stores Apple/Google, signature de l'éditeur, déploiement OTA.   |
| V2-62 | App enseignant native (iOS + Android) | 🟠 Moy.  | Idem app parent mais avec espace enseignant : appel rapide, journal de vie, messagerie classe.                                |
| V2-63 | Notifications push natives            | 🟠 Moy.  | Intégration FCM (Android) + APNs (iOS) sur le canal de notifications existant, gestion des tokens d'appareil, badges.         |
| V2-64 | Mode hors-ligne                       | 🟢 Basse | Cache local des données critiques (présences, journal, messages récents), synchronisation différée au retour de connectivité. |

### 🟨 V2-7x — UX / UI

| ID    | Titre                                 | Priorité | Description                                                                                                                            |
| ----- | ------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| V2-71 | Refonte tableau de bord (toutes vues) | 🟠 Moy.  | Harmonisation visuelle des dashboards admin / enseignant / parent / ministère, widgets configurables, densité d'information optimisée. |
| V2-72 | Navigation simplifiée                 | 🟠 Moy.  | Audit IA de l'arborescence, regroupements thématiques, raccourcis contextuels, recherche globale (Cmd+K).                              |
| V2-73 | Accessibilité WCAG 2.2 AA             | 🟠 Moy.  | Audit a11y complet, contraste, navigation clavier, ARIA, support lecteurs d'écran (NVDA/VoiceOver).                                    |
| V2-74 | Mode sombre                           | 🟢 Basse | Thème sombre cohérent sur toute l'app, respect des préférences système, persistance utilisateur.                                       |

### 🟩 V2-8x — Documentation

| ID    | Titre                      | Priorité | Description                                                                                        |
| ----- | -------------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| V2-81 | Documentation API publique | 🟠 Moy.  | Swagger/OpenAPI publié sur portail développeur, exemples curl, SDK clients (TypeScript + Python).  |
| V2-82 | Documentation Architecture | 🟠 Moy.  | Diagrammes C4, ADR (Architecture Decision Records), schémas de données, flux multi-tenant et RBAC. |
| V2-83 | Guide écoles               | 🟠 Moy.  | Manuel utilisateur destiné aux directions et aux enseignants (PDF + en-ligne).                     |
| V2-84 | Guide DREN                 | 🟠 Moy.  | Manuel inspectorat : agrégation, cartographie, audit, remontée DISI.                               |
| V2-85 | Guide Ministère            | 🟠 Moy.  | Manuel Ministre / DGPE / DPS / DISI : pilotage, indicateurs, interopérabilité SIGE.                |

### Plan de sprints V2 — 8 semaines

| Sprint | Périmètre                     | Objectifs livrables                                                                                              | Dépendances / points de vigilance                                                              |
| ------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| V2-S1  | Architecture & Sécurité       | API v2, authentification sécurisée, journal d'audit enrichi, socle hébergement CI, base d'interopérabilité SIGE. | Ne pas casser les API v1 existantes ; cadrer la rétention audit et l'hébergement souverain CI. |
| V2-S2  | Présences numériques          | Appel QR code, appel manuel consolidé, alertes parents, exports statistiques d'absentéisme.                      | Compatible mobile enseignant ; prévoir fonctionnement réseau faible et anti-doublon d'appel.   |
| V2-S3  | Journal de vie enrichi        | Upload photos/vidéos, validation direction, historique par classe, UX enseignant mobile-first.                   | Respect consentement image ; compression média ; modération avant publication.                 |
| V2-S4  | Carnet numérique              | Compétences par cycle, observations, export PDF, vue parent.                                                     | Alignement référentiel officiel CI ; continuité TPS→Tle ; PDF lisible mobile et imprimable.    |
| V2-S5  | Tableau de bord national      | Vues école, DREN et Ministère, indicateurs clés, alertes consolidées.                                            | Modèle d'agrégation multi-tenant ; droits Ministre / DGPE / DPS / DISI / DREN.                 |
| V2-S6  | Cartographie                  | Géolocalisation écoles, indicateurs infrastructures, alertes, vue DREN.                                          | Qualité des coordonnées, confidentialité des données sensibles, performance sur mobile.        |
| V2-S7  | IA & Analyses                 | Absences anormales, analyse prédictive, alertes automatiques.                                                    | Cadrage juridique, explicabilité des alertes, humain dans la boucle avant décisions sensibles. |
| V2-S8  | Documentation & Stabilisation | Documentation API, guides écoles / DREN / Ministère, tests, optimisations.                                       | Couvrir parcours critiques et exports SIGE ; préparer démonstration ministérielle.             |

---

## Terminé (Done)

| ID    | Titre                                                                                                                                 | Date       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| —     | Création branche dev                                                                                                                  | 2026-03-20 |
| —     | Création skills.md et BACKLOG.md                                                                                                      | 2026-03-20 |
| S1-01 | Auth JWT/MFA + RBAC (backend)                                                                                                         | 2026-03-21 |
| S1-02 | Module élèves CRUD (backend)                                                                                                          | 2026-03-21 |
| S1-03 | Upload photos MinIO (backend)                                                                                                         | 2026-03-21 |
| S1-04 | Frontend Angular : auth + élèves                                                                                                      | 2026-03-21 |
| S1-05 | CI/CD GitHub Actions                                                                                                                  | 2026-03-21 |
| S1-06 | Tests unitaires backend ≥ 85%                                                                                                         | 2026-03-21 |
| S1-07 | Tests unitaires frontend ≥ 85%                                                                                                        | 2026-03-21 |
| S1-08 | Tests E2E backend (37 tests, stmts 98%)                                                                                               | 2026-03-21 |
| S2-01 | Module Santé/PAI — chiffrement AES-256                                                                                                | 2026-03-21 |
| S2-02 | Module Famille & Responsables légaux                                                                                                  | 2026-03-21 |
| S2-03 | CryptoService AES-256-GCM                                                                                                             | 2026-03-21 |
| S2-04 | Module Consentements image (retrait immédiat)                                                                                         | 2026-03-21 |
| S2-05 | Module Logs d'accès (TTL 12 mois, audit trail)                                                                                        | 2026-03-21 |
| S2-06 | Tests unitaires Sprint 2 (102 tests, 99.3% stmts)                                                                                     | 2026-03-21 |
| S2-07 | Tests E2E Sprint 2 (73 tests, 97.0% stmts)                                                                                            | 2026-03-21 |
| S3-01 | Saisie présences/absences (bulk + stats)                                                                                              | 2026-03-21 |
| S3-02 | Gestion cantine (statut CANTINE dans présences)                                                                                       | 2026-03-21 |
| S3-03 | Portfolio enfant (upload images/docs, MinIO)                                                                                          | 2026-03-21 |
| S3-04 | Suivi des acquis (compétences maternelle, synthèse)                                                                                   | 2026-03-21 |
| S3-05 | Export PDF dossier élève (Art.15 RGPD, PDFKit)                                                                                        | 2026-03-21 |
| S3-06 | Tests unitaires Sprint 3 (133 tests, 97.98% stmts)                                                                                    | 2026-03-21 |
| S3-07 | Tests E2E Sprint 3 (97 tests, 98.41% lines)                                                                                           | 2026-03-21 |
| S4-01 | Module Messages (messagerie école-famille, AES-256)                                                                                   | 2026-03-21 |
| S4-02 | Module Notifications (in-app, TTL 90j, polling)                                                                                       | 2026-03-21 |
| S4-03 | Module RGPD (Art.15/17/20/21/30, anonymisation)                                                                                       | 2026-03-21 |
| S4-04 | Purges automatiques (cron @nestjs/schedule)                                                                                           | 2026-03-21 |
| S4-05 | Tests unitaires Sprint 4 (168 tests, 97.72% stmts)                                                                                    | 2026-03-21 |
| S4-06 | Tests E2E Sprint 4 (117 tests, 285 au total)                                                                                          | 2026-03-21 |
| S5-01 | Module Sections PS/MS/GS (CRUD, capacité, année scol)                                                                                 | 2026-03-21 |
| S5-02 | Module Agenda (événements école-famille, RBAC créateur)                                                                               | 2026-03-21 |
| S5-03 | Module Dashboard (compteurs, présences, acquis, vue d'ensemble)                                                                       | 2026-03-21 |
| S5-04 | Module Inscriptions (affectation, transfert, clôture année)                                                                           | 2026-03-21 |
| S5-05 | Tests unitaires Sprint 5 (210 tests, 97.2% stmts)                                                                                     | 2026-03-21 |
| S5-06 | Tests E2E Sprint 5 (138 tests, 348 au total)                                                                                          | 2026-03-21 |
| S6-01 | Helmet (CSP, HSTS, sécurité HTTP headers)                                                                                             | 2026-03-21 |
| S6-02 | CORS strict (allowlist ALLOWED_ORIGINS, preflight 24h)                                                                                | 2026-03-21 |
| S6-03 | Swagger/OpenAPI (18 tags, non-production uniquement)                                                                                  | 2026-03-21 |
| S6-04 | Health checks @nestjs/terminus (MongoDB, disk, RAM)                                                                                   | 2026-03-21 |
| S6-05 | Métriques Prometheus (http, auth, RGPD, histogramme)                                                                                  | 2026-03-21 |
| S6-06 | Correction erreurs TypeScript (main, messages, rgpd, purge)                                                                           | 2026-03-21 |
| S6-07 | docker-compose.prod.yml (Nginx TLS, Vault file, Keycloak+PG)                                                                          | 2026-03-21 |
| S6-08 | monitoring/prometheus.prod.yml                                                                                                        | 2026-03-21 |
| S6-09 | vault/config/vault.hcl (mode file, non-dev)                                                                                           | 2026-03-21 |
| S6-10 | .env.example mis à jour (NODE_ENV, ALLOWED_ORIGINS, Keycloak PG)                                                                      | 2026-03-21 |
| S6-11 | Tests E2E Sprint 6 (4 tests health+metrics, 142 total)                                                                                | 2026-03-21 |
| S7-01 | Dockerfile multi-stage NestJS (builder + production)                                                                                  | 2026-03-21 |
| S7-02 | nginx/nginx.prod.conf (TLS 1.2/1.3, rate-limit, gzip)                                                                                 | 2026-03-21 |
| S7-03 | CI/CD GitHub Actions — job build-and-push GHCR (main)                                                                                 | 2026-03-21 |
| S7-04 | CI/CD — suppression vars Keycloak, ajout tsc --noEmit                                                                                 | 2026-03-21 |
| S8-01 | Remplacement Keycloak par auth JWT native MongoDB+bcrypt                                                                              | 2026-03-21 |
| S8-02 | Frontend Angular : 10 modules (Messages, Présences, Acquis, Portfolio, Santé, Sections, Agenda, Dashboard, Inscriptions, Élèves CRUD) | 2026-03-21 |
| S8-03 | Design system global Angular (styles.scss — layout, composants, responsive)                                                           | 2026-03-21 |
| S8-04 | Correction RBAC : Role.ADMIN ajouté à tous les @Roles guards backend                                                                  | 2026-03-21 |
| S8-05 | Fix messages : extraction items[] de la réponse paginée                                                                               | 2026-03-21 |
| S8-06 | Fix sections : omission enseignantId vide (400 Bad Request)                                                                           | 2026-03-21 |
| S8-07 | UX : confirmation (confirm()) avant toute mutation (ajout, modification, suppression)                                                 | 2026-03-21 |

---

## Notes

> Seuils de couverture atteints :
>
> - Backend unitaire Sprint 2 : 99.3% stmts, 86.6% branches, 100% funcs ✅
> - Backend E2E Sprint 2 : 97.0% stmts, 80.3% branches, 90.5% funcs ✅
> - Backend unitaire Sprint 3 : 97.98% stmts, 85.03% branches, 98.64% funcs ✅
> - Backend E2E Sprint 3 : 97 tests (97 passés) — 230 tests au total ✅
> - Backend unitaire Sprint 4 : 97.72% stmts, 83.51% branches, 95.19% funcs ✅
> - Backend E2E Sprint 4 : 117 tests (117 passés) — 285 tests au total ✅
> - Backend unitaire Sprint 5 : 97.2% stmts, 82.68% branches, 96.15% funcs ✅
> - Backend E2E Sprint 5 : 138 tests (138 passés) — 348 tests au total ✅
> - Backend E2E Sprint 6 : 142 tests (142 passés) — 0 erreur TypeScript prod ✅
> - Sprint 8 : MVP fonctionnel — auth native JWT, 10 modules Angular, design system, RBAC corrigé, confirmations UX ✅
