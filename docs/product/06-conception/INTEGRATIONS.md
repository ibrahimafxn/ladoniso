---
id: INTEGRATIONS
titre: Intégrations externes Donisô
version: 1.0
date: 2026-05-29
owner: Lead Dev + OPS Lead
référentiels: [OpenAPI 3.0, OAuth2, webhooks]
---

# 🔌 Intégrations externes

> Recensement complet et spec des intégrations entre Donisô et systèmes tiers. Source de vérité pour les contrats d'interface.

## 1. Vue d'ensemble

```mermaid
graph LR
    Doniso[Donisô<br/>Backend + Front]

    Doniso <-->|HTTPS REST| SIGE[SIGE/DPS<br/>MENET]
    Doniso <-->|HTTPS REST| DECO[DECO<br/>Examens]
    Doniso -->|HTTPS REST| SMS[Opérateurs SMS<br/>Orange/MTN/Moov]
    Doniso -->|HTTPS gRPC| FCM[FCM<br/>Push Android]
    Doniso -->|HTTPS REST| APNs[APNs<br/>Push iOS]
    Doniso <-->|HTTPS REST + webhook| MM[Mobile Money<br/>Wave/Orange/MTN]
    Doniso <-->|HTTPS REST| ARTCI[Portail ARTCI<br/>déclarations]
    Doniso -->|SMTP/HTTPS| Email[Email transactionnel<br/>SES/SMTP]
    Doniso <-->|S3 API| MinIO[(MinIO<br/>stockage objets)]
    Doniso -->|HTTPS| OTel[OpenTelemetry<br/>Grafana stack]

    style Doniso fill:#90EE90,stroke:#333,stroke-width:3px
    style SIGE fill:#ffa500,stroke:#333,stroke-width:2px
    style ARTCI fill:#ffa500,stroke:#333,stroke-width:2px
```

## 2. Récapitulatif

| Intégration | Direction | Protocole | Criticité | Statut |
|------------|-----------|-----------|-----------|--------|
| SIGE / DPS | Bidir | REST HTTPS | 🔴 Critique | R1.5+ |
| DECO (bulletins) | Out (validation) | REST + format PDF | 🔴 Critique | R1.5+ |
| SMS Orange CI | Out | REST | 🔴 Critique | R1.0 |
| SMS MTN CI | Out | REST | 🟠 Important | R1.0 |
| SMS Moov CI | Out | REST | 🟢 Backup | R1.5 |
| FCM (push Android) | Out | gRPC/HTTPS | 🔴 Critique | R1.0 |
| APNs (push iOS) | Out | REST | 🟠 Important | R2.0 |
| Wave Money | Bidir + webhook | REST | 🟠 Important | R1.5 |
| Orange Money | Bidir + webhook | REST | 🟠 Important | R1.5 |
| MTN Money | Bidir + webhook | REST | 🟠 Important | R1.5 |
| Portail ARTCI | Out | REST | 🟠 Important | R1.0 |
| Email transactionnel | Out | SMTP / SES | 🟢 Standard | R1.0 |
| MinIO (stockage objets) | Bidir | S3 API | 🔴 Critique | R1.0 |
| Grafana / OpenTelemetry | Out | OTel | 🟢 Standard | R1.0 |

## 3. SIGE / DPS — Interopérabilité ministère

### 3.1 Spec
- **Direction** : bidirectionnelle (Donisô → DPS pour remontées, DPS → Donisô pour référentiels)
- **Protocole** : REST HTTPS, OAuth2 client credentials (machine-to-machine)
- **Format** : JSON conforme OpenAPI 3.0
- **Versionning** : URL path `/api/sige/v1/...` (cf. [ADR-008](adr/ADR-008-versionning-api-sige.md))

### 3.2 Endpoints exposés par Donisô (consommés par DPS)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/sige/v1/effectifs?ecoleId=&anneeScol=&trimestre=` | Effectifs par classe |
| GET | `/api/sige/v1/presences?ecoleId=&periode=` | Stats présence agrégées |
| GET | `/api/sige/v1/abandons?ecoleId=&anneeScol=` | Élèves en décrochage |
| GET | `/api/sige/v1/bulletins?ecoleId=&trimestre=&anneeScol=` | Bulletins agrégés |
| GET | `/api/sige/v1/enseignants?ecoleId=` | Effectifs enseignants |

### 3.3 Endpoints consommés par Donisô (exposés par DPS)

| Method | Path DPS | Description |
|--------|----------|-------------|
| GET | `/api/dps/v1/ecoles` | Référentiel écoles officielles |
| GET | `/api/dps/v1/calendrier-scolaire?anneeScol=` | Calendrier officiel |
| GET | `/api/dps/v1/programmes` | Référentiel programmes / compétences |
| POST | `/api/dps/v1/matricules` | Génération matricule national élève |

### 3.4 Authentification
- OAuth2 client_credentials grant
- Token endpoint : `/api/sige/v1/oauth/token`
- Clés API : 1 par consommateur (DPS, DREN, partenaire intégrateur)
- Rotation annuelle obligatoire
- Audit log de chaque appel

### 3.5 Rate-limiting
- 100 req/s par clé API
- 10 000 req/jour par clé API
- 429 Too Many Requests + Retry-After

### 3.6 Documentation
- Swagger UI : `app.doniso.ci/api/sige/v1/docs`
- Schéma OpenAPI 3.0 versionné dans Git
- Changelog public

### 3.7 SLA
- Disponibilité ≥ 99,5%
- Latence p95 < 1s
- Support contractuel : J+1 ouvré

### 3.8 Risques & mitigation
- Spec DPS pas finalisée → stub côté Donisô + relance Sponsor (cf. [DEPENDENCY_MAP G-3](../05-roadmap/DEPENDENCY_MAP.md))
- Versionning DPS différent → ADR-008 garantit stabilité Donisô

## 4. DECO — Bulletins officiels

### 4.1 Spec
- **Direction** : Out (Donisô valide format DECO et émet bulletins conformes)
- **Pas d'API DECO** au sens REST — validation par épreuves (échantillons signés)
- **Validation** : pédagogue conseil DECO + récépissé "Bulletin conforme arrêté"

### 4.2 Format imposé (cf. [DECO_MENA §3](../10-conformite/DECO_MENA.md))
- PDF A4 portrait
- En-tête République CI + MENET-FP + logos
- QR code authenticité
- Filigrane "Bulletin officiel — Donisô"
- Champs obligatoires détaillés

### 4.3 Process validation DECO
1. Échantillon de bulletins envoyés DECO (par cycle)
2. Validation par pédagogue conseil
3. Récépissé "Conformité DECO" émis
4. Validation renouvelée annuellement

## 5. SMS — Notifications opérateurs CI

### 5.1 Opérateurs intégrés

| Opérateur | API | Tarification | Backup ? |
|-----------|-----|--------------|---------|
| **Orange CI** | REST `/api/sms/v1/send` | ~10-15 FCFA / SMS | Principal |
| **MTN CI** | REST `/api/sms/v2/messages` | ~10 FCFA / SMS | Secondaire |
| **Moov Africa** | REST `/api/sms/send` | ~12 FCFA / SMS | Tertiaire |

### 5.2 Routage intelligent
```
Tentative #1: Opérateur du destinataire (détecté par préfixe numéro)
  ↓ Si échec ou timeout > 30s
Tentative #2: Opérateur alternatif (le moins cher)
  ↓ Si échec
Marquer en échec + log
```

### 5.3 Spec interface (côté Donisô)
```typescript
interface SmsRequest {
  to: string;              // +225XXXXXXXXXX
  text: string;            // max 160 chars (concat si plus)
  priority: 'low' | 'normal' | 'high' | 'critical';
  callback_url?: string;   // webhook livraison
  metadata?: {
    user_id_hash: string;
    notification_id: string;
  };
}
```

### 5.4 Webhooks réception (statut livraison)
```
POST /api/webhooks/sms/{provider}
{
  message_id: string,
  status: 'sent' | 'delivered' | 'failed' | 'expired',
  delivered_at?: string,
  error_code?: string
}
```

### 5.5 Anti-spam
- Max 10 SMS / parent / jour
- Heures envoi : 06h-21h (sauf urgence)
- Opt-out facile (mot-clé STOP)

### 5.6 Tarification & SLA
- Contrat avec chaque opérateur (volume négocié)
- SLA livraison < 30s (95%)
- Reporting mensuel volume + coût par école

### 5.7 Conformité
- Audit logs envois (5 ans)
- Pas de contenu nominatif (anonymisé message si possible)
- Numéros parents jamais transmis hors CI

## 6. FCM (Firebase Cloud Messaging) — Push Android

### 6.1 Spec
- **Direction** : Out
- **Protocole** : HTTPS REST (FCM HTTP v1 API) ou gRPC
- **Authentification** : Service Account JSON (Google Cloud)

### 6.2 Endpoints
- `POST https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`

### 6.3 Format payload
```json
{
  "message": {
    "token": "<device_fcm_token>",
    "notification": {
      "title": "Présence enfant",
      "body": "Votre enfant est arrivé à l'école"
    },
    "data": {
      "type": "presence_arrived",
      "eleve_id_hash": "...",
      "deep_link": "doniso://parent/presences"
    },
    "android": {
      "priority": "high",
      "notification": {
        "channel_id": "presences"
      }
    }
  }
}
```

### 6.4 Souveraineté
- ⚠️ FCM = service Google US
- **Mitigation** : transmettre uniquement le token FCM device + payload générique (pas de PII nominative)
- Pas d'autre option fiable iOS / Android pour push fiable

### 6.5 SLA
- FCM SLA : best-effort (pas de SLA officiel)
- Cible interne : 95% des push reçus < 5s

## 7. APNs (Apple Push Notification Service) — Push iOS

### 7.1 Spec (R2.0+)
- HTTPS REST
- Authentification : JWT signé avec clé .p8 Apple
- Endpoint : `https://api.push.apple.com/3/device/{device_token}`

### 7.2 Format payload
```json
{
  "aps": {
    "alert": {
      "title": "Présence enfant",
      "body": "Votre enfant est arrivé à l'école"
    },
    "sound": "default",
    "badge": 1
  },
  "data": {
    "type": "presence_arrived",
    "deep_link": "doniso://parent/presences"
  }
}
```

### 7.3 Souveraineté
- ⚠️ APNs = service Apple US
- **Mitigation** : idem FCM (payload générique)

## 8. Mobile Money — Wave / Orange / MTN

### 8.1 Spec générale
- **Direction** : Bidir (Donisô initie + opérateur webhooks)
- **Protocole** : REST HTTPS
- **Authentification** : OAuth2 ou API key (selon opérateur)
- **Conformité** : pas de stockage données carte bancaire (Donisô n'est pas PCI-DSS)

### 8.2 Wave (CI)
- Endpoint : `https://api.wave.com/v1/...`
- Documentation : public
- Frais : ~1-2% transaction
- Webhook livraison statut

### 8.3 Orange Money CI
- Endpoint : `https://api.orange-sonatel.com/...`
- API Webhook OM Pay

### 8.4 MTN Money CI
- Endpoint : `https://api.mtn.com/v1/momo/...`
- API MoMo Open API

### 8.5 Flux paiement (générique)
```
1. Parent initie paiement dans Donisô (montant + opérateur)
2. Donisô → opérateur : POST /payment/initiate
3. Opérateur retourne payment_id + redirection (USSD ou push)
4. Parent confirme côté opérateur (PIN sur téléphone)
5. Opérateur → Donisô (webhook) : statut
6. Donisô génère reçu PDF + push parent
```

### 8.6 Sécurité
- Signature des webhooks (HMAC)
- Idempotency keys pour éviter doublons
- Reconciliation quotidienne avec opérateurs

## 9. Portail ARTCI

### 9.1 Spec
- **Direction** : Out (déclarations, notifications violations)
- **Protocole** : Selon procédure ARTCI (email recommandé + portail web)
- **Pas d'API REST publique ARTCI** à ce jour

### 9.2 Usages Donisô
- Dépôt initial dossier récépissé (cf. [ARTCI](../10-conformite/ARTCI.md))
- Notification violation 72h (cf. [template](../10-conformite/templates/notif-violation-ARTCI.md))
- Renouvellement annuel / audit

## 10. Email transactionnel

### 10.1 Options
- **SMTP self-hosted** (Postfix sur infra CI)
- **AWS SES** (US — déconseillé pour souveraineté)
- **Mailjet** (FR — possible)

### 10.2 Spec
- Format : MIME multipart (HTML + texte)
- Templates : Handlebars / MJML
- Authentification : SPF + DKIM + DMARC

### 10.3 Cas d'usage
- Activation compte parent (R1.0)
- Reset mot de passe
- Bulletins (lien de téléchargement)
- Newsletters opt-in

### 10.4 Souveraineté
- **Préférence** : SMTP self-hosted en CI (souveraineté)
- Backup : Mailjet (UE, alignement RGPD)

## 11. MinIO — Stockage objets

### 11.1 Spec
- API S3 standard (compatible AWS SDK)
- Authentification : access key + secret key
- Buckets :
  - `photos-jv` (photos journal de vie)
  - `bulletins-pdf` (bulletins générés)
  - `documents` (PV, documents officiels)
  - `backups` (snapshots)
  - `static-assets` (UI assets)

### 11.2 Configuration
- Chiffrement SSE-S3 / SSE-KMS
- Lifecycle policies (archivage 5 ans puis suppression)
- URL signées (TTL court : 15 min pour parents, 24h pour direction)

### 11.3 Souveraineté
- 100% hébergé en CI (cluster 3 nœuds)
- Backups vers site DR distinct

Voir [ADR-004](adr/ADR-004-stockage-minio-r2.md) et [ARCHITECTURE §8.2](ARCHITECTURE.md).

## 12. Observabilité — OpenTelemetry

### 12.1 Spec
- Format : OTLP (OpenTelemetry Protocol)
- Push HTTPS vers collector Grafana

### 12.2 Données envoyées
- Métriques applicatives (req/s, latency, erreurs)
- Traces distribuées
- Logs structurés JSON

### 12.3 Pas de PII
- Anonymisation IDs (HMAC)
- Pas de payload sensibles dans traces

## 13. Gestion des contrats d'interface

### 13.1 Versionning
- Toutes les API externes versionnées (cf. ADR-008)
- Breaking changes annoncés 12 mois avant
- Changelog public

### 13.2 Documentation
- OpenAPI 3.0 pour toute API publique
- Swagger UI publique pour API SIGE
- Postman collections pour intégrateurs

### 13.3 Tests d'intégration
- Tests contractuels (Pact ou équivalent) — R2.0+
- Smoke tests des intégrations en CI
- Tests de bout en bout (E2E) pour paiements

### 13.4 Monitoring
- Latence par intégration (Grafana)
- Taux d'erreur par intégration
- Alerting si > 1% errors sur 5 min

## 14. Risques d'intégration

| Risque | Mitigation |
|--------|-----------|
| Indisponibilité opérateur SMS | Multi-opérateur + circuit breaker |
| Changement API DPS | Stabilisation contrat + comité trimestriel |
| Souveraineté FCM/APNs | Payload générique sans PII |
| Rate-limit Mobile Money | Queue + backoff |
| Webhook spoofé | Signature HMAC + IP allowlist |
| Coût SMS explose | Anti-spam + quota par école |

## 15. Liens

- [ARCHITECTURE](ARCHITECTURE.md)
- [ADR-004 MinIO](adr/ADR-004-stockage-minio-r2.md)
- [ADR-007 ML séparé](adr/ADR-007-service-ml-separe.md)
- [ADR-008 Versionning API SIGE](adr/ADR-008-versionning-api-sige.md)
- [US-SIGE-02](../04-backlog/user-stories/US-SIGE-02-api-sige.md)
- [US-SIGE-04](../04-backlog/user-stories/US-SIGE-04-endpoints-lecture.md)
- [US-SIGE-05](../04-backlog/user-stories/US-SIGE-05-commandes-sync-etablissements.md)
- [US-SIGE-06](../04-backlog/user-stories/US-SIGE-06-webhooks-evenements.md)
- [US-SIGE-07](../04-backlog/user-stories/US-SIGE-07-documentation-openapi.md)
- [DECO_MENA](../10-conformite/DECO_MENA.md)
- [ARTCI](../10-conformite/ARTCI.md)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
- [DEPENDENCY_MAP §4 (dépendances externes)](../05-roadmap/DEPENDENCY_MAP.md)

## Registre des repas et suivi journalier

Sous `/api/v1/cantine/repas`, les dates suivent le format `AAAA-MM-JJ`. L’école provient de la session.

- `GET journee?date=…` indique si la journée est clôturée. La direction et les administrateurs utilisent `PATCH journee` avec `date` et le booléen `closed` pour clôturer ou rouvrir les repas et le suivi de toutes les sections.
- `GET etats?date=…` fournit à la direction et aux ATSEM les identifiants, états et révisions du périmètre autorisé. Les familles retrouvent le statut via le suivi de leur enfant, même sans autre observation. Les notes internes restent dans le registre.
- `PATCH :eleveId` accepte la révision lue par le client. En cas de conflit HTTP 409, relire la fiche avant de confirmer la correction. `GET journal?date=…` réserve à la direction et aux administrateurs les changements et validations enregistrés depuis la mise en service.
- Une écriture en cours empêche la clôture. Après un arrêt brutal, si le conflit persiste, l’exploitation doit vérifier les réservations dans `cantine_journees.writers` pour l’école et la date concernées. Avant toute suppression d’une réservation orpheline, arrêter les écritures sur toutes les instances et contrôler les dernières données sauvegardées.


## Transfert de classe au sein d’une école

Depuis la fiche élève, les rôles DIRECTEUR et ADMIN utilisent les deux routes suivantes. L’école est déduite du compte authentifié.

| Méthode et route | Contrat |
|---|---|
| `PUT /api/v1/inscriptions/:eleveId/section` | Envoyer `sourceId` (classe affichée), `sectionId` (destination) et éventuellement `motif` (250 caractères maximum). La réponse contient `sectionId` et `message`. |
| `GET /api/v1/inscriptions/:eleveId/transferts` | Historique du plus récent au plus ancien avec date, année, auteur, noms des deux classes au moment du transfert et motif éventuel. |

Le transfert concerne un élève actif et deux classes distinctes de la même école et de l’année active. La destination doit être active et disposer d’une place. Une affectation devenue obsolète entraîne un conflit HTTP 409. Recharger alors la fiche avant de confirmer à nouveau.

La transaction MongoDB met à jour la fiche, les dossiers inscrits et les réinscriptions validées de l’année, puis crée la trace. Utiliser un replica set ou un cluster compatible avec les transactions. Les pointages, évaluations, paiements et années antérieures restent dans leur contexte historique. Aucun recalcul de tarif ni changement de niveau demandé à l’inscription n’est effectué.

## Annexe — Endpoints REST exposés (généré)

<!-- BEGIN: AUTO-GENERATED-ENDPOINTS -->
_Section générée automatiquement par `scripts/docs/openapi-to-md.ts` le 2026-12-31._

**Synthèse** : 148 endpoints répartis sur 30 controllers.

### AdminController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/admin/audit` | `getAudit` | — | — |
| `GET` | `/api/v1/admin/dashboard` | `getDashboard` | — | — |
| `GET` | `/api/v1/admin/ecoles` | `getEcoles` | — | — |
| `GET` | `/api/v1/admin/ecoles-page` | `directory` | — | — |
| `GET` | `/api/v1/admin/ecoles/:id/kpis` | `getSchoolKpis` | — | — |
| `GET` | `/api/v1/admin/snpe-readiness` | `getSnpeReadiness` | — | — |

### AdminSubscriptionsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/admin/subscriptions` | `overview` | — | — |
| `GET` | `/api/v1/admin/subscriptions/ecoles/:id` | `detail` | — | — |

### AlertingController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/alerting/anomalies` | `getAnomalies` | — | — |
| `POST` | `/api/v1/alerting/traitement` | `traiter` | — | — |
| `POST` | `/api/v1/alerting/traitement/reouvrir` | `reouvrir` | — | — |
| `GET` | `/api/v2/alerting/anomalies` | `getAnomalies` | — | — |
| `POST` | `/api/v2/alerting/traitement` | `traiter` | — | — |
| `POST` | `/api/v2/alerting/traitement/reouvrir` | `reouvrir` | — | — |

### AllParentsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/parents/me` | `getMe` | — | — |

### AppController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api` | `getHello` | — | — |

### BreachNotificationController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `POST` | `/api/v1/breach-notifications` | `declarer` | — | — |
| `GET` | `/api/v1/breach-notifications` | `lister` | — | — |
| `PATCH` | `/api/v1/breach-notifications/:id/notifier-personnes` | `notifierPersonnes` | — | — |

### CahierController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/cahier/classe/:id` | `liste` | — | — |
| `PUT` | `/api/v1/cahier/classe/:id/format` | `format` | — | — |
| `POST` | `/api/v1/cahier/cours` | `publier` | — | — |
| `PUT` | `/api/v1/cahier/cours/:id/correction/:copieId` | `corriger` | — | — |
| `PUT` | `/api/v1/cahier/cours/:id/remise/:eleveId` | `remettre` | — | — |
| `GET` | `/api/v1/cahier/cours/:id/support` | `support` | — | — |
| `GET` | `/api/v2/cahier/classe/:id` | `liste` | — | — |
| `PUT` | `/api/v2/cahier/classe/:id/format` | `format` | — | — |
| `POST` | `/api/v2/cahier/cours` | `publier` | — | — |
| `PUT` | `/api/v2/cahier/cours/:id/correction/:copieId` | `corriger` | — | — |
| `PUT` | `/api/v2/cahier/cours/:id/remise/:eleveId` | `remettre` | — | — |
| `GET` | `/api/v2/cahier/cours/:id/support` | `support` | — | — |

### CantineController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/cantine` | `list` | — | — |
| `GET` | `/api/v1/cantine/:id` | `getById` | — | — |
| `PATCH` | `/api/v1/cantine/:id` | `update` | — | — |
| `GET` | `/api/v1/cantine/historique` | `historique` | — | — |

### CantineRepasController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/cantine/repas` | `getBySection` | — | — |
| `GET` | `/api/v1/cantine/repas/historique` | `getHistorique` | — | — |

### ConnecteurSigeController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/connecteur-sige/apercu` | `apercu` | — | — |
| `GET` | `/api/v1/connecteur-sige/delta` | `delta` | — | — |
| `GET` | `/api/v1/connecteur-sige/export` | `export` | — | — |
| `GET` | `/api/v1/connecteur-sige/qualite` | `qualite` | — | — |
| `GET` | `/api/v1/connecteur-sige/schema` | `schema` | — | — |
| `GET` | `/api/v1/connecteur-sige/schema/validate` | `validateSchema` | — | — |
| `GET` | `/api/v2/connecteur-sige/apercu` | `apercu` | — | — |
| `GET` | `/api/v2/connecteur-sige/delta` | `delta` | — | — |
| `GET` | `/api/v2/connecteur-sige/export` | `export` | — | — |
| `GET` | `/api/v2/connecteur-sige/qualite` | `qualite` | — | — |
| `GET` | `/api/v2/connecteur-sige/schema` | `schema` | — | — |
| `GET` | `/api/v2/connecteur-sige/schema/validate` | `validateSchema` | — | — |

### DataResidencyController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/data-residency` | `getTableauBord` | — | — |
| `GET` | `/api/v1/data-residency/attestation` | `getAttestation` | — | — |
| `GET` | `/api/v2/data-residency` | `getTableauBord` | — | — |
| `GET` | `/api/v2/data-residency/attestation` | `getAttestation` | — | — |

### DevicesController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `POST` | `/api/devices/push-token` | `register` | — | — |
| `DELETE` | `/api/devices/push-token` | `remove` | — | — |

### DsarController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/dsar` | `liste` | — | — |
| `PATCH` | `/api/v1/dsar/:id` | `traiter` | — | — |
| `GET` | `/api/v2/dsar` | `liste` | — | — |
| `PATCH` | `/api/v2/dsar/:id` | `traiter` | — | — |

### EmploiDuTempsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/emploi-du-temps` | `findBySection` | — | — |
| `POST` | `/api/v1/emploi-du-temps` | `create` | — | — |
| `PATCH` | `/api/v1/emploi-du-temps/:id` | `update` | — | — |
| `DELETE` | `/api/v1/emploi-du-temps/:id` | `remove` | — | — |
| `GET` | `/api/v1/emploi-du-temps/conformite` | `getConformite` | — | — |
| `PATCH` | `/api/v1/emploi-du-temps/propositions/:id` | `decider` | — | — |
| `PATCH` | `/api/v1/emploi-du-temps/reglages/mode` | `mode` | — | — |
| `GET` | `/api/v1/emploi-du-temps/suivi` | `suivi` | — | — |

### ExtraScolaireController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/extra-scolaire/activites` | `findActivites` | — | — |
| `POST` | `/api/v1/extra-scolaire/activites` | `createActivite` | — | — |
| `PATCH` | `/api/v1/extra-scolaire/activites/:id` | `updateActivite` | — | — |
| `DELETE` | `/api/v1/extra-scolaire/activites/:id` | `archiveActivite` | — | — |
| `POST` | `/api/v1/extra-scolaire/activites/:id/inscriptions` | `inscrireEleve` | — | — |
| `DELETE` | `/api/v1/extra-scolaire/activites/:id/inscriptions/:eleveId` | `retirerEleve` | — | — |
| `GET` | `/api/v1/extra-scolaire/dashboard` | `dashboard` | — | — |

### GaleriePartagePublicController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/galerie-partage/:token` | `getAlbumByToken` | — | — |

### GroupesController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/groupes` | `classes` | — | — |
| `GET` | `/api/v1/groupes/:section` | `lire` | — | — |
| `PUT` | `/api/v1/groupes/:section` | `sauver` | — | — |
| `GET` | `/api/v2/groupes` | `classes` | — | — |
| `GET` | `/api/v2/groupes/:section` | `lire` | — | — |
| `PUT` | `/api/v2/groupes/:section` | `sauver` | — | — |

### HealthController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/health/liveness` | `liveness` | — | — |

### InscriptionsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/inscriptions/:slug/ping` | `ping` | — | — |

### InstitutionnelController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/institutionnel/home` | `home` | — | — |
| `GET` | `/api/v1/institutionnel/profiles` | `profiles` | — | — |
| `GET` | `/api/v2/institutionnel/home` | `home` | — | — |
| `GET` | `/api/v2/institutionnel/profiles` | `profiles` | — | — |

### MetricsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/metrics/status` | `status` | — | — |

### ParentProfileController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/parent-profile/me` | `getMe` | — | — |
| `PATCH` | `/api/v1/parent-profile/me` | `updateMe` | — | — |

### PilotageNationalController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/pilotage-national/bilan` | `getBilan` | — | — |
| `GET` | `/api/v1/pilotage-national/bilan.xlsx` | `exportBilan` | — | — |
| `GET` | `/api/v1/pilotage-national/carte` | `getCarteScolaire` | — | — |
| `GET` | `/api/v1/pilotage-national/cartographie/ecoles` | `getCartographieEcoles` | — | — |
| `GET` | `/api/v1/pilotage-national/conformite-artci` | `getConformiteArtci` | — | — |
| `GET` | `/api/v1/pilotage-national/couverture` | `getCouverture` | — | — |
| `GET` | `/api/v1/pilotage-national/demographie` | `getDemographie` | — | — |
| `GET` | `/api/v1/pilotage-national/financier` | `getFinancier` | — | — |
| `GET` | `/api/v1/pilotage-national/inclusion` | `getInclusion` | — | — |
| `GET` | `/api/v1/pilotage-national/resultats` | `getResultats` | — | — |
| `GET` | `/api/v1/pilotage-national/synthese` | `getSynthese` | — | — |
| `GET` | `/api/v2/pilotage-national/bilan` | `getBilan` | — | — |
| `GET` | `/api/v2/pilotage-national/bilan.xlsx` | `exportBilan` | — | — |
| `GET` | `/api/v2/pilotage-national/carte` | `getCarteScolaire` | — | — |
| `GET` | `/api/v2/pilotage-national/cartographie/ecoles` | `getCartographieEcoles` | — | — |
| `GET` | `/api/v2/pilotage-national/conformite-artci` | `getConformiteArtci` | — | — |
| `GET` | `/api/v2/pilotage-national/couverture` | `getCouverture` | — | — |
| `GET` | `/api/v2/pilotage-national/demographie` | `getDemographie` | — | — |
| `GET` | `/api/v2/pilotage-national/financier` | `getFinancier` | — | — |
| `GET` | `/api/v2/pilotage-national/inclusion` | `getInclusion` | — | — |
| `GET` | `/api/v2/pilotage-national/resultats` | `getResultats` | — | — |
| `GET` | `/api/v2/pilotage-national/synthese` | `getSynthese` | — | — |

### PoliciesController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/policies/required/me` | `requiredForMe` | — | — |

### PortailFamilleController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/portail-famille/dossiers` | `mesDossiers` | — | — |
| `GET` | `/api/v1/portail-famille/dossiers/:id` | `detail` | — | — |
| `PATCH` | `/api/v1/portail-famille/dossiers/:id` | `majDossier` | — | — |
| `GET` | `/api/v1/portail-famille/dossiers/:id/autorisations` | `autorisations` | — | — |
| `PATCH` | `/api/v1/portail-famille/dossiers/:id/autorisations` | `majAutorisations` | — | — |
| `GET` | `/api/v1/portail-famille/dossiers/:id/completude` | `completude` | — | — |
| `GET` | `/api/v1/portail-famille/reinscription/:slug/enfants` | `enfantsReinscription` | — | — |

### PushController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `POST` | `/api/v1/push/subscriptions` | `register` | — | — |
| `DELETE` | `/api/v1/push/subscriptions` | `unregister` | — | — |
| `GET` | `/api/v1/push/subscriptions/me` | `listMine` | — | — |
| `GET` | `/api/v1/push/vapid-public-key` | `publicKey` | — | — |
| `POST` | `/api/v2/push/subscriptions` | `register` | — | — |
| `DELETE` | `/api/v2/push/subscriptions` | `unregister` | — | — |
| `GET` | `/api/v2/push/subscriptions/me` | `listMine` | — | — |
| `GET` | `/api/v2/push/vapid-public-key` | `publicKey` | — | — |

### SchoolAlertsController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `POST` | `/api/v1/notifications/appel` | `remindAttendance` | — | — |
| `POST` | `/api/v1/notifications/bulletin` | `announceReport` | — | — |
| `POST` | `/api/v2/notifications/appel` | `remindAttendance` | — | — |
| `POST` | `/api/v2/notifications/bulletin` | `announceReport` | — | — |

### SchoolsPublicController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/schools/public/:id/login-branding` | `getPublicLoginBranding` | — | — |
| `GET` | `/api/v1/schools/public/by-slug/:slug/login-branding` | `getPublicLoginBrandingBySlug` | — | — |
| `GET` | `/api/v1/schools/public/directory` | `searchPublicDirectory` | — | — |
| `GET` | `/api/v2/etablissements/public/:id/login-branding` | `getPublicLoginBranding` | — | — |
| `GET` | `/api/v2/etablissements/public/by-slug/:slug/login-branding` | `getPublicLoginBrandingBySlug` | — | — |
| `GET` | `/api/v2/etablissements/public/directory` | `searchPublicDirectory` | — | — |
| `GET` | `/api/v2/schools/public/:id/login-branding` | `getPublicLoginBranding` | — | — |
| `GET` | `/api/v2/schools/public/by-slug/:slug/login-branding` | `getPublicLoginBrandingBySlug` | — | — |
| `GET` | `/api/v2/schools/public/directory` | `searchPublicDirectory` | — | — |

### StatmenController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/statmen/export` | `export` | — | — |
| `GET` | `/api/v1/statmen/export-sige-locaux` | `exportSigeLocaux` | — | — |
| `GET` | `/api/v2/rapports/export` | `export` | — | — |
| `GET` | `/api/v2/rapports/export-sige-locaux` | `exportSigeLocaux` | — | — |
| `GET` | `/api/v2/statmen/export` | `export` | — | — |
| `GET` | `/api/v2/statmen/export-sige-locaux` | `exportSigeLocaux` | — | — |

### WebhooksController

| Méthode | Chemin | Handler | Roles | Summary |
|--------|--------|---------|-------|---------|
| `GET` | `/api/v1/webhooks/plans` | `plans` | — | — |

<!-- END: AUTO-GENERATED-ENDPOINTS -->
