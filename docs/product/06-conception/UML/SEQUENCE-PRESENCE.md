---
id: UML-SEQ-PRESENCE
titre: Diagramme de séquence — Présences (QR + alerte parent)
version: 1.0
date: 2026-05-29
référentiel: UML 2.5
owner: Lead Dev
---

# 📝 UML — Séquence Présences

> Diagrammes de séquence pour les flux critiques du module Présences (F4).

## 1. Scan QR par enseignant (mode online)

```mermaid
sequenceDiagram
    autonumber
    actor Ens as Enseignant
    participant App as App Mobile (PWA)
    participant API as PresencesController
    participant Guard as Guards (JWT+Tenant+Rbac)
    participant Svc as PresencesService
    participant Qr as QrService
    participant Repo as PresenceRepository
    participant Audit
    participant Bull as Bull Queue

    Ens->>App: Pointe scanner sur badge élève
    App->>App: Décode QR (base64 payload + signature)
    App->>API: POST /api/v1/presences/qr/scan<br/>{ qrPayload, demiJournee }
    API->>Guard: check chain
    Guard-->>API: pass (user=ENSEIGNANT, ecoleId=A)

    API->>Svc: scanQr(qrPayload, user)
    Svc->>Qr: verify(qrPayload)

    alt QR signé valide ET non expiré (TTL 24h)
        Qr-->>Svc: { eleveId, ecoleId }

        Svc->>Svc: vérifier ecoleId === user.ecoleId
        alt Cross-tenant détecté (QR école A scanné par école B)
            Svc->>Audit: log(QR_CROSS_TENANT_ATTEMPT, severity=HIGH)
            Svc-->>API: throw ForbiddenException
            API-->>App: 403 + message refus
            App-->>Ens: 🚫 "QR d'une autre école"
        else Même école
            Svc->>Svc: vérifier que enseignant a accès à la classe de l'élève
            alt OK
                Svc->>Svc: déterminer statut (P si avant H, R si après H heure début cours)
                Svc->>Repo: upsert presence {ecoleId, eleveId, date, demiJournee, statut, source=QR, enseignantId}
                Repo-->>Svc: presence created/updated
                Svc->>Audit: log(PRESENCE_QR_SCANNED, user, eleveId)
                Svc-->>API: { statut, eleveId, time }
                API-->>App: 200 + son/vibration confirm
                App-->>Ens: ✅ Vibration + nom élève
            else Enseignant pas titulaire classe
                Svc-->>API: throw ForbiddenException
                API-->>App: 403
            end
        end
    else QR expiré ou signature invalide
        Qr-->>Svc: invalid (reason)
        Svc-->>API: throw BadRequestException
        API-->>App: 400 + reason
        App-->>Ens: ❌ "QR invalide"
    end
```

## 2. Validation de l'appel + déclenchement alertes parents

```mermaid
sequenceDiagram
    autonumber
    actor Ens as Enseignant
    participant App
    participant API as PresencesController
    participant Svc as PresencesService
    participant Repo as PresenceRepository
    participant Alert as AlerteService
    participant Cons as ConsentRepository
    participant Bull as Bull Queue
    participant Audit

    Ens->>App: Tape "Valider l'appel"
    App->>API: POST /api/v1/presences/session/validate<br/>{ classeId, date, demiJournee }
    API->>Svc: validateSession(...)

    Svc->>Repo: getAllForClasse(classeId, date, demiJournee)
    Repo-->>Svc: presences[] (P, A, R) + élèves manquants

    Svc->>Svc: déterminer élèves restants comme ABSENTS automatiques
    Svc->>Repo: bulk-create A pour élèves manquants
    Svc->>Repo: markSessionValidated(classeId, date, demiJournee, by=enseignantId)
    Svc->>Audit: log(PRESENCE_SESSION_VALIDATED, user, classe)

    Svc->>Alert: scheduleAlertsForAbsents(classeId, date)

    Alert->>Repo: getAbsentsAndRetards(classeId, date, demiJournee)
    Repo-->>Alert: liste absent/retard

    loop pour chaque élève absent/retard
        Alert->>Cons: getConsents(eleveId)
        Cons-->>Alert: {push: true, sms: true, email: false}
        Alert->>Bull: enqueue NotifJob {parentId, eleve, statut, canaux}
    end

    Svc-->>API: { totalPresents, totalAbsents, totalRetards }
    API-->>App: 200 + synthèse
    App-->>Ens: ✅ "Appel validé - parents informés"
```

## 3. Envoi notification (worker Bull)

```mermaid
sequenceDiagram
    autonumber
    participant Bull as Bull Queue
    participant Worker as NotificationWorker
    participant Notif as NotificationService
    participant FCM as FCM API
    participant SMS as SMS Gateway
    participant Audit
    participant Repo as NotificationRepository

    Bull->>Worker: NotifJob
    Worker->>Notif: send(job.data)

    Notif->>Notif: déterminer canal préféré<br/>(push si opt-in, SMS sinon)

    Note over Notif: Tentative 1 - PUSH
    alt push activé
        Notif->>Repo: create NotificationLog (status=QUEUED, canal=PUSH)
        Notif->>FCM: POST messages:send<br/>{token, notification, data}
        FCM-->>Notif: messageId / error

        alt FCM OK
            Notif->>Repo: update status=SENT, externalId=messageId, sentAt
            Notif->>Audit: log(NOTIF_SENT, parent, push)

            Note over Notif: Attendre callback FCM delivery report
            FCM->>Notif: webhook delivery confirmation (optionnel)
            Notif->>Repo: update status=DELIVERED, deliveredAt
        else FCM échec
            Notif->>Repo: update status=FAILED, error
            Note over Notif: Fallback SMS après 5 min si critique
            Notif->>Bull: enqueue SMS fallback (delay=5min)
        end
    end

    Note over Notif: Tentative 2 (si fallback ou pas de push) - SMS
    alt sms activé
        Notif->>Repo: create NotificationLog (status=QUEUED, canal=SMS)
        Notif->>SMS: POST /v1/messages<br/>{to, text, callback}
        SMS-->>Notif: messageId

        alt SMS OK
            Notif->>Repo: update status=SENT
            SMS->>Notif: webhook delivery
            Notif->>Repo: update status=DELIVERED
        else SMS échec
            Notif->>Repo: update status=FAILED
            Notif->>Bull: retry exponential (max 3 fois)
        end
    end
```

## 4. Réception parent + acquittement

```mermaid
sequenceDiagram
    autonumber
    actor Par as Parent (Aminata)
    participant FCM
    participant App as App Mobile
    participant API as PresencesController
    participant Svc as PresencesService

    FCM->>App: push notification (token device)
    App->>App: affiche notif système (écran verrouillé)
    Note over Par: Aminata sent vibration au marché

    Par->>App: déverrouille tél, tape sur notif
    App->>App: deep link "/parent/presences/:eleveId/today"
    App->>API: GET /api/v1/presences/eleve/:id?date=today
    API->>Svc: getEleveDayPresence(eleveId, user)

    Svc->>Svc: vérifier user.ownership (Aminata mère de cet enfant ?)
    Svc->>Repo: find({ecoleId, eleveId, date: today})
    Repo-->>Svc: presences (matin: ABSENT)
    Svc-->>API: presence data + alerte history
    API-->>App: 200 + data
    App-->>Par: 📱 "Kouassi (CM1) absent matin"

    Par->>App: Tape "Justifier l'absence"
    App->>API: POST /api/v1/presences/justify/:presenceId<br/>{motif: "RDV médecin", piece_jointe?}
    API->>Svc: justify(presenceId, user, motif)
    Svc->>Svc: vérifier ownership
    Svc->>Repo: update presence (statut=J, motif, justifié par parentId)
    Svc->>Audit: log(PRESENCE_JUSTIFIED_BY_PARENT)
    Svc->>NotifSvc: inform direction (push) + enseignant (info)
    Svc-->>API: { success }
    API-->>App: 200
    App-->>Par: ✅ "Justification enregistrée"
```

## 5. Mode hors-ligne (offline-first)

```mermaid
sequenceDiagram
    autonumber
    actor Ens as Enseignant
    participant App as App Angular (PWA)
    participant SW as Service Worker
    participant IDB as IndexedDB
    participant Bull as Bull Queue (server-side)
    participant API

    Note over App: navigator.onLine === false<br/>(coupure réseau)

    Ens->>App: Scan QR ou saisie manuelle
    App->>App: stratégie offline-first détectée
    App->>IDB: write presence_pending {id, ecoleId, eleveId, date, statut, timestamp_client}
    App-->>Ens: ✅ Saisi (mode hors-ligne)<br/>Indicateur "🔴 sync en attente"

    Note over App: ... plus tard ... navigator.onLine === true
    App->>SW: trigger background sync
    SW->>IDB: read all presence_pending

    loop chaque entry
        SW->>API: POST /api/v1/presences (avec timestamp_client + idempotency_key)
        API->>Svc: createPresenceWithIdempotency
        Svc->>Svc: check idempotency_key already processed
        alt nouveau
            Svc->>Repo: upsert presence
            Svc-->>API: created
            API-->>SW: 201
            SW->>IDB: delete pending entry
        else déjà traité
            Svc-->>API: existing
            API-->>SW: 200
            SW->>IDB: delete pending entry
        end
    end

    SW->>App: postMessage(sync_complete, count)
    App->>App: affiche notif "🟢 X présences synchronisées"
```

## 6. Conflict resolution (cas rare)

Si la même présence est saisie en mode offline ET en mode online (par un collègue) :

```mermaid
sequenceDiagram
    participant API
    participant Svc as PresencesService
    participant Repo

    Note over API: 2 entries reçues avec même {ecoleId, eleveId, date, demiJournee}<br/>mais timestamp_client différents
    API->>Svc: createPresence (entry A, timestamp=T1)
    Svc->>Repo: upsert
    Repo-->>Svc: OK

    API->>Svc: createPresence (entry B, timestamp=T2)
    Svc->>Repo: existing presence found
    Svc->>Svc: compare timestamps (last-write-wins par horodatage)

    alt T2 > T1
        Svc->>Repo: update (overwrite + log previous in audit)
        Note over Svc: B prévaut
    else T2 <= T1
        Svc->>Audit: log(PRESENCE_CONFLICT_KEPT_NEWER)
        Note over Svc: A reste, B ignoré + audit
    end
```

**Règle de gestion** : last-write-wins par `timestamp_client + enseignantId` (cf. [RG-PRES-08](../../02-expression-besoin/REGLES_DE_GESTION.md)).

## 7. Job batch détection retards (matinal)

```mermaid
sequenceDiagram
    autonumber
    participant Cron as Cron Service
    participant AlertWorker as AlerteAbsenceWorker
    participant Svc as PresencesService
    participant Repo
    participant Cons as ConsentRepository
    participant Bull

    Note over Cron: 09h00 (H1 + 30min après début cours)
    Cron->>AlertWorker: trigger
    AlertWorker->>Repo: getAllEcolesActive()

    loop chaque école
        AlertWorker->>Repo: getEleves(ecoleId, anneeScol_active)
        loop chaque élève
            AlertWorker->>Repo: getPresenceToday(eleveId, M)
            alt aucune saisie présence
                AlertWorker->>Cons: getNotifConsents(parentIds eleve)
                Cons-->>AlertWorker: opt-ins[]
                AlertWorker->>Bull: enqueue alert {eleveId, parents, statut=RETARD_PROBABLE}
            end
        end
    end

    Note over AlertWorker: ~15min après<br/>(13h00 ou H1+ X heures, configurable)
    Cron->>AlertWorker: trigger fin matin
    Note over AlertWorker: pour élèves toujours non pointés<br/>→ alerte ABSENT_CONFIRME
```

## 8. Liens

- [C4 COMPONENT-PRESENCES](../C4/COMPONENT-PRESENCES.md)
- [BPMN WORKFLOW-PUBLICATION-JV](../BPMN/WORKFLOW-PUBLICATION-JV.md) (pattern similaire workflow validation)
- [UJ-01 Parent](../../03-personas-parcours/parcours/UJ-01-parent-alerte-absence.md)
- [UJ-02 Enseignant](../../03-personas-parcours/parcours/UJ-02-enseignant-appel-matinal.md)
- [EPIC-PR](../../04-backlog/epics/EPIC-PR-presences-numeriques.md)
- [REGLES_DE_GESTION §RG-PRES](../../02-expression-besoin/REGLES_DE_GESTION.md)
- [ADR-006 Offline-first](../adr/ADR-006-strategie-offline-first.md)
