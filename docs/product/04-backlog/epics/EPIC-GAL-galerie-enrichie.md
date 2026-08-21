---
id: EPIC-GAL
titre: Galerie enrichie (médias, engagement parents)
priorité: Moyenne
statut: En cours
owner: PO Doniso
date_creation: 2026-07-28
date_cible: —
stories_count: 6
points_total: 31
---

# 🖼️ [EPIC-GAL] Galerie enrichie

## Description

Enrichir la galerie photo existante (vues grille/blog/polaroïd/saisons, rewind, partage sécurisé) sans ouvrir d'interactions sociales entre parents ni modifier le modèle de cloisonnement en place. L'objectif est d'augmenter la valeur perçue par les familles — vidéos courtes, médias plus légers en data mobile, notification de nouveauté, téléchargement, collection personnelle — tout en gardant l'école comme seule émettrice de contenu.

Cette épic fait volontairement l'impasse sur l'idée initiale de « blog interactif » (commentaires/réactions publics entre parents) : le risque de modération et de fuite via interactions inter-familles a été jugé disproportionné par rapport à la valeur, et sort du périmètre de la [[v2-strategie-attaque]] actuelle (clôture RBAC, puis V2-22 Carnet numérique). Elle reste un point d'attention non retenu, documenté ici pour mémoire de décision.

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md) — consommateur principal, contexte mobile-first / data mobile coûteuse au Mali.
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md) — émetteur de contenu (upload, sections).
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md) — administration des albums, partage sécurisé.

## Objectifs métier

- Augmenter la fréquence de consultation de la galerie par les parents sans introduire de charge de modération pour l'école.
- Réduire le coût data mobile de consultation (miniatures optimisées) — cohérent avec [[mobile-first-modules-utilisateurs]].
- Permettre aux familles de conserver un souvenir (téléchargement, favoris) sans dépendre de captures d'écran.
- Ne pas dégrader le modèle de cloisonnement existant ([[cloisonnement-primitives-scope]], [[tenantguard-angle-mort-id]]) : toute nouvelle route par `:id` doit repasser explicitement par un contrôle d'accès, pas seulement par `TenantGuard`.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Poids moyen chargé pour afficher une grille de 20 photos | -60% vs avant (miniatures) | Comparaison taille réseau avant/après |
| Taux d'ouverture de la galerie suite à notification push | > 20% | Logs `PushDeliveryLog` + navigation `/galerie` |
| Aucune régression de cloisonnement sur les nouvelles routes `:id` | 0 fuite | Revue de code + `cross-tenant-matrix.e2e-spec.ts` |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-GAL-01](../user-stories/US-GAL-01-videos-courtes.md) | Vidéos courtes dans la galerie | 🟠 Moyenne | 8 | Fait |
| [US-GAL-02](../user-stories/US-GAL-02-miniatures-optimisees.md) | Miniatures optimisées | 🟠 Moyenne | 5 | Fait |
| [US-GAL-03](../user-stories/US-GAL-03-notification-nouvel-album.md) | Notification push nouvel album | 🟠 Moyenne | 5 | Fait |
| [US-GAL-04](../user-stories/US-GAL-04-telechargement.md) | Téléchargement photo / album | 🟢 Basse | 5 | Fait |
| [US-GAL-05](../user-stories/US-GAL-05-favoris-serveur.md) | Favoris persistés côté serveur | 🟢 Basse | 5 | Fait |
| [US-GAL-06](../user-stories/US-GAL-06-badge-nouveaute.md) | Badge « nouveau depuis ta dernière visite » | 🟢 Basse | 3 | Fait |
| **Rejeté (hors épic)** | Blog interactif — réactions/commentaires publics entre parents | — | — | Rejeté 2026-07-28 : risque modération/fuite inter-familles jugé disproportionné |
| **Total** | — | — | **31** | — |

## Dépendances

- **Internes** : module `galerie` (schéma, contrôleur, service), `upload` (MinIO), `notifications` + `push` (notification de nouveauté), `sections` (`SectionAccessService`, périmètre enseignant/ATSEM).
- **Nouvelles dépendances techniques** : `sharp` (génération de miniatures images), `archiver` (téléchargement d'album en zip).

## Risques

- **Angle mort `TenantGuard` sur les routes `:id`** ([[tenantguard-angle-mort-id]]) : les nouveaux endpoints (téléchargement, favoris) portent sur une ressource par id — chacun revérifie explicitement `ecoleId` et, pour ENSEIGNANT/ATSEM, le périmètre de section via `SectionAccessService`, comme le fait déjà `remove()`.
- **Vidéos volumineuses** : plafond de taille distinct (photo 10 Mo / vidéo 80 Mo) pour ne pas dégrader l'expérience mobile ni saturer MinIO.
- **Notifications en rafale** : un upload multi-fichiers ne doit pas générer une notification par photo — dédupliquée par album + jour via `dedupeKey`.
- **Miniature vidéo** : la génération d'une vraie vignette (frame extraite) nécessiterait `ffmpeg`, non installé et hors périmètre de cette itération ; la vidéo s'affiche nativement avec `preload="metadata"` (première image, sans télécharger le fichier complet) — compromis documenté, à revoir si le besoin de vignette dédiée se confirme.

## Notes

Épic créée suite à l'arbitrage du 2026-07-28 : l'idée initiale de « galerie-blog interactif » a été écartée au profit d'un enrichissement de la galerie existante, sans nouvelle surface de cloisonnement ni charge de modération. Cf. échange produit du 2026-07-28.
