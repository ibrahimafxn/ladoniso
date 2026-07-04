# Cahier des charges — 3 modules prioritaires Doniso

> **Priorité stratégique** : ces 3 modules transforment Doniso d'un bon outil en outil indispensable sur le marché abidjanais.
> Rédigé le 2026-05-11.

---

## MODULE 1 — Application mobile (Capacitor)

### Contexte & objectif
Le frontend Angular existant est converti en app native Android/iOS via Capacitor. Pas de réécriture — on encapsule, on ajoute les plugins natifs manquants et on active le mode offline pour les flux critiques (présences, pointage).

### Périmètre fonctionnel

#### 1.1 Wrapper & distribution
- Build Capacitor autour du dist Angular
- Publication Google Play Store (priorité 1) + App Store (priorité 2)
- Icône, splash screen, nom "Doniso" par rôle (app parent / app école)
- Deep links (`doniso://`) pour ouvrir depuis SMS/notification

#### 1.2 Push notifications natives
- Réception push Android/iOS (Firebase Cloud Messaging)
- Notifications déclenchées par : présence enregistrée, nouveau message, événement agenda J-1, bulletin disponible
- Backend : service NestJS `PushNotificationService` + collection `push_tokens`
- Permission demandée au 1er login, stockée par device

#### 1.3 Mode offline (flux critiques)
- Pointage du matin : saisie locale si pas de réseau → sync automatique au retour
- Présences : idem
- File d'attente IndexedDB (Dexie.js) + indicateur "en attente de sync"
- Conflits : last-write-wins avec timestamp

#### 1.4 Expérience native
- Barre de statut colorée par rôle (teal enseignant, violet parent)
- Haptic feedback sur actions clé (présence validée, message envoyé)
- Biométrie optionnelle (TouchID/FaceID) pour déverrouiller l'app
- Photo de profil depuis galerie ou caméra

### Contraintes techniques
- Capacitor 6+, plugins : `@capacitor/push-notifications`, `@capacitor/filesystem`, `@capacitor/camera`, `@capacitor/haptics`, `@capacitor/status-bar`
- FCM pour Android, APNs pour iOS
- Même API backend, seul nouvel endpoint : `POST /push-tokens`
- Build CI/CD : GitHub Actions → `npx cap build android` → artifact APK

---

## MODULE 2 — Notifications SMS & WhatsApp

### Contexte & objectif
Remplacer l'e-mail comme canal principal de communication parent-école par SMS (couverture maximale) et WhatsApp Business (taux d'ouverture >90% en CI).

### Périmètre fonctionnel

#### 2.1 Canaux supportés
- **SMS** via Africa's Talking (meilleure couverture réseau CI, API REST, tarif XOF)
- **WhatsApp Business API** via Meta Cloud API (numéro d'école vérifié, templates approuvés)
- Fallback automatique : SMS si WhatsApp non disponible

#### 2.2 Événements déclencheurs

| Événement | Canal | Destinataire |
|---|---|---|
| Présence enregistrée (absent) | SMS + WA | Parent |
| Présence enregistrée (arrivée) | WA | Parent |
| Nouveau message reçu | SMS + WA | Destinataire |
| Événement agenda J-1 | WA | Parents section |
| Bulletin disponible | SMS + WA | Parent |
| Paiement scolarité en retard | SMS | Parent |
| Compte créé | SMS | Nouvel utilisateur |

#### 2.3 Gestion côté école
- Paramètres école : activer/désactiver chaque type de notification
- Quota SMS visible dans le dashboard directeur
- Historique des envois (statut delivered/failed)
- Templates personnalisables (variables : `{prenom_eleve}`, `{nom_section}`, `{date}`)

#### 2.4 Opt-in/opt-out parent
- Case à cocher dans profil parent : "Recevoir les SMS", "Recevoir les messages WhatsApp"
- Lien de désinscription dans chaque SMS (`STOP DONISO`)
- Numéro de téléphone obligatoire à la création du compte parent

#### 2.5 Architecture backend
```
NotificationsModule
├── SmsService            (Africa's Talking SDK)
├── WhatsappService       (Meta Cloud API v19+)
├── NotificationQueueService  (Bull + Redis — envoi asynchrone)
├── NotificationLogService    (historique 90 jours)
└── NotificationSettingsService (préférences école + parent)
```

### Contraintes
- Envois **asynchrones** (queue Bull) — ne jamais bloquer une action métier
- Retry automatique x3 en cas d'échec avec backoff exponentiel
- Logs RGPD : contenu du SMS stocké 90 jours puis purge automatique
- Coût SMS à la charge de l'école (crédit rechargeable via CinetPay)

---

## MODULE 3 — Gestion des frais de scolarité

### Contexte & objectif
Donner au directeur une vue complète des paiements attendus vs reçus, avec relance automatique et émission de reçus PDF. Module qui justifie à lui seul l'abonnement Doniso.

### Périmètre fonctionnel

#### 3.1 Configuration des frais (par école)
- Types de frais : inscription, scolarité (mensuelle/trimestrielle/annuelle), cantine, activités, fournitures
- Montant par section et par type (ex : GS 65 000 XOF/mois, PS 55 000 XOF/mois)
- Calendrier d'échéances : dates limites par période scolaire
- Frais optionnels (cantine, activités) activables individuellement par élève

#### 3.2 Suivi par élève
- Tableau "Situation financière" : frais attendus, payé, solde dû
- Badge coloré : ✅ à jour / ⚠️ partiel / 🔴 en retard
- Historique complet des paiements de l'élève

#### 3.3 Enregistrement d'un paiement
- Modes : espèces, Orange Money, MTN Money, Wave, CinetPay en ligne, virement
- Saisie par directeur/caissier : montant, mode, date, référence
- Génération automatique d'un reçu PDF numéroté (pdfkit)
- Envoi reçu par WhatsApp/SMS au parent

#### 3.4 Dashboard directeur
- KPIs temps réel : total attendu ce mois, total encaissé, taux de recouvrement, retards
- Liste filtrée : "en retard" / "à jour" / "partiel" avec recherche élève/section
- Export CSV de la situation financière
- Graphique mensuel encaissements vs prévisions

#### 3.5 Relances automatiques
- J-3 avant échéance : rappel WhatsApp/SMS
- J+1 après échéance : relance "paiement non reçu"
- J+7 : relance "accès bloqué si non régularisé sous 7 jours"
- Délais configurables par école

#### 3.6 Architecture backend
```
FacturationModule
├── FraisSchema              (type, montant, section, periode, echeances)
├── PaiementSchema           (eleveId, montant, mode, date, ref, reçuUrl)
├── SituationFinanciereService  (calcul soldes en temps réel)
├── ReceiptService           (PDF pdfkit + upload S3/Minio)
├── RelanceService           (cron quotidien)
└── FacturationController    (CRUD + export CSV)
```

---

## Plan de sprints

| Sprint | Livrable clé | Durée |
|---|---|---|
| **A** | Capacitor configuré, APK debug, push tokens backend | 2 sem |
| **B** | Offline pointage & présences (Dexie.js + sync) | 2 sem |
| **C** | SMS Africa's Talking (présences, messages, bulletins) | 2 sem |
| **D** | WhatsApp Business live + templates + fallback | 1 sem |
| **E** | Saisie paiements scolarité + reçus PDF | 2 sem |
| **F** | Dashboard recouvrement + relances auto cron | 2 sem |
| **G** | Publication Google Play + QA device physique | 1 sem |
| **Total** | App mobile + SMS/WA + Frais scolarité | **~12 semaines** |

---

## Sprint A — Détail

### Objectifs
1. Installer Capacitor et configurer le projet Angular
2. Build Android fonctionnel (APK debug installable)
3. Icônes + splash screen Doniso
4. Plugin push notifications câblé côté app
5. Backend `PushTokensService` + `POST /devices/push-token`
6. GitHub Actions : build APK automatique

### Critères d'acceptance
- `npx cap run android` lance l'app sur émulateur sans erreur
- Les routes Angular fonctionnent dans le wrapper natif
- Un device Android physique peut installer l'APK debug
- L'endpoint `POST /devices/push-token` enregistre le token FCM en base
- Le workflow GitHub Actions produit un APK artifact téléchargeable

---

## Sprint B — Détail

### Objectifs
1. `OfflineQueueService` (Dexie.js) — file d'attente locale
2. Intercepteur HTTP Angular : détecte `navigator.onLine === false` → queue
3. Sync automatique à la reconnexion (event `online`)
4. UI : bandeau "Hors ligne — X actions en attente"
5. Tests offline sur device physique (mode avion)

---

## Sprint C — Détail

### Objectifs
1. Intégration Africa's Talking SDK (NestJS)
2. `NotificationQueueService` avec Bull + Redis
3. Triggers : présence absente, nouveau message, bulletin disponible
4. UI settings école : activer/désactiver par type de notification
5. UI profil parent : opt-in numéro de téléphone

---

## Sprint D — Détail

### Objectifs
1. Compte Meta Business vérifié, numéro WhatsApp dédié
2. Templates soumis et approuvés (présence, message, bulletin, relance paiement)
3. `WhatsappService` (Meta Cloud API v19+)
4. Fallback SMS automatique si WA échoue
5. Dashboard historique envois (directeur)

---

## Sprint E — Détail

### Objectifs
1. Schémas MongoDB `Frais` + `Paiement`
2. UI directeur : configuration frais par section/type/période
3. UI saisie paiement (modal par élève, tous modes)
4. Vue situation financière par élève avec badges
5. Génération reçu PDF (pdfkit) + envoi WA/SMS

---

## Sprint F — Détail

### Objectifs
1. KPIs dashboard directeur (encaissé/attendu/taux recouvrement)
2. Vue liste filtrée avec tri et recherche
3. Export CSV situation financière (toute l'école)
4. `RelanceService` cron quotidien : J-3, J+1, J+7
5. Configuration délais de relance par école

---

## Sprint G — Détail

### Objectifs
1. Compte Google Play Developer, soumission APK signé
2. Tests e2e Android physique (Pixel + Samsung Galaxy)
3. Test iOS simulateur (XCode)
4. Flow complet : parent reçoit SMS présence → ouvre app → voit reçu paiement
5. Documentation déploiement opérateur
