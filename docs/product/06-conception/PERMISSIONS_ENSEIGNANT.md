---
id: PERM-ENSEIGNANT
titre: Périmètre d'accès du rôle ENSEIGNANT — matrice de permissions & contrôle
version: 1.0
date: 2026-07-30
référentiels: [OWASP ASVS, RGPD, ARTCI]
owner: Lead Dev + RSSI
statut: REVIEW
---

# 🎓 Périmètre d'accès du rôle ENSEIGNANT

## 1. Objectif

Documenter, de façon exhaustive et vérifiable, ce qu'un compte `ENSEIGNANT`
peut **voir**, **créer/modifier** et **supprimer** sur Donisô, et décrire les
mécanismes techniques qui font respecter ce périmètre. Ce document sert de
référence pour :

- les revues de code touchant un contrôleur exposé au rôle `ENSEIGNANT` ;
- les audits sécurité / RSSI (voir [POLITIQUE_SECURITE §4.2](../10-conformite/POLITIQUE_SECURITE.md#42-autorisation)) ;
- la non-régression : toute nouvelle route `ENSEIGNANT` doit être ajoutée à
  la matrice ci-dessous **et** couverte par un des mécanismes de la section 2.

Portée : un enseignant n'a qu'**un seul compte par école** (`ecoleId` fixe
dans son JWT) et peut être responsable de **plusieurs sections** (classes)
au sein de cette école.

## 2. Les trois couches de contrôle

Chaque route `ENSEIGNANT` est protégée par une combinaison de trois
mécanismes empilés, du plus générique au plus fin :

| # | Couche | Où | Ce qu'elle vérifie |
|---|--------|----|--------------------|
| 1 | **RBAC** — `RolesGuard` + `@Roles(...)` | Décorateur sur chaque route (`backend/src/auth/guards/roles.guard.ts`) | Le rôle `ENSEIGNANT` figure-t-il dans la liste des rôles autorisés pour CETTE route ? Sinon → `403`. |
| 2 | **Cloisonnement tenant** — `TenantGuard` | `backend/src/auth/guards/tenant.guard.ts` | L'`ecoleId` porté par la requête (query/body/params) correspond-il à celui du JWT ? Un `DIRECTEUR`/`ENSEIGNANT` ne traverse jamais les écoles (seul `SUPER_ADMIN` le peut). |
| 3 | **Cloisonnement métier (section / élève / propriétaire)** — services dédiés | `SectionAccessService`, `EleveAccessService`, ou vérification `expediteurId`/`destinataireId` au cas par cas | La ressource visée appartient-elle à UNE des sections de l'enseignant (ou à un élève de ses sections, ou à l'enseignant lui-même) ? |

La couche 3 existe parce que les couches 1 et 2 ne suffisent pas : une route
indexée par un identifiant de ressource (`PATCH /evaluations/:id`,
`DELETE /posts-du-jour/:id`, …) n'expose aucun `ecoleId` explicite au
`TenantGuard`, qui la laisse alors passer sans le moindre contrôle. C'est au
service de fermer ce trou — d'où l'existence de `SectionAccessService`
(`backend/src/sections/section-access.service.ts`) et
`EleveAccessService` (`backend/src/eleves/eleve-access.service.ts`), qui
centralisent la règle pour éviter que chaque module la réimplémente à sa
façon (la divergence entre implémentations est précisément ce qui avait
ouvert les fuites cross-tenant historiques sur `/export` et `/famille`).

### `SectionAccessService` — logique

```
getSectionIdsForUser(userId, roles, ecoleId)
  → null   si l'appelant n'est pas ENSEIGNANT/ATSEM (aucune restriction)
  → [...]  liste des sections dont il est responsable (peut être vide)

assertSectionAllowed(userId, roles, ecoleId, sectionId)
  → ne fait rien pour un non-enseignant
  → lève ForbiddenException si sectionId n'est pas dans ses sections

resolveAllowedSections(userId, roles, ecoleId, sectionId?)
  → périmètre de lecture : borne une requête de liste aux sections autorisées
```

Tout contrôleur qui expose une route `ENSEIGNANT` sur une ressource
rattachée à une section ou à un élève **doit** appeler l'une de ces méthodes
avant de lire/écrire/supprimer.

## 3. Matrice de permissions par domaine

Légende : ✅ = autorisé et cloisonné à ses sections/élèves · ✅ (école) =
autorisé sur toute la donnée de l'école (ressource non rattachée à une
section, ex. référentiel de compétences) · ✅ (soi) = autorisé uniquement sur
ses propres objets (messages envoyés, notifications reçues, …) · ❌ = non
autorisé.

| Domaine | Voir | Créer | Modifier | Supprimer | Portée | Contrôle |
|---|---|---|---|---|---|---|
| **Élèves — fiche** | ✅ | ❌ (Direction) | ✅ (identité, cantine, photo, vulnérabilité) | ❌ (archivage réservé Direction) | Élèves de ses sections | `EleveAccessService.assertScopedAccess` |
| **Élèves — personnes autorisées** (retrait) | ✅ | ❌ (Parent/Direction) | — | ❌ (Parent/Direction) | Élèves de ses sections | `EleveAccessService` |
| **Sections / classes** | ✅ (les siennes uniquement) | ❌ (Direction) | ❌ (Direction) | ❌ (Admin) | Ses sections | `SectionAccessService` |
| **Emploi du temps** | ✅ | ✅ | ✅ | ✅ | Créneaux de ses sections | `SectionAccessService` *(corrigé — voir §4)* |
| **Évaluations / notes** | ✅ | ✅ | ✅ | ❌ (Direction) | Élèves de ses sections, trimestre non clôturé | `SectionAccessService` + `PeriodeClotureService` |
| **Bulletins** | ✅ (lecture) | — | — | — | Élèves de ses sections | `SectionAccessService` |
| **Acquis (compétences maternelle)** | ✅ | ✅ | — | ✅ | Élèves de ses sections | `SectionAccessService` |
| **Observations / carnet numérique** | ✅ | ✅ | ❌ (validation = Direction) | ❌ (Direction) | Élèves de ses sections | `SectionAccessService` |
| **Appréciations** | ✅ | ✅ | — | ✅ | Élèves de ses sections | `SectionAccessService` |
| **Portfolio** | ✅ | ✅ | ❌ (validation = Direction) | ✅ | Élèves de ses sections | `SectionAccessService` |
| **Présences / pointage** | ✅ | ✅ (saisie + scan QR + bulk) | ✅ | ❌ (Direction) | Élèves de ses sections | `SectionAccessService` |
| **Vie quotidienne (maternelle)** | ✅ | ✅ | ❌ | ❌ | Élèves de ses sections | `SectionAccessService` |
| **Posts du jour (galerie classe)** | ✅ | ✅ | — (upsert) | ✅ | Sections de l'enseignant | `SectionAccessService` *(corrigé — voir §4)* |
| **Galerie photos / albums** | ✅ | ✅ | — | ✅ (ses photos/albums) | Sections de l'enseignant | `SectionAccessService` |
| **Agenda / événements classe** | ✅ | ✅ | ✅ | ✅ | Sections de l'enseignant | `SectionAccessService` |
| **Santé (PAI, allergies…)** | ✅ (lecture seule) | ❌ | ❌ (Direction) | ❌ | Élèves de ses sections | `SectionAccessService` |
| **Consentement image** | ✅ | ✅ (saisie) | — | ❌ (Direction) | Élèves de ses sections | `EleveAccessService` |
| **Aide à la maison / diagnostics IA** | ✅ | ✅ (lancer un diagnostic) | ❌ (validation = Direction) | ❌ | Élèves de ses sections | `SectionAccessService` |
| **Référentiel de compétences** | ✅ | ✅ | ✅ | ✅ | Toute l'école (ressource pédagogique partagée, pas liée à une section) | Tenant (`ecoleId`) uniquement — voir §5 |
| **Référentiel CI (programmes officiels)** | ✅ | ❌ | ❌ | ❌ | Lecture seule | RBAC |
| **Messages** | ✅ (envoyés/reçus) | ✅ | ✅ (lu/non lu) | ✅ (ses messages) | Ses conversations uniquement | Vérif. `expediteurId`/`destinataireId` |
| **Notifications** | ✅ (les siennes) | — | ✅ (lu/préférences) | — | Ses notifications | Filtre `userId` systématique |
| **Annuaire enseignants** | ✅ (liste école) | ❌ | ❌ | ❌ | École | Tenant |
| **Upload photo élève** | — | ✅ | — | — | Élèves de ses sections | `EleveAccessService` |
| **Export (relevé acquis élève)** | ✅ | — | — | — | Élèves de ses sections | à vérifier (voir §6) |
| **Tableau de bord** | ✅ (taux de présence du jour, école entière) | — | — | — | École (agrégat, pas de PII individuelle) | Tenant — limitation documentée en §6 |
| **Calendrier scolaire** | ✅ | ❌ (Direction) | ❌ (Direction) | ❌ (Direction) | École | RBAC |
| **École (paramètres, logo, années scolaires)** | ❌ | ❌ | ❌ | ❌ | — | RBAC (Direction/Admin uniquement) |
| **Utilisateurs (créer/supprimer un compte)** | ❌ | ❌ | ❌ | ❌ | — | RBAC (Direction/Admin/Super Admin) |
| **Registre IA / pilotage / statistiques nationales** | ❌ | ❌ | ❌ | ❌ | — | RBAC |

## 4. Corrections apportées (2026-07-30)

L'audit ayant produit ce document a mis en évidence deux routes où
`ENSEIGNANT` avait des droits de création/modification/suppression **sans
aucune vérification de section** (contrairement à tous les autres modules
du même type) : un enseignant pouvait donc agir sur les créneaux ou les
publications d'une classe qui n'était pas la sienne, dans la même école.
Les deux ont été corrigées pour suivre le même patron que le reste de
l'application (`SectionAccessService.assertSectionAllowed` /
`getSectionIdsForUser`) :

- **`emploi-du-temps`** (`backend/src/emploi-du-temps/`) : `GET`, `POST`,
  `PATCH /:id` et `DELETE /:id` vérifient désormais que la section visée
  (ou celle du créneau existant) fait partie des sections de l'appelant.
- **`posts-du-jour`** (`backend/src/posts-du-jour/`) : `POST` (upsert),
  `GET ?sectionId=`, `GET ?date=` (vue école, filtrée aux sections
  autorisées) et `DELETE /:id` sont désormais cloisonnés de la même façon.

Tests unitaires mis à jour/ajoutés dans
`emploi-du-temps.service.spec.ts` et `posts-du-jour.service.spec.ts`
(cas nominal + rejet hors périmètre).

## 5. Choix de conception à noter (non-gaps)

- **Référentiel de compétences** : cloisonné à l'échelle de l'**école**, pas
  de la section. C'est volontaire — c'est un référentiel pédagogique
  partagé entre toutes les classes d'une même école (contrairement à un
  emploi du temps ou une note, qui appartiennent à une classe précise).
  N'importe quel enseignant de l'école peut donc l'enrichir/corriger ; s'il
  faut restreindre cela à la Direction dans le futur, c'est un changement de
  règle métier à trancher en produit, pas un correctif de sécurité.
- **Messages / Notifications** : cloisonnés par **propriétaire** (`userId`)
  et non par section — un enseignant ne voit que ses propres conversations
  et notifications, quel que soit son nombre de sections.

## 6. Limitations connues (non corrigées ici — hors périmètre du présent audit)

- **`GET /dashboard/presences`** renvoie un **agrégat** (nombre
  présents/absents/justifiés) pour toute l'école, pas seulement les
  sections de l'enseignant. Aucune donnée nominative n'est exposée, le
  risque est donc faible (fuite d'un taux d'assiduité global), mais ce
  n'est pas cohérent avec le principe du moindre privilège appliqué
  partout ailleurs. À restreindre par section si un produit type
  « tableau de bord enseignant multi-classes cloisonné » est souhaité.
- **`GET /posts-du-jour` et `/galerie` côté `PARENT`** : ces routes
  cloisonnent l'`ENSEIGNANT`/`ATSEM` par section, mais ne vérifient pas
  explicitement, pour un `PARENT`, que la section demandée correspond à
  celle d'un de ses enfants (le filtrage `PARENT` repose ailleurs, ex.
  `/eleves`, sur une vérification stricte). Signalé pour audit séparé : ce
  document se concentre sur le rôle `ENSEIGNANT`.
- **`GET /export/:id/export-acquis`** : à vérifier explicitement que le
  service applique bien `EleveAccessService`/`SectionAccessService` pour
  `ENSEIGNANT` (le contrôleur seul ne le garantit pas — cf. §2).

## 7. Comment ajouter une nouvelle route ENSEIGNANT sans réouvrir une faille

1. `@Roles(Role.ENSEIGNANT, ...)` sur le handler (couche 1).
2. Le contrôleur reste sous `@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)`
   (couche 2 — automatique si le module suit le patron standard).
3. Si la ressource est indexée par `:id` (pas par `ecoleId` explicite dans
   la query/body), le service **doit** vérifier lui-même l'appartenance
   école (`ecoleId` du document == `ecoleId` de l'appelant) — sinon le
   `TenantGuard` ne voit rien à comparer et laisse tout passer.
4. Si la ressource est rattachée à une section ou à un élève, le service
   **doit** appeler `SectionAccessService`/`EleveAccessService` — jamais une
   variante maison.
5. Mettre à jour la matrice du §3 dans la même PR.
6. Ajouter un test qui échoue si le cloisonnement est retiré (cf. les
   specs `*.service.spec.ts` de `emploi-du-temps`/`posts-du-jour` comme
   modèle, et `backend/src/access-rules/*.spec.ts` pour la couverture
   globale des routes).

## Historique

| Date | Version | Modification |
|------|---------|---------------|
| 2026-07-30 | 1.0 | Création — audit complet du périmètre ENSEIGNANT sur les 28 contrôleurs qui référencent ce rôle, correctifs `emploi-du-temps` et `posts-du-jour`. |

## Liens

- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
- [ARCHITECTURE](ARCHITECTURE.md)
- [MODELE_DONNEES](MODELE_DONNEES.md)
