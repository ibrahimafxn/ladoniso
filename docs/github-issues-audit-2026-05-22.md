# Audit des issues GitHub ouvertes — 2026-05-22

Depot : `ibrahimafxn/ladoniso`

Note : le connecteur GitHub a pu lire les issues, mais l'ecriture de commentaires a echoue avec `403 Resource not accessible by integration`. Le CLI `gh` local ne demarre pas a cause d'une erreur `snap-confine` / `apparmor`. Ce fichier contient donc les commentaires d'audit prets a reporter sur GitHub.

## #12 — PHASE 1 — Fondations UX & Navigation Parent

Etat reel : quasi termine.

Deja present dans le code :
- Route `/parent/dashboard` et alias `/parent-dashboard`.
- `ParentDashboardComponent` et `ChildSwitcherComponent`.
- API backend `GET /api/v1/parent/summary/:eleveId`.
- Cache `localStorage` avec TTL 5 min + enfant selectionne restaure.
- Skeleton loading dans le dashboard parent.
- Tests existants : `child-switcher.component.spec.ts`, `parent-api.service.spec.ts`, `parent.service.spec.ts`.
- Ajoute le 2026-05-22 : `parent-dashboard.component.spec.ts` pour skeleton, restauration enfant, cache TTL et changement d'enfant.

Reste a faire :
- [ ] Ajouter un vrai test E2E navigation + changement d'enfant. Aucun framework E2E actif detecte dans le depot.

## #13 — PHASE 2 — Notifications intelligentes

Etat reel : partiel avance.

Deja present dans le code :
- WebSocket Socket.IO namespace `notifications`.
- `NotificationsRealtimeService` cote frontend.
- API `GET/PATCH /api/v1/notifications/settings`.
- UI `NotificationSettingsComponent`.
- Priorites `NORMALE`, `IMPORTANTE`, `URGENTE`.
- Push mobile natif via Capacitor + FCM backend.
- Tests existants : `notifications-api.service.spec.ts`, `notification-settings.component.spec.ts`, `notifications.service.spec.ts`.
- Ajoute le 2026-05-22 : `notifications-realtime.service.spec.ts` pour connexion socket, reception notification, reception preferences et deconnexion.

Reste a faire :
- [ ] Web Push PWA navigateur complet : abonnement service worker, endpoint d'enregistrement web, payload web.
- [ ] Tests de charge WebSocket.
- [ ] Tests E2E : reception temps reel sur une session parent connectee.

## #14 — PHASE 3 — Journal de vie enrichi

Etat reel : partiel.

Deja present dans le code :
- Page parent `/journal-de-vie` avec timeline.
- Donnees agregees : acquis, appreciations, vie quotidienne, posts du jour.
- Upload video accepte cote portfolio, mais avec limite 50 Mo.
- Galerie, posts du jour, portfolio et suivi journalier existent.
- Filtres par enfant et type.

Reste a faire :
- [ ] API upload video limitee a 20 secondes.
- [ ] Compression video client-side.
- [ ] Systeme de reactions persistant backend + UI.
- [ ] Filtre par date dans le journal parent.
- [ ] Tests performance upload.
- [ ] Tests E2E photos/videos.

## #15 — PHASE 4 — Rewind mensuel + PDF

Etat reel : partiel.

Deja present dans le code :
- Rewind visuel dans la galerie.
- Exports PDF existants ailleurs : bulletins, dossiers eleves, RGPD, recus.
- Page parent `Mon annee en chiffres`.

Reste a faire :
- [ ] Cron mensuel backend.
- [ ] API `GET /parent/rewind/:month`.
- [ ] Page parent `Mon mois en images`.
- [ ] Generation PDF souvenir a partir du rewind mensuel.
- [ ] Tests PDF multi-device.
- [ ] Tests E2E generation + telechargement.

## #16 — PHASE 5 — Confidentialite & Securite Parent

Etat reel : partiel.

Deja present dans le code :
- Page parent `/consentements`.
- Politique de confidentialite `/confidentialite`.
- Module consentements image avec creation/revocation.
- Export RGPD PDF.
- Journal d'audit pour creation/revocation consentement.
- Retrait de consentement supprime la photo eleve principale.

Reste a faire :
- [ ] Page parent dediee `Confidentialite & Securite`, distincte de la simple page consentements.
- [ ] API `GET/PATCH /parent/privacy`.
- [ ] Historique complet des consentements, pas seulement etat courant.
- [ ] Filtrage automatique des photos galerie/posts/portfolio selon consentement image.
- [ ] Tests de securite.
- [ ] Tests E2E changement consentement.

## #17 — PHASE 6 — Messagerie enrichie

Etat reel : partiel.

Deja present dans le code :
- Messagerie texte chiffree AES-256.
- Inbox, envoyes, compteur non lus.
- WebSocket messages.
- Accuse de lecture via `markAsRead` + event `message_read`.
- Envoi multiple pour les parents vers destinataires autorises.
- Restriction parent : pas d'envoi vers admin global, seulement enseignant, direction/vie scolaire selon perimetre.

Reste a faire :
- [ ] API upload vocal.
- [ ] Compression audio.
- [ ] Player audio integre.
- [ ] Pieces jointes.
- [ ] UI statut lu/non lu plus explicite cote expediteur.
- [ ] Tests audio multi-device.
- [ ] Tests E2E envoi + lecture.

## #18 — PHASE 7 — Modules Premium

Etat reel : partiel.

Deja present dans le code :
- Paiement mobile CinetPay : initiation, retour, IPN, historique parent.
- UI parent `Mes paiements`.
- Cantine presente comme statut/inscription dans eleves, presences, dashboard.
- Allergies disponibles dans Sante/PAI.

Reste a faire :
- [ ] Module transport scolaire : bus, trajet, affectation eleve, suivi.
- [ ] Module cantine complet : menus, jours, allergies, restrictions alimentaires.
- [ ] Vue parent de suivi bus.
- [ ] Tests paiement mobile bout-en-bout en sandbox.

## #19 — PHASE 8 — Innovation Assistant IA

Etat reel : non implemente.

Deja present dans le code :
- Pas de module assistant IA detecte.
- Pas d'API assistant.
- Pas d'analyse emotionnelle photo.

Reste a faire :
- [ ] Politique de securite IA.
- [ ] Contrat API assistant parental.
- [ ] Backend assistant avec garde-fous : pas de diagnostic medical/psychologique.
- [ ] UI parent mobile first.
- [ ] Analyse emotionnelle simple non intrusive, optionnelle et consentie.
- [ ] Tests securite / donnees sensibles.
