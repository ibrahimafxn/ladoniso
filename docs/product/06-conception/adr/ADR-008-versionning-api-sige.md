---
id: ADR-008
titre: Versionning de l'API SIGE par URL path (/api/sige/v1) avec OpenAPI 3.0 figée
date: 2026-05-17
statut: Accepted
décideurs: [CdP, Lead Dev, Sponsor]
consultés: [DPS, DISI]
informés: [Équipe, Sponsor MENET]
---

# ADR-008 — Versionning API SIGE

## Contexte

L'API SIGE (US-SIGE-02) est un contrat technique entre Donisô et les systèmes ministériels (DPS, DECO, DREN). Caractéristiques :
- Consommée par des systèmes externes opérés par des tiers (équipes IT MENET, intégrateurs).
- Évolutivité nécessaire (champs ajoutés, schéma DPS modifié).
- Stabilité contractuelle exigée (les consommateurs ne suivent pas notre cycle de release).
- Multiple consommateurs avec rythmes d'upgrade différents.

Cinq stratégies de versionning ont été étudiées.

## Options envisagées

### Option 1 : Versionning par URL path (`/api/sige/v1/...`, `/api/sige/v2/...`)
- ✅ Lisible immédiatement (URL = version visible).
- ✅ Simple côté consommateur (pas de header à configurer).
- ✅ Routage backend trivial (router NestJS par version).
- ✅ Standard de fait pour API publiques (Stripe, Twilio).
- ❌ Coût de maintenance plusieurs versions en parallèle.

### Option 2 : Versionning par header `Api-Version: v1`
- ✅ URL stable (pas de duplication ressources).
- ✅ Flexibilité côté serveur.
- ❌ Moins découvrable (cache/proxy peut masquer).
- ❌ Plus complexe à débugger côté consommateur.

### Option 3 : Versionning par content negotiation (`Accept: application/vnd.doniso.sige.v1+json`)
- ✅ Très RESTful.
- ❌ Complexité côté consommateurs ministériels (souvent peu familiers).
- ❌ Outillage Swagger/clients génériques moins propre.

### Option 4 : Versionning par query param (`?api-version=1`)
- ✅ Simple.
- ❌ Pollue les URL (mauvaises pratiques REST).
- ❌ Peu adopté par les écosystèmes professionnels.

### Option 5 : Pas de versionning explicite (rolling)
- ✅ Simplicité initiale.
- ❌ ⚠️ Casse les intégrations consommateurs à chaque évolution incompatible.
- ❌ Aucun engagement contractuel possible.
- ❌ Rejeté par MENET DPS (besoin de contrat stable).

## Décision

> **Option 1 retenue** : **Versionning par URL path** : `/api/sige/v1/...`. Le schéma OpenAPI 3.0 est figé par version. Les breaking changes imposent une nouvelle version majeure.

## Justification

- Le **partenaire DPS** demande un contrat lisible et stable — l'URL versionnée est la pratique la plus universellement comprise.
- L'écosystème **Stripe, Twilio, GitHub** etc. utilise cette approche → familiarité des intégrateurs.
- NestJS supporte nativement le `URI versioning` (`@Controller({ path: 'eleves', version: '1' })`).
- OpenAPI 3.0 généré par version → documentation claire et stable pour chaque version.

## Conséquences

### Positives
- Contrat clair et stable pour les consommateurs.
- Possibilité de breaking changes sans casser les intégrations existantes.
- Adoption rapide par tiers (standard).
- Documentation OpenAPI versionnée propre.

### Négatives / Trade-offs acceptés
- Coût de maintenance de plusieurs versions parallèles.
- Code dupliqué partiellement entre versions (acceptable, on encapsule la logique métier).

## Politique d'évolution

### Breaking changes → nouvelle version majeure
- Suppression d'un champ
- Changement de type d'un champ
- Changement de sémantique d'un endpoint
- Suppression d'un endpoint

### Non-breaking → même version (additive only)
- Ajout d'un nouveau champ optionnel (consumer ignore par défaut)
- Ajout d'un nouvel endpoint
- Ajout d'une nouvelle valeur d'enum (avec garantie de tolérance côté consommateur — règle "be liberal in what you accept")

### Cycle de vie d'une version
1. **Active** : version recommandée, mises à jour additives.
2. **Maintenance** : pas de nouvelles features, security patches uniquement, support 12 mois min.
3. **Deprecated** : annonce 12 mois avant retrait, header `Deprecation` + `Sunset`.
4. **Retired** : 12 mois après deprecation → 410 Gone.

### Communication
- Toute évolution majeure annoncée 12 mois à l'avance.
- Changelog public.
- Notifications email aux clés API enregistrées.
- Réunion annuelle utilisateurs API SIGE.

## Plan d'implémentation

- Préfixe URL : `/api/sige/v1/`
- NestJS : `app.enableVersioning({ type: VersioningType.URI })`
- Module dédié `SigeModule` (séparé du module school-tenant).
- OpenAPI : `swagger.json` par version, hébergé `app.doniso.ci/api/sige/v1/docs`.
- Authentification machine : JWT machine séparé (clés API par client).
- Rate limiting : par clé API (cf. EF-SIGE-03, US-SIGE-02).
- Audit log : trace de chaque consommateur (clé, endpoint, timestamp).

## Métriques de succès

- 0 régression contractuelle (breaking change non versionné).
- 100% endpoints SIGE documentés OpenAPI 3.0.
- Délai notification deprecation respecté (≥ 12 mois).
- Adoption v1 stable pendant ≥ 24 mois avant v2.
- 0 incident "schema mismatch" côté DPS.

## Évolution prévisible

- **v1** : R1.5 — pilote API SIGE (export effectifs, présences agrégées).
- **v1.x** : ajouts additifs en continu.
- **v2** : ~2028 — refonte si évolution majeure spec DPS.

## Liens

- [ADR-002 — NestJS](ADR-002-nestjs-angular-stack.md)
- [US-SIGE-01 — Export normalisé](../../04-backlog/user-stories/US-SIGE-01-export-normalise.md)
- [US-SIGE-02 — API SIGE](../../04-backlog/user-stories/US-SIGE-02-api-sige.md)
- [EPIC-SIGE](../../04-backlog/epics/EPIC-SIGE-interoperabilite.md)
- [EXIGENCES_FONCTIONNELLES §EF-SIGE](../../02-expression-besoin/EXIGENCES_FONCTIONNELLES.md)
- [DECO_MENA](../../10-conformite/DECO_MENA.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-17 | Création + Accepted | CdP + Lead Dev + Sponsor |
