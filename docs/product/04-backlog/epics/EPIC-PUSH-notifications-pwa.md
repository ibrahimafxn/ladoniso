---
id: EPIC-PUSH
titre: Notifications push PWA
priorité: Haute
statut: En cours
owner: PO Doniso + Lead Front + Lead Backend
date_creation: 2026-06-07
date_cible: 2026-10-31
stories_count: 7
points_total: 50
---

# [EPIC-PUSH] Notifications push PWA

## Description

Mettre en place des notifications push professionnelles pour la PWA Doniso afin d'alerter les parents, enseignants, directions et comptes institutionnels même lorsque l'application n'est pas ouverte. Les notifications doivent respecter le consentement, les préférences, la confidentialité scolaire, les contraintes Android/iOS, le bas débit et la réalité d'un téléphone parfois partagé en famille.

## Roadmap proposée

| Phase | Objectif | Livrables | Critère de sortie |
|-------|----------|-----------|-------------------|
| 0 — Cadrage support mobile | Valider les contraintes navigateur/PWA | Matrice Android Chrome, Android WebView, iOS/iPadOS PWA installée, desktop | Règles support documentées avant dev |
| 1 — Socle Web Push | Installer la base technique | VAPID, service worker, modèle `PushSubscription`, API register/unregister | Un utilisateur peut s'abonner/se désabonner |
| 2 — Événements prioritaires | Brancher les cas à forte valeur | Absence, retard, message, vocal, aide maison, paiement, urgence école | Chaque événement a un payload et une priorité |
| 3 — Comportement téléphone | Rendre l'expérience fiable sur mobile | Deep links, regroupement, badge, vibration Android, ouverture écran cible | Tap notification ouvre la bonne page |
| 4 — Préférences & consentement | Donner le contrôle à l'utilisateur | Centre de préférences, heures calmes, catégories, révocation | Aucun push non consenti |
| 5 — Observabilité & fallback | Industrialiser l'envoi | Logs d'envoi, statut livré/échoué, purge tokens, fallback in-app/SMS | Dashboard technique exploitable |
| 6 — Pilote terrain | Sécuriser le déploiement | Test 2 écoles, 30 parents, 10 enseignants, guide support | Taux de réception et satisfaction validés |

## Comportement attendu sur téléphone

- La demande d'autorisation ne s'affiche jamais brutalement au premier écran : Doniso explique d'abord la valeur, puis demande la permission après une action explicite.
- Sur Android, une notification importante affiche un titre court, un texte utile, l'icône Doniso/école, et ouvre directement l'écran concerné.
- Sur iPhone/iPad, la push est pensée pour une PWA installée sur l'écran d'accueil ; si le support est absent ou refusé, Doniso bascule vers notification in-app et canal secondaire.
- Les notifications d'une même catégorie sont regroupées quand c'est pertinent pour éviter le bruit.
- Les données sensibles ne sont pas exposées dans le texte système : la notification invite à ouvrir Doniso.
- Les notifications critiques gardent un chemin d'escalade : push, relance in-app, puis SMS si activé et autorisé.
- Si le téléphone est hors ligne, l'utilisateur voit l'information à la prochaine ouverture via le centre de notifications Doniso.

## Personas impactés

- [PERSONA-01 Parent](../../03-personas-parcours/personas/PERSONA-01-parent.md)
- [PERSONA-02 Enseignant](../../03-personas-parcours/personas/PERSONA-02-enseignant.md)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md)
- [PERSONA-07 Ministère](../../03-personas-parcours/personas/PERSONA-07-ministere.md)

## Objectifs métier

- Réduire le délai d'information des parents en cas d'absence, retard, message école ou aide maison.
- Augmenter l'usage quotidien de la PWA installée sans imposer une application native immédiate.
- Rendre les alertes fiables, mesurables et auditables pour les écoles et partenaires.
- Préparer une migration éventuelle vers Capacitor/FCM/APNs sans jeter le socle PWA.

## Matrice métier de déclenchement

Une notification Donisô est envoyée uniquement si elle permet une action utile,
un suivi nécessaire ou une preuve réglementaire. Le socle technique existant
(`NotificationsService`, préférences, centre de notifications, FCM/Web Push)
est conservé ; une couche `NotificationRulesService` décide les destinataires,
la priorité, le type, la déduplication et le canal selon le contexte métier.

| Périmètre | Déclencheurs prioritaires | Priorité par défaut | Règle anti-bruit |
|-----------|---------------------------|---------------------|------------------|
| Parents | absence, retard important, sortie enregistrée, justification demandée, message école, bulletin publié, échéance paiement, incident santé/sécurité de l'enfant, consentement à renouveler | Urgente si sécurité/absence, Importante sinon | max 10 notifications/jour/parent, digest pour acquis et petites évolutions pédagogiques |
| Enseignants / ATSEM | justification parent, appel non fait, présence incohérente, élève ajouté/retiré de classe, événement classe, publication journal validée/refusée, alerte décrochage classe | Importante | pas de notifications financières ni hors classe |
| Surveillants | élève attendu non pointé, sortie sans autorisation claire, demande de vérification, incident QR, consigne direction liée au poste d'entrée | Urgente ou Importante | périmètre limité au pointage et à la sécurité d'entrée/sortie |
| Direction / Admin école | taux d'absence anormal, appel enseignant manquant, validation journal/bulletin, import terminé/échoué, compte à valider, consentement critique manquant, accès sensible, export disponible, alerte décrochage | Importante | synthèse quotidienne pour les signaux non critiques |
| Admin plateforme | incident push/SMS, file bloquée, synchronisation SIGE échouée, impersonation, export sensible, violation potentielle, quota dépassé | Urgente pour sécurité/exploitation | notifications techniques groupées par incident |
| Ministère / DREN / DGPE / DISI | absentéisme anormal agrégé, école silencieuse, qualité donnée SIGE dégradée, indicateur MENET-FP critique, rapport disponible, violation confirmée | Importante ou Urgente | jamais de micro-événement élève ; uniquement agrégats territoriaux/réglementaires |

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Taux opt-in parents pilotes | ≥ 65% | Permissions navigateur + subscriptions actives |
| Délai médian réception absence | < 60 s | Logs backend push |
| Tap-through notifications utiles | ≥ 35% | Deep link ouvert |
| Échecs push nettoyés | ≥ 95% tokens invalides purgés | Jobs maintenance |
| Désabonnement involontaire | < 3% | Support + analytics |
| Notifications critiques avec fallback | 100% | Journal d'envoi |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| [US-PUSH-01](../user-stories/US-PUSH-01-consentement-onboarding.md) | Consentement et onboarding push | Haute | 5 | À démarrer |
| [US-PUSH-02](../user-stories/US-PUSH-02-abonnements-web-push.md) | Abonnements Web Push et registre appareils | Haute | 8 | En cours |
| [US-PUSH-03](../user-stories/US-PUSH-03-service-worker-livraison.md) | Service worker de livraison push | Haute | 8 | En cours |
| [US-PUSH-04](../user-stories/US-PUSH-04-routage-comportement-telephone.md) | Routage et comportement téléphone | Haute | 8 | En cours |
| [US-PUSH-05](../user-stories/US-PUSH-05-preferences-heures-calmes.md) | Préférences et heures calmes | Moyenne | 5 | En cours |
| [US-PUSH-06](../user-stories/US-PUSH-06-observabilite-fallback.md) | Observabilité et fallback multicanal | Haute | 8 | En cours |
| [US-PUSH-07](../user-stories/US-PUSH-07-regles-metier-notifications.md) | Règles métier et périmètres de notification | Haute | 8 | En cours |

## Dépendances

- Module notifications existant : in-app, préférences, badge.
- Service worker Angular PWA.
- Auth JWT et tenant school.
- Messagerie, présences, aide maison, paiements.
- SMS opt-in pour fallback critique.
- EPIC-SEC pour consentement, audit, minimisation des données.

## Risques

- Support iOS dépendant de l'installation PWA et du navigateur utilisé.
- Prompt permission demandé trop tôt, entraînant un refus durable.
- Trop de notifications, donc désinstallation ou blocage.

## Réconciliation 2026-06-25

Socle présent : endpoints VAPID, abonnement/désabonnement Web Push, registre appareils FCM et centre de notifications/préférences. L'épic reste en cours car la livraison serveur est dépendante de la configuration Web Push, du service worker, des deep links, des métriques livré/échoué et des fallbacks SMS/in-app.
- Téléphone partagé : texte système trop explicite peut exposer une donnée scolaire.
- Tokens expirés ou invalides non purgés, générant du bruit opérationnel.

## Notes techniques

- Standard recommandé : Web Push API + Push API + Notifications API + Service Worker.
- Serveur : VAPID, payload court, idempotence par `eventId`, purge des subscriptions invalides.
- Client : `PushManager.subscribe()`, `ServiceWorkerRegistration.showNotification()`, `notificationclick`.
- Données : le payload doit contenir un titre neutre, une catégorie, une priorité, un deep link, jamais un détail sensible complet.
- Références à suivre pendant le cadrage : [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API), [MDN Notifications API](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API), [web.dev Notifications](https://web.dev/notifications/), [WebKit Web Push for Web Apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
