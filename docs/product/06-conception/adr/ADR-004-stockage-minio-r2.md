---
id: ADR-004
titre: Stockage objet via MinIO (souverain CI) plutôt que Cloudflare R2 / AWS S3
date: 2026-04-19
statut: Accepted
décideurs: [CdP, OPS Lead, RSSI]
consultés: [DPO]
informés: [Équipe]
---

# ADR-004 — Stockage objet : MinIO souverain

## Contexte

Donisô stocke des objets binaires :
- Photos du journal de vie (mineurs — donnée à risque)
- Bulletins PDF générés
- Documents pédagogiques
- Backups MongoDB
- Pièces jointes messagerie
- Profile pictures

Volume cible R3.0 : plusieurs To, croissance ~30% / an.

Contraintes :
- **Souveraineté CI** (RGPD/Loi 2013-450 — photos mineurs)
- Compatibilité API S3 (écosystème Node/Angular mature)
- Coût maîtrisé
- Chiffrement au repos
- Backup possible

## Options envisagées

### Option 1 : MinIO self-hosted en CI
- ✅ API S3 standard.
- ✅ Hébergement souverain (sur infra CI choisie).
- ✅ Open-source, AGPL ou licence commerciale.
- ✅ Chiffrement SSE-S3 / KMS supporté.
- ✅ Coût matériel maîtrisé.
- ❌ Opération à notre charge (HA, backups, monitoring).
- ❌ Bande passante locale à dimensionner.

### Option 2 : Cloudflare R2
- ✅ Compatible S3.
- ✅ Pas d'egress fee.
- ✅ Global edge.
- ❌ ⚠️ Données hébergées hors CI (incompatible souveraineté pour les photos mineurs).
- ❌ Lock-in fournisseur partiel.

### Option 3 : AWS S3
- ✅ Standard de fait.
- ✅ Mature, riche fonctionnellement.
- ❌ ⚠️ Pas de région CI — données hors CI.
- ❌ Coûts egress significatifs.
- ❌ Souveraineté incompatible.

### Option 4 : Solution hybride (MinIO + miroir R2 pour distribution)
- ✅ Performance globale + souveraineté maintenue.
- ❌ Complexité opérationnelle élevée.
- ❌ Risque de divergence et de fuite si mauvaise gestion.

## Décision

> **Option 1 retenue** : **MinIO self-hosted en Côte d'Ivoire**, cluster 3 nœuds minimum, chiffrement SSE-S3, sauvegardes vers site DR.

## Justification

- Les **photos d'enfants mineurs** sont une donnée à risque (cf. AIPD-004) — hébergement obligatoirement souverain.
- L'API S3 de MinIO permet de réutiliser tout l'écosystème (SDK officiel, outils admin `mc`, intégration NestJS via `@aws-sdk/client-s3`).
- Coût maîtrisé à l'échelle nationale (vs facturation par MAU/Go d'un SaaS étranger).
- En cas de besoin futur de CDN sur des contenus **publics non nominatifs** (vidéos onboarding, illustrations), Cloudflare R2 pourra être ajouté en parallèle sans déplacer les données privées.

## Conséquences

### Positives
- Conformité ARTCI / RGPD garantie sur les contenus nominatifs.
- Coût stockage prévisible.
- Possibilité de migration future vers tout S3-compatible.

### Négatives / Trade-offs acceptés
- Opération à notre charge (cluster, monitoring, backups).
- Pas de CDN global → latence pour contenus lourds (acceptable pour usage scolaire local).
- Compétence MinIO à monter dans l'équipe OPS.

## Plan de mitigation

- **Cluster HA 3 nœuds** dès R1.0 (tolérance 1 nœud down).
- **Backup objets** vers site DR distinct (cf. [PRA_PCA](../../11-deploiement-exploitation/PRA_PCA.md)).
- **Chiffrement SSE-S3** au repos + TLS 1.3 en transit.
- **Lifecycle policies** : archivage froid 5 ans puis suppression (RGPD).
- **Monitoring** Prometheus dédié (Grafana dashboard MinIO).
- **Documentation runbook** : opérations courantes (cf. [RUNBOOK §3.6](../../11-deploiement-exploitation/RUNBOOK.md)).

## Métriques de succès

- Disponibilité MinIO ≥ 99,5%
- Latence upload p95 < 1s (fichier 2MB)
- 0 perte de donnée objet
- 0 incident souveraineté
- Croissance disque prévisible (alertes capacité)

## Évolution prévisible

- R1.5 : ajout d'un CDN local CI (si fournisseur disponible) pour contenus publics.
- R2.0 : sharding par école si volume > 10 To.
- R3.0+ : multi-DC actif/actif si besoin national haute dispo.

## Liens

- [ADR-001 — Multi-tenant](ADR-001-mongodb-multitenant.md)
- [ARCHITECTURE](../ARCHITECTURE.md) §8.2 MinIO
- [POLITIQUE_SECURITE](../../10-conformite/POLITIQUE_SECURITE.md)
- [PRA_PCA](../../11-deploiement-exploitation/PRA_PCA.md)
- [RUNBOOK §3.6](../../11-deploiement-exploitation/RUNBOOK.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-04-19 | Création + Accepted | CdP + OPS + RSSI |
