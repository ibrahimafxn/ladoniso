# Plan d'exécution - Espace Parent Doniso V1.0

Date de référence : 2026-05-20

Durée cible : 6 sprints de 2 semaines, soit 12 semaines.

Objectif : livrer un espace parent plus rapide, plus clair, plus riche et strictement isolé par enfant, en conservant un rythme de livraison vérifiable à chaque sprint.

## Principes d'exécution

- Chaque sprint doit livrer une fonctionnalité utilisable, testée et démontrable.
- Chaque API parent doit vérifier que l'enfant demandé appartient bien au parent connecté.
- Les tests E2E doivent inclure au moins un scénario multi-enfants ou anti-fuite quand une donnée enfant est affichée.
- Les performances sont des critères d'acceptation, pas seulement des objectifs UX.
- Les contrats API doivent être écrits avant l'implémentation front complète.
- Les fonctionnalités médias et notifications doivent être livrées progressivement, avec limites de taille, de durée et de type clairement définies.

## Vue d'ensemble

| Sprint | Périmètre | Durée | Priorité | Dépendances |
|--------|-----------|-------|----------|-------------|
| EP-S1 | Tableau de bord parent + multi-enfants | 2 semaines | Haute | Auth parent, enfants rattachés, présences, messages, agenda, galerie |
| EP-S2 | Notifications intelligentes | 2 semaines | Haute | EP-S1, notifications existantes |
| EP-S3 | Journal de vie enrichi | 2 semaines | Moyenne | Galerie/portfolio, MinIO, consentements |
| EP-S4 | Rewind mensuel + PDF | 2 semaines | Moyenne | EP-S1, EP-S3, export PDF |
| EP-S5 | Contrôle parental + consentement image | 2 semaines | Moyenne | EP-S1, EP-S3 |
| EP-S6 | Messagerie enrichie | 2 semaines | Moyenne | Messagerie existante, stockage fichiers |

## EP-S1 - Tableau de bord parent + multi-enfants

Durée : 2 semaines.

Objectif : poser les fondations UX et données du nouvel espace parent.

Fonctionnalités :

- Tableau de bord parent.
- Gestion multi-enfants.
- Cache local court pour accélérer l'affichage.

User stories :

- En tant que parent, je veux voir les informations essentielles de mon enfant dès l'ouverture.
- En tant que parent de plusieurs enfants, je veux changer d'enfant facilement.

Tâches techniques :

- Créer ou stabiliser la route front `/parent/dashboard`.
- Créer `ParentDashboardComponent`.
- Créer `ChildSwitcherComponent`.
- Créer le service front parent dédié si absent.
- Ajouter l'API `GET /parent/summary/:childId`.
- Retourner présence du jour, dernières photos, derniers messages, prochain événement, devoirs/activités du jour et alertes importantes.
- Ajouter un cache local de 5 minutes par `childId` et par parent connecté.
- Invalider le cache au changement d'enfant ou après mutation liée au dashboard.
- Ajouter tests unitaires backend et frontend.
- Ajouter tests E2E parent mono-enfant, multi-enfants et tentative d'accès à un enfant non autorisé.

Contrat API cible :

```http
GET /parent/summary/:childId
Authorization: Bearer <token_parent>
```

Réponse minimale :

```json
{
  "child": {
    "id": "string",
    "firstName": "string",
    "lastName": "string",
    "className": "string",
    "color": "string"
  },
  "todayPresence": {
    "status": "present|absent|late|canteen|unknown",
    "updatedAt": "ISO-8601"
  },
  "latestPhotos": [],
  "latestMessages": [],
  "nextEvent": null,
  "todayActivities": [],
  "alerts": [],
  "notificationCount": 0,
  "generatedAt": "ISO-8601"
}
```

Critères d'acceptation :

- Dashboard visible en moins de 3 secondes en environnement nominal.
- Switch enfant en moins de 300 ms quand les données sont en cache.
- Aucun mélange de données entre enfants.
- Un `childId` non rattaché au parent retourne `403`.
- Les états chargement, vide, erreur et hors-ligne sont gérés.

Definition of Done :

- API documentée.
- UI responsive mobile et desktop.
- Tests unitaires passants.
- Tests E2E passants sur isolation enfant.
- Aucun accès cross-child possible via URL directe.

## EP-S2 - Notifications intelligentes

Durée : 2 semaines.

Objectif : rendre les notifications utiles, paramétrables et rapides.

Fonctionnalités :

- Notifications temps réel.
- Paramétrage par type.
- Déduplication.
- Préparation PWA push.

User stories :

- En tant que parent, je veux être notifié quand une photo est ajoutée.
- En tant que parent, je veux désactiver certains types de notifications.

Tâches techniques :

- Choisir le canal temps réel : SSE recommandé pour serveur vers client simple, WebSocket si besoin bidirectionnel.
- Ajouter ou stabiliser les événements : présence, absence, photo, message, événement, devoir.
- Ajouter les priorités : normale, importante, urgente.
- Créer l'API `GET /notifications/settings`.
- Créer l'API `PATCH /notifications/settings`.
- Créer la page "Préférences de notifications".
- Ajouter une clé de déduplication métier par notification.
- Préparer l'inscription PWA push sans bloquer la livraison in-app.
- Ajouter tests unitaires sur préférences, priorité et déduplication.
- Ajouter tests E2E arrivée notification, désactivation et absence de doublon.

Contrat API cible :

```http
GET /notifications/settings
PATCH /notifications/settings
```

Payload minimal :

```json
{
  "presence": true,
  "absence": true,
  "photo": true,
  "message": true,
  "event": true,
  "homework": true,
  "urgentOnlyQuietHours": false
}
```

Critères d'acceptation :

- 100% des notifications applicatives arrivent en moins de 3 secondes en environnement nominal.
- Aucun doublon pour un même événement métier.
- Les préférences sont appliquées immédiatement.
- Une notification désactivée n'apparaît plus côté parent.
- Les notifications restent isolées par parent, enfant et école.

Definition of Done :

- Canal temps réel documenté.
- Préférences persistées.
- Déduplication testée.
- Tests E2E multi-enfants ajoutés.

## EP-S3 - Journal de vie enrichi

Durée : 2 semaines.

Objectif : enrichir le contenu quotidien parent sans compromettre la confidentialité.

Fonctionnalités :

- Journal de vie enrichi.
- Upload vidéo courte.
- Réactions parent.
- Filtres activité/date.

User stories :

- En tant que parent, je veux voir les photos et vidéos de la journée.
- En tant que parent, je veux réagir aux publications.

Tâches techniques :

- Ajouter l'upload vidéo avec limite stricte à 20 secondes.
- Définir taille maximale, formats acceptés et stockage MinIO.
- Ajouter compression vidéo côté client seulement si nécessaire pour tenir les seuils.
- Créer ou enrichir `JournalVieComponent`.
- Ajouter réactions : coeur, pouce, étoile.
- Ajouter filtres par activité et date.
- Garantir le filtrage backend par enfant/famille avant toute réponse.
- Ajouter tests unitaires média, réactions et visibilité.
- Ajouter tests E2E upload photo, upload vidéo, réaction, filtre et anti-fuite.

Critères d'acceptation :

- Upload photo en moins de 3 secondes en environnement nominal.
- Upload vidéo en moins de 10 secondes en environnement nominal.
- Aucune photo ou vidéo d'un autre enfant visible.
- Les réactions ne créent pas de doublon pour le même parent et la même publication.
- Une publication non autorisée retourne `403` ou n'est jamais listée.

Definition of Done :

- Limites média documentées.
- Tests de visibilité famille passants.
- UI mobile fluide.
- Stockage MinIO nettoyable en cas de suppression.

## EP-S4 - Rewind mensuel + PDF

Durée : 2 semaines.

Objectif : générer un souvenir mensuel consultable et téléchargeable.

Fonctionnalités :

- Rewind mensuel.
- Génération PDF automatique.
- Page "Mon mois en images".

User stories :

- En tant que parent, je veux un résumé mensuel des activités de mon enfant.
- En tant que parent, je veux télécharger un PDF souvenir.

Tâches techniques :

- Ajouter un cron mensuel backend.
- Ajouter une génération à la demande si le cron n'a pas encore produit le mois demandé.
- Réutiliser l'export PDF existant si possible.
- Créer la page "Mon mois en images".
- Ajouter l'API `GET /parent/rewind/:month?childId=...`.
- Agréger photos, activités, présences et progrès.
- Ajouter tests unitaires sur agrégation mensuelle.
- Ajouter tests E2E consultation rewind et téléchargement PDF.

Contrat API cible :

```http
GET /parent/rewind/:month?childId=<childId>
```

Critères d'acceptation :

- Génération en moins de 5 secondes en environnement nominal.
- PDF lisible sur mobile.
- Données strictement isolées par enfant.
- Un mois sans contenu affiche un état vide propre.
- Le parent ne peut pas générer le rewind d'un enfant non rattaché.

Definition of Done :

- Cron et génération à la demande testés.
- PDF validé sur mobile.
- Logs de génération disponibles.
- Tests anti-fuite passants.

## EP-S5 - Contrôle parental + consentement image

Durée : 2 semaines.

Objectif : renforcer la confiance parent et appliquer les règles de confidentialité au niveau backend.

Fonctionnalités :

- Contrôle parental avancé.
- Consentement image dynamique.
- Mode parent séparé.

User stories :

- En tant que parent, je veux contrôler qui peut voir les photos de mon enfant.
- En tant que parent, je veux modifier mon consentement image à tout moment.

Tâches techniques :

- Créer la page "Confidentialité & Sécurité".
- Ajouter l'API `GET /parent/privacy`.
- Ajouter l'API `PATCH /parent/privacy`.
- Ajouter les niveaux de consentement : aucune diffusion, classe uniquement, école entière.
- Ajouter historique des consentements avec auteur, date, ancien niveau, nouveau niveau.
- Appliquer les règles côté backend dans les requêtes galerie/journal.
- Ajouter le mode parent séparé.
- Ajouter tests unitaires permissions, consentements et filtrage photos.
- Ajouter tests E2E changement de consentement, mode parent séparé et visibilité photo.

Contrat API cible :

```http
GET /parent/privacy?childId=<childId>
PATCH /parent/privacy
```

Payload minimal :

```json
{
  "childId": "string",
  "imageConsentLevel": "none|class_only|school_wide",
  "permissions": {
    "canViewPhotos": true,
    "canComment": true,
    "canReceiveMessages": true,
    "separatedParentMode": false
  }
}
```

Critères d'acceptation :

- Le changement de consentement s'applique immédiatement.
- Aucune photo ne viole les règles définies.
- Le mode parent séparé est fonctionnel.
- L'historique des consentements est consultable par rôle autorisé.
- Les exports RGPD incluent l'historique.

Definition of Done :

- Filtrage backend obligatoire.
- Historique auditable.
- Tests E2E parent séparé passants.
- Documentation utilisateur à jour.

## EP-S6 - Messagerie enrichie

Durée : 2 semaines.

Objectif : rendre la messagerie parent/enseignant plus expressive sans affaiblir la sécurité.

Fonctionnalités :

- Messages vocaux.
- Pièces jointes.
- Accusés de lecture.

User stories :

- En tant que parent, je veux envoyer un message vocal à l'enseignant.
- En tant que parent, je veux savoir si mon message a été lu.

Tâches techniques :

- Ajouter l'API upload vocal.
- Définir durée maximale, taille maximale, codec et formats acceptés.
- Ajouter player audio intégré.
- Ajouter compression audio côté client si nécessaire.
- Ajouter pièces jointes PDF et image avec limites strictes.
- Ajouter statut lu/non lu.
- Journaliser lecture et envoi dans l'audit existant si applicable.
- Ajouter tests unitaires upload, validation fichiers, statut de lecture et RBAC.
- Ajouter tests E2E envoi vocal, lecture, accusé et anti-fuite parent.

Critères d'acceptation :

- Envoi vocal en moins de 3 secondes en environnement nominal.
- Lecture fluide sur Android et iOS.
- Aucun message d'un autre parent visible.
- Les pièces jointes non autorisées sont rejetées côté backend.
- Le statut lu/non lu est cohérent entre parent et enseignant.

Definition of Done :

- Limites fichiers documentées.
- Audio testé mobile.
- RBAC messagerie validé.
- Tests E2E passants.

## Backlog GitHub Issues recommandé

Créer une issue par ticket ci-dessous pour garder un suivi clair :

| Issue | Sprint | Titre | Labels |
|-------|--------|-------|--------|
| EP-S1-01 | EP-S1 | API parent summary `/parent/summary/:childId` | backend, parent, security |
| EP-S1-02 | EP-S1 | UI `ParentDashboardComponent` | frontend, parent |
| EP-S1-03 | EP-S1 | UI `ChildSwitcherComponent` + cache 5 min | frontend, performance |
| EP-S1-04 | EP-S1 | Tests anti-fuite multi-enfants | test, security |
| EP-S2-01 | EP-S2 | Canal temps réel notifications | backend, realtime |
| EP-S2-02 | EP-S2 | Préférences notifications `/notifications/settings` | backend, frontend |
| EP-S2-03 | EP-S2 | Déduplication notifications | backend, test |
| EP-S2-04 | EP-S2 | Page préférences notifications | frontend, parent |
| EP-S3-01 | EP-S3 | Upload vidéo courte journal de vie | backend, media |
| EP-S3-02 | EP-S3 | Réactions parent sur publications | backend, frontend |
| EP-S3-03 | EP-S3 | Filtres activité/date | frontend, parent |
| EP-S3-04 | EP-S3 | Tests visibilité famille médias | test, security |
| EP-S4-01 | EP-S4 | Agrégation rewind mensuel | backend, parent |
| EP-S4-02 | EP-S4 | Génération PDF mensuelle | backend, pdf |
| EP-S4-03 | EP-S4 | Page "Mon mois en images" | frontend, parent |
| EP-S4-04 | EP-S4 | Tests rewind anti-fuite enfant | test, security |
| EP-S5-01 | EP-S5 | API confidentialité parent `/parent/privacy` | backend, privacy |
| EP-S5-02 | EP-S5 | Historique consentements image | backend, rgpd |
| EP-S5-03 | EP-S5 | Filtrage backend photos selon consentement | backend, security |
| EP-S5-04 | EP-S5 | Page "Confidentialité & Sécurité" | frontend, parent |
| EP-S6-01 | EP-S6 | Upload vocal messagerie | backend, media |
| EP-S6-02 | EP-S6 | Player audio et compression | frontend, mobile |
| EP-S6-03 | EP-S6 | Pièces jointes messages | backend, frontend |
| EP-S6-04 | EP-S6 | Accusé de lecture | backend, frontend |
| EP-S6-05 | EP-S6 | Tests messagerie anti-fuite parent | test, security |

## Ordre de livraison recommandé

1. Verrouiller EP-S1 avant d'ouvrir les développements lourds médias.
2. Livrer EP-S2 juste après EP-S1 pour alimenter les badges et les alertes du dashboard.
3. Livrer EP-S5 avant ou en parallèle de la fin EP-S3 si les règles de consentement impactent fortement la galerie.
4. Garder EP-S6 après les médias du journal de vie afin de réutiliser les choix stockage, validation et upload.

## Risques à surveiller

- Compression vidéo côté client : risque de dérive technique. À rendre optionnelle si les uploads courts tiennent les seuils.
- Notifications temps réel : SSE suffit pour serveur vers client ; WebSocket ajoute du coût si aucun besoin bidirectionnel n'est confirmé.
- Mode parent séparé : nécessite des tests E2E précis, car les bugs d'autorisation seront sensibles.
- Consentement image : doit être appliqué backend, pas seulement masqué côté interface.
- Cache local : ne doit jamais servir une donnée d'un autre parent après logout/login.

## Indicateurs de succès

- Temps d'affichage dashboard parent inférieur à 3 secondes.
- Switch enfant inférieur à 300 ms avec cache chaud.
- Taux de notifications applicatives livrées en moins de 3 secondes.
- Zéro doublon notification sur événements testés.
- Zéro fuite cross-child dans les tests E2E.
- Upload photo inférieur à 3 secondes et vidéo courte inférieure à 10 secondes en environnement nominal.
- Génération rewind PDF inférieure à 5 secondes.
