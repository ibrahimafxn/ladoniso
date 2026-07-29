---
id: MENTIONS_LEGALES
titre: Mentions légales Donisô (template à publier)
version: 1.0
date: 2026-05-29
référentiels: [Loi 2013-450 CI, RGPD, droit ivoirien des sociétés]
owner: DPO + Sponsor + juriste
statut: DRAFT — à finaliser avant publication R1.0 publique
---

# ⚖️ Mentions légales Donisô

> Template des mentions légales à publier sur **doniso.ci** et accessibles depuis le footer de toutes les pages de l'application Donisô.
> Les champs `[À compléter]` doivent l'être par le Sponsor + juriste avant publication officielle.

---

## 1. Éditeur du service

**Donisô** est édité par :

- **Raison sociale** : `[À compléter — Ministère de l'Éducation Nationale, de l'Enseignement Technique et de la Formation Professionnelle (MENET-FP) / Adama Systems / Structure juridique]`
- **Forme juridique** : `[À compléter — Établissement public / SARL / Association / GIE...]`
- **Capital social** : `[À compléter si applicable]`
- **Numéro RCCM** : `[À compléter]`
- **Adresse du siège social** : `[À compléter — Adresse postale en Côte d'Ivoire]`
- **Téléphone** : `[À compléter]`
- **Email contact général** : `ibrahima.fxn@gmail.com`
- **Numéro de récépissé ARTCI** : `[À compléter dès obtention — cible 2026-10-31]`

## 2. Directeur de la publication

- **Nom** : `[À compléter — Représentant légal du Sponsor]`
- **Qualité** : `[À compléter — ex: Directeur Général, Représentant MENET-FP]`

## 3. Hébergement

Le service Donisô est **hébergé en Côte d'Ivoire** (souveraineté nationale) chez :

- **Nom de l'hébergeur** : `[À compléter — Inova Africa / Orange Cloud CI / autre]`
- **Adresse** : `[À compléter]`
- **Téléphone** : `[À compléter]`
- **Site web** : `[À compléter]`

## 4. Délégué à la Protection des Données (DPO)

- **Nom** : `[À compléter dès nomination formelle]`
- **Email** : `ibrahima.fxn@gmail.com`
- **Adresse postale (DPO)** : `[À compléter]`

## 5. Conditions d'utilisation

L'utilisation de Donisô est régie par les [Conditions Générales d'Utilisation (CGU)](CGU.md). En accédant au service, l'utilisateur s'engage à respecter ces CGU.

## 6. Propriété intellectuelle

### 6.1 Marque Donisô
La marque **Donisô** (et ses variantes orthographiques **Doniso / Donisô**), ainsi que le logo Donisô, sont la propriété de `[À compléter — Sponsor / Adama Systems]`.

### 6.2 Code source
`[Option A — si propriétaire]` : Le code source de Donisô est protégé par le droit d'auteur ivoirien et international. Toute reproduction non autorisée est interdite.

`[Option B — si open-source]` : Le code source de Donisô est publié sous licence `[à choisir — AGPL v3 / EUPL v1.2 / autre]`. Consultable sur `[URL repository GitHub/GitLab]`.

### 6.3 Contenus utilisateurs
Les contenus publiés par les utilisateurs (textes, photos, vidéos) restent la propriété de leurs auteurs. En les publiant sur Donisô, ils accordent à Donisô une licence d'usage limitée nécessaire à la fourniture du service.

### 6.4 Documents officiels
Les bulletins, attestations et documents émis via Donisô sont la propriété de l'école / établissement émetteur. Donisô agit comme prestataire technique.

## 7. Données personnelles

Le traitement des données personnelles par Donisô est encadré par :
- La **Loi ivoirienne 2013-450** relative à la protection des données à caractère personnel
- Le **Règlement Général sur la Protection des Données (RGPD)** comme cadre de référence
- Le récépissé délivré par l'**ARTCI** (n° `[À compléter]`)

Voir la [Charte de protection des données](CHARTE_DONNEES.md) pour le détail.

L'utilisateur dispose des droits prévus par la loi (accès, rectification, effacement, portabilité, opposition, limitation) qu'il peut exercer en contactant : `ibrahima.fxn@gmail.com`.

En cas de litige non résolu, l'utilisateur peut saisir l'**ARTCI** : https://www.artci.ci.

## 8. Cookies & traceurs

Donisô utilise des traceurs strictement nécessaires au fonctionnement du service (authentification) et des traceurs analytiques **anonymisés** (via PostHog auto-hébergé en CI).

Voir la [Politique cookies](#-politique-cookies) ci-dessous.

### Politique cookies

| Type | Finalité | Durée | Base légale | Consentement |
|------|---------|-------|-------------|--------------|
| **Session** (`session_id`) | Connexion | 7 jours | Intérêt légitime | Non requis |
| **Sécurité** (`csrf_token`) | Anti-CSRF | Session | Intérêt légitime | Non requis |
| **Préférences** (`theme`, `lang`) | Confort | 12 mois | Intérêt légitime | Non requis |
| **Analytics anonymisés** (PostHog) | Amélioration produit | 13 mois | Consentement | **OUI** (opt-in) |

Aucun cookie tiers commercial ni publicitaire n'est utilisé.

## 9. Mineurs

Donisô traite des données concernant des **mineurs** dans le cadre de leur scolarité. Conformément à la Loi 2013-450 et au RGPD (art. 8) :

- Le consentement du responsable légal est **obligatoire** pour les utilisateurs mineurs.
- Les mineurs de **plus de 13 ans** peuvent créer un compte personnel avec consentement éclairé du responsable légal.
- Aucune décision automatisée n'est prise concernant un mineur sans intervention humaine.
- Aucun profilage commercial des mineurs n'est effectué.

Voir l'[AIPD-001 — Scolarité mineurs](templates/aipd-AIPD-001-scolarite.md) et l'[AIPD-004 — Photos](templates/aipd-AIPD-004-photos.md).

## 10. Sécurité

Donisô met en œuvre les mesures de sécurité décrites dans la [Politique de Sécurité du Système d'Information (PSSI)](POLITIQUE_SECURITE.md), comprenant notamment :
- Chiffrement AES-256 des données sensibles au repos
- TLS 1.3 en transit
- Authentification multi-facteurs pour les rôles sensibles
- Audit log des accès
- Sauvegardes chiffrées quotidiennes
- Audits annuels par tiers indépendant

En cas de violation de données susceptible de présenter un risque pour les personnes concernées, Donisô s'engage à notifier l'**ARTCI sous 72 heures** et les personnes concernées sans retard injustifié.

## 11. Responsabilité

### 11.1 Disponibilité du service
Donisô s'engage à maintenir une disponibilité du service de **99,5%** sur 30 jours glissants. Les opérations de maintenance planifiées sont annoncées au moins 7 jours à l'avance et programmées hors heures de classe.

### 11.2 Limitations
La responsabilité de Donisô ne saurait être engagée en cas de :
- Force majeure (catastrophe naturelle, panne réseau opérateur, etc.)
- Utilisation non conforme du service par les utilisateurs
- Action ou inaction d'un tiers
- Dommages indirects

### 11.3 Modération
Donisô se réserve le droit de modérer ou suspendre tout contenu ou compte ne respectant pas les CGU, après notification à l'utilisateur concerné.

## 12. Loi applicable et juridiction compétente

Les présentes mentions légales sont régies par la **loi ivoirienne**. Tout litige relatif à l'utilisation de Donisô qui ne pourrait être résolu à l'amiable sera porté devant les **tribunaux compétents d'Abidjan**.

## 13. Modification

Les présentes mentions légales peuvent être modifiées à tout moment par Donisô. La version en vigueur est celle accessible en ligne sur **doniso.ci/mentions-legales**.

Les modifications substantielles sont notifiées aux utilisateurs (email + push + bandeau in-app) au moins 30 jours avant leur entrée en vigueur.

## 14. Contact

| Type de demande | Contact |
|-----------------|---------|
| Support utilisateur | `ibrahima.fxn@gmail.com` |
| Données personnelles | `ibrahima.fxn@gmail.com` |
| Signalement sécurité | `ibrahima.fxn@gmail.com` — objet : « Signalement sécurité Donisô » |
| Presse / institutionnel | `ibrahima.fxn@gmail.com` |

---

**Version 1.0 — En vigueur à compter du** `[date de publication]`

## Annexes

- [CGU](CGU.md)
- [Charte de protection des données](CHARTE_DONNEES.md)
- [RGPD interne](RGPD.md)
- [ARTCI conformité](ARTCI.md)
