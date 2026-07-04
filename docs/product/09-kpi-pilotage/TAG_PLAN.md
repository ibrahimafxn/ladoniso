---
id: TAG_PLAN
titre: Plan de taggage analytics Donisô
version: 1.0
date: 2026-05-29
owner: PO + Data Lead
référentiels: [Snowplow / GA4 / PostHog spec]
outil_principal: PostHog self-hosted (RGPD-friendly)
outil_complement: Plausible (web analytics privacy-first)
---

# 🏷️ Tag Plan — Plan de taggage analytics

> Spécification des **événements** à tracker dans Donisô pour piloter le produit (cf. [KPI_PRODUIT](KPI_PRODUIT.md)), mesurer adoption (cf. [HEART, AARRR](KPI_PRODUIT.md)) et améliorer l'UX.
> **Respect RGPD** : pas de donnée nominative trackée — uniquement événements d'usage.

## 1. Principes directeurs

- **Privacy-first** : pas de PII (Personally Identifiable Information) dans les événements.
- **Anonymisation** : IDs utilisateurs hashés (HMAC), pas d'email/téléphone en clair.
- **Self-hosted** : PostHog et Plausible hébergés en CI (souveraineté).
- **Consent** : opt-in explicite à l'inscription (parent / enseignant peuvent désactiver).
- **Retention** : 13 mois (purge auto), agrégats anonymes au-delà.
- **Pas de tracking enfant** : élèves < 13 ans ne sont pas trackés individuellement.

## 2. Architecture

```
┌──────────────────────────────────────────────────────┐
│  App Angular / Mobile                                │
│  └─ Wrapper analytics service                        │
│     ├─ posthog.capture(event, props)                 │
│     └─ check consent + filter PII                    │
└──────────────────────────────────────────────────────┘
                          ↓
┌──────────────────────────────────────────────────────┐
│  PostHog self-hosted CI (events produit)             │
│  + Plausible CI (web analytics PWA)                  │
└──────────────────────────────────────────────────────┘
                          ↓
┌──────────────────────────────────────────────────────┐
│  Dashboards & rapports                               │
│  - Grafana (synthèse opérationnelle)                 │
│  - PostHog dashboards (produit / funnels)            │
│  - Notion (reporting hebdo PO)                       │
└──────────────────────────────────────────────────────┘
```

## 3. Conventions

### 3.1 Nommage événement
- Format `snake_case`
- Préfixe par module : `auth_*`, `presence_*`, `journal_*`, etc.
- Verbe au passé : `*_clicked`, `*_submitted`, `*_failed`

### 3.2 Propriétés (params) communes

| Propriété | Type | Notes |
|----------|------|-------|
| `user_id_hash` | string | HMAC-SHA256 de userId (anonymisation) |
| `role` | enum | ADMIN / DIRECTEUR / ENSEIGNANT / PARENT / ELEVE / ATSEM / DREN / DGPE / DPS / DISI / MINISTRE |
| `ecole_id_hash` | string | HMAC-SHA256 de ecoleId |
| `cycle` | enum | PRESCOLAIRE / PRIMAIRE / COLLEGE / LYCEE |
| `niveau_section` | enum | TPS / PS / ... / Tle |
| `platform` | enum | web / mobile_pwa / mobile_capacitor_android / mobile_capacitor_ios |
| `app_version` | string | ex: "1.0.3" |
| `online` | boolean | false si action hors-ligne |
| `language` | string | "fr-CI" / etc. |

### 3.3 Propriétés à NE JAMAIS envoyer
- ❌ Email, téléphone, nom, prénom
- ❌ ID élève
- ❌ Notes scolaires exactes
- ❌ Contenu textuel de message
- ❌ Photos / URLs photos
- ❌ Données santé / PAI
- ❌ Adresse IP (sauf masquée pour analytics agrégés)

## 4. Catalogue d'événements par module

### 4.1 Authentification

| Event | Props | Trigger | KPI lié |
|-------|-------|---------|---------|
| `auth_login_attempted` | `role`, `platform`, `mfa_required` | Tentative login | Sécurité, UX |
| `auth_login_succeeded` | `role`, `platform`, `mfa_used`, `duration_ms` | Login réussi | Adoption |
| `auth_login_failed` | `role`, `platform`, `reason` (locked/wrong_password/timeout) | Échec login | UX, Sécu |
| `auth_mfa_setup_started` | `role` | Activation MFA initiée | Sécu |
| `auth_mfa_setup_completed` | `role`, `duration_ms` | MFA activé | Sécu |
| `auth_password_reset_requested` | `role` | Demande reset | UX |
| `auth_session_expired` | `role`, `platform`, `duration_session_min` | Session expirée | UX |

### 4.2 Onboarding

| Event | Props | KPI |
|-------|-------|-----|
| `onboarding_started` | `role` | Activation funnel |
| `onboarding_step_completed` | `role`, `step_index`, `step_name` | Activation |
| `onboarding_completed` | `role`, `duration_total_sec`, `steps_count` | Activation |
| `onboarding_skipped` | `role`, `at_step` | UX (frictions) |

### 4.3 Présences (F4)

| Event | Props | KPI |
|-------|-------|-----|
| `presence_session_opened` | `cycle`, `niveau_section`, `online` | Engagement enseignant |
| `presence_qr_scanned` | `cycle`, `scan_duration_ms`, `online` | Performance UX |
| `presence_qr_failed` | `reason` (expired/invalid/wrong_school) | Bug/UX |
| `presence_manual_entered` | `cycle`, `online` | Adoption |
| `presence_validated` | `cycle`, `total_eleves`, `presents`, `absents`, `retards`, `duration_total_sec`, `online` | Performance + KPI métier |
| `presence_alert_triggered` | `niveau_section`, `delay_minutes_after_start` | KPI métier |
| `presence_offline_sync_completed` | `count_synced`, `duration_sync_sec` | Robustesse offline |

### 4.4 Journal de vie (F6)

| Event | Props | KPI |
|-------|-------|-----|
| `journal_compose_started` | `role`, `cycle`, `niveau_section` | Engagement |
| `journal_photo_added` | `cycle`, `count_photos`, `consent_check_passed` | Conformité |
| `journal_consent_check_failed` | `count_enfants_sans_consent` | ⚠️ Sécurité (suivi) |
| `journal_submitted` | `cycle`, `niveau_section`, `has_photos`, `count_photos` | Adoption |
| `journal_validated_by_direction` | `cycle`, `duration_pending_h` (entre submit et validation) | SLA direction |
| `journal_rejected_by_direction` | `cycle`, `rejection_reason_code` | Qualité publications |
| `journal_published` | `cycle`, `count_destinataires` | Diffusion |
| `journal_read_by_parent` | `delay_after_publish_min` | Engagement parents |

### 4.5 Carnet de compétences (F5)

| Event | Props | KPI |
|-------|-------|-----|
| `carnet_competence_evaluated` | `cycle`, `referentiel`, `statut` (atteint/encours/non) | Adoption |
| `carnet_consulted_by_parent` | `cycle` | Engagement parents |
| `carnet_pdf_exported` | `cycle`, `format` (deco/standard) | Usage feature |

### 4.6 Messagerie (F7)

| Event | Props | KPI |
|-------|-------|-----|
| `message_composed` | `from_role`, `to_role`, `has_audio`, `has_attachment` | Adoption |
| `message_sent` | `from_role`, `to_role`, `is_class_broadcast` | Volume |
| `message_read` | `from_role`, `to_role`, `delay_read_h` | Engagement |
| `message_audio_recorded` | `from_role`, `duration_sec` | Adoption audio |
| `message_audio_played` | `from_role`, `played_duration_sec` | Engagement audio |
| `message_translated` | `from_lang`, `to_lang` | i18n R2.0+ |

### 4.7 Agenda (F8)

| Event | Props | KPI |
|-------|-------|-----|
| `agenda_event_created` | `event_type`, `scope` (classe/section/ecole) | Adoption |
| `agenda_event_viewed` | `event_type`, `role` | Engagement |
| `agenda_rsvp_responded` | `event_type`, `response` | Engagement |

### 4.8 Tableau de bord (F11)

| Event | Props | KPI |
|-------|-------|-----|
| `dashboard_opened` | `role`, `dashboard_type` (ecole/iepp/dren/national) | Adoption pilotage |
| `dashboard_drilldown` | `from_level`, `to_level` | Engagement |
| `dashboard_kpi_clicked` | `kpi_name`, `role` | UX (quels KPI utiles) |
| `dashboard_export_requested` | `role`, `format` (pdf/excel) | Usage feature |
| `dashboard_filter_applied` | `role`, `filter_type`, `filter_value_anonymized` | UX |

### 4.9 Bulletins (F10)

| Event | Props | KPI |
|-------|-------|-----|
| `bulletin_note_entered` | `cycle`, `matiere_code`, `role` | Adoption |
| `bulletin_validated_by_principal` | `cycle`, `count_eleves` | Workflow |
| `bulletin_validated_by_direction` | `cycle`, `duration_to_validate_h` | SLA |
| `bulletin_pdf_generated` | `cycle`, `generation_duration_ms` | Perf |
| `bulletin_consulted_by_parent` | `cycle`, `delay_after_publish_h` | Engagement |
| `bulletin_pdf_downloaded` | `cycle`, `role` | Usage |

### 4.10 Mobile / PWA (F15)

| Event | Props | KPI |
|-------|-------|-----|
| `pwa_install_prompt_shown` | `platform` | Conversion PWA |
| `pwa_install_accepted` | `platform` | Conversion |
| `pwa_install_dismissed` | `platform` | UX |
| `app_offline_mode_entered` | `role`, `module` | Robustesse |
| `app_online_mode_resumed` | `role`, `offline_duration_min` | Robustesse |
| `app_sync_completed` | `role`, `count_items`, `duration_sec` | Robustesse |
| `app_sync_failed` | `role`, `reason`, `count_items` | ⚠️ Bug |
| `push_notification_received` | `notif_type`, `delay_send_to_receive_sec` | Performance |
| `push_notification_opened` | `notif_type`, `delay_receive_to_open_sec` | Engagement |

### 4.11 Paiements Mobile Money (R1.5+)

| Event | Props | KPI |
|-------|-------|-----|
| `payment_initiated` | `provider` (wave/orange/mtn), `amount_range`, `category` (scolarite/cantine) | Adoption |
| `payment_completed` | `provider`, `amount_range`, `duration_sec` | Conversion |
| `payment_failed` | `provider`, `reason_code` | UX |
| `payment_receipt_downloaded` | `category` | Usage |

### 4.12 IA / Alertes (R1.5+)

| Event | Props | KPI |
|-------|-------|-----|
| `ia_alert_displayed` | `alert_type`, `role` | Adoption |
| `ia_alert_acted_on` | `alert_type`, `role`, `action_taken` | Utilité |
| `ia_alert_dismissed` | `alert_type`, `role`, `reason` | Faux positifs |

### 4.13 Consentements RGPD

| Event | Props | KPI |
|-------|-------|-----|
| `consent_given` | `consent_type` (T-001/004/007/008), `value` (true/false) | Conformité |
| `consent_revoked` | `consent_type` | Conformité |
| `consent_modified` | `consent_type`, `new_value` | Conformité |
| `data_export_requested` | `role` (RGPD art. 15) | Conformité |
| `data_deletion_requested` | `role` (RGPD art. 17) | Conformité |
| `mes_donnees_consulted` | `role` | UX RGPD |

### 4.14 Support / helpdesk

| Event | Props | KPI |
|-------|-------|-----|
| `support_ticket_created` | `category`, `priority`, `role` | Support |
| `support_faq_searched` | `query_anonymized` | Self-service |
| `support_faq_consulted` | `article_id` | Self-service |
| `support_chat_started` | `role` | Support |

## 5. Funnels critiques

### 5.1 Funnel Onboarding parent
```
auth_login_succeeded (1ère fois)
  ↓
onboarding_started
  ↓
onboarding_step_completed (×N)
  ↓
onboarding_completed
  ↓
consent_given (T-007 notifs)
  ↓
1ère action (presence_alert_received OR journal_read OR message_read)
```
**Cible** : ≥ 70% complétion onboarding.

### 5.2 Funnel Appel matinal enseignant
```
auth_login_succeeded
  ↓
presence_session_opened
  ↓
presence_qr_scanned ×N (OR presence_manual_entered ×N)
  ↓
presence_validated
  ↓
(automatique) presence_alert_triggered (pour absents)
```
**Cible** : durée totale < 5 min pour 60 élèves.

### 5.3 Funnel Publication journal de vie
```
journal_compose_started
  ↓
journal_photo_added
  ↓
(consent check)
  ↓
journal_submitted
  ↓
journal_validated_by_direction
  ↓
journal_published
  ↓
journal_read_by_parent (×% destinataires)
```
**Cible** : 80% publications validées < 24h, 70% lues par parents < 48h.

## 6. Dashboards PostHog clés

| Dashboard | Audience | Contenu |
|-----------|----------|---------|
| Adoption | PO + Sponsor | DAU/WAU/MAU par rôle, par école |
| Engagement | PO | Sessions/jour, durée, retention |
| Funnels critiques | PO + UX | 3 funnels §5 |
| Performance | PO + Tech | Durées actions critiques |
| Conformité | DPO | Consentements, exports, suppressions |
| Mobile/offline | PO + Tech | Sync, robustesse |

## 7. Implémentation

### 7.1 Service Angular
```typescript
// analytics.service.ts
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  capture(eventName: string, props: EventProps): void {
    if (!this.hasConsent()) return;
    const filtered = this.filterPII(props);
    const enriched = { ...filtered, ...this.commonProps() };
    posthog.capture(eventName, enriched);
  }
}
```

### 7.2 Hashing IDs
```typescript
hashId(id: string): string {
  return createHmac('sha256', ANALYTICS_SECRET)
    .update(id)
    .digest('hex')
    .slice(0, 16);
}
```

### 7.3 Consent guard
```typescript
hasConsent(): boolean {
  return this.user.optIns.analytics === true;
}
```

## 8. Gouvernance du tag plan

### 8.1 Process modification
1. Toute nouvelle feature → proposer events dans la PR
2. Revue PO + Data Lead avant merge
3. Documentation mise à jour ce fichier

### 8.2 Audit semestriel
- Vérifier que pas de PII trackée
- Purger événements obsolètes
- Mettre à jour KPI cibles

### 8.3 Reporting
- **Hebdo** : PO snapshot
- **Mensuel** : COPIL synthèse
- **Trimestriel** : revue funnels + ajustement

## 9. Conformité

- **ARTCI** : tag plan documenté dans le dossier de récépissé.
- **RGPD** : consentement opt-in obligatoire à l'inscription, révocable.
- **AIPD** : impact analytics évalué (faible — pas de PII).
- **Audit log** : modifications du tag plan tracées.

## 10. Liens

- [KPI_PRODUIT](KPI_PRODUIT.md)
- [KPI_METIER](KPI_METIER.md)
- [DASHBOARD_PILOTAGE](DASHBOARD_PILOTAGE.md)
- [RGPD](../10-conformite/RGPD.md)
- [ARTCI](../10-conformite/ARTCI.md)
- [POLITIQUE_SECURITE](../10-conformite/POLITIQUE_SECURITE.md)
