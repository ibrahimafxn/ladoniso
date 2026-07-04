---
id: ARTCI-MIGRATION-001
titre: Note de migration vers un hébergement souverain en Côte d'Ivoire
version: 0.1 (DRAFT)
date: 2026-06-25
référence: loi n°2013-450 ; dossier ARTCI section 4 + bloquant n°0
owner: CdP / OPS / DPO
statut: À PLANIFIER (prérequis au traitement de données réelles)
---

# Note de migration — Hébergement souverain Côte d'Ivoire

> Documente le **bloquant n°0** du dossier d'autorisation ARTCI : la bascule de l'environnement de
> production hors CEDEAO (dev/préprod) vers une infrastructure **100 % en Côte d'Ivoire**, avant tout
> traitement de données réelles d'élèves. Le stack étant entièrement conteneurisé (Docker), il s'agit
> d'une **migration d'infrastructure, sans réécriture applicative**.

## 1. Objectif et règle d'or

- **Objectif** : héberger l'intégralité du traitement des données réelles (backend, base, stockage, sauvegardes, supervision) en Côte d'Ivoire → section 4 ARTCI = **NON (pas de transfert hors CEDEAO)**.
- **Règle d'or non négociable** : **aucune donnée personnelle réelle d'un élève ne doit jamais résider dans l'environnement de dev hors CEDEAO** (Render / MongoDB Atlas / Vercel). Le dev reste autorisé sur ces plateformes tant qu'il n'utilise que des **données fictives / seeds**.

## 2. État actuel vs cible

| Composant | Dev / préprod (actuel, hors CEDEAO) | Production finale (cible, CI souveraine) |
|---|---|---|
| Frontend Angular | Vercel (edge global) | Servi par Nginx du stack CI **ou** CDN local ; build statique sans DCP |
| Backend NestJS | Render.com (`ladoniso-1.onrender.com`) | Conteneur `ent-backend` (Docker) sur datacenter CI |
| Base de données | **MongoDB Atlas** (`cluster0…mongodb.net`) | Conteneur `ent-mongodb` (`mongo:7.0`, auth, volume local) en CI |
| Stockage objet (photos) | Selon config dev | Conteneur `ent-minio` (MinIO) en CI |
| Secrets | `.env` / variables Render | `ent-vault` (HashiCorp Vault, mode file) en CI |
| Authentification | Keycloak `.ml` (Bamako) — **dev uniquement** | **JWT natif NestJS** (déjà prévu en prod, pas de Keycloak) |
| Supervision | — | Prometheus + Grafana (réseau interne) en CI |
| Reverse proxy / TLS | Render / Vercel | `ent-nginx` (terminaison TLS, certs CI) |
| Sauvegardes | — | Stockées en CI (datacenter ou second site CI) |

> Le `docker-compose.prod.yml` décrit déjà précisément la cible : réseau interne fermé (`ent-internal`), seul Nginx exposé (`ent-public`), MongoDB avec authentification, Vault pour les secrets. **L'architecture cible est prête ; il manque l'infrastructure d'accueil et l'exécution de la bascule.**

## 3. Options d'hébergement souverain en Côte d'Ivoire

| Option | Profil | Pertinence Doniso |
|---|---|---|
| **ST Digital — Datacenter Tier III, VITIB Grand-Bassam** (inauguré oct. 2025, partenariat OVHcloud, parrainé par le Ministère de la Transition Numérique) | Cloud souverain privé, Tier III, opéré localement | ⭐ Fort alignement « souveraineté » + caution institutionnelle ; bon candidat principal |
| **Datacenters publics ANSUT / État** (5 sites) + datacenter national souverain en préparation | Infrastructure publique | Pertinent si pilote public MENA (co-localisation institutionnelle) |
| **Orange Côte d'Ivoire** (3 datacenters) | Opérateur télécom local | Offre cloud/colocation établie |
| **MTN Côte d'Ivoire** (4 datacenters) / **VIPNET** (2) | Opérateurs locaux | Alternatives de colocation |

Critères de sélection : certification (Tier III souhaitable), localisation des données et des sauvegardes en CI, réversibilité contractuelle, clauses de confidentialité (alignées contrat de sous-traitance), SLA, et conformité aux attentes ARTCI.

> Décision d'hébergeur : `<< à arbitrer — recommandation : consulter ST Digital + l'option ANSUT si pilote public >>`.

## 4. Plan de migration (séquence)

### Phase 0 — Préparation (avant bascule)
1. Choisir l'hébergeur CI et provisionner un serveur (VM/bare-metal) Docker dans le datacenter ivoirien.
2. Confirmer la localisation **CI** du serveur ET des sauvegardes (clause contractuelle).
3. Acquérir le nom de domaine de production + certificats TLS (`./nginx/certs/`).
4. Préparer le `.env` de production avec **des secrets neufs** (cf. §5), stockés dans Vault.

### Phase 1 — Déploiement du stack cible (à vide)
5. Déployer `docker compose -f docker-compose.prod.yml up -d` sur le serveur CI.
6. Initialiser et desceller Vault (`vault operator init` / `unseal`).
7. Créer les buckets MinIO, vérifier les healthchecks (backend, mongo, minio, vault, nginx).
8. Smoke test complet avec un **jeu de données fictif** (seed), puis purge.

### Phase 2 — Bascule (cutover)
9. **Gel** : aucune nouvelle donnée réelle tant que la bascule n'est pas validée.
10. Mise en production **directement sur l'infra CI** : la **première inscription d'un élève réel se fait en CI**, jamais sur Atlas.
11. Bascule DNS du domaine de production vers l'IP du datacenter CI.
12. Désactiver / cloisonner l'environnement Render + Atlas (dev uniquement, données fictives).

> ℹ️ Comme aucune donnée réelle n'existe encore en production, **il n'y a pas de migration de données réelles depuis Atlas** : on démarre la production directement en CI. (Si un pilote avait déjà saisi des données réelles, prévoir un `mongodump` chiffré → `mongorestore` en CI puis destruction certifiée côté Atlas.)

### Phase 3 — Vérification conformité
13. Attester qu'aucune DCP réelle ne réside hors CEDEAO.
14. Mettre à jour le dossier ARTCI section 4 = NON + section 9 (localisation serveurs).
15. Exécuter et **tracer un test de restauration** de sauvegarde (Q32 du formulaire).

## 5. Rotation des secrets (obligatoire à la bascule)

Tous les secrets ayant existé en dev doivent être **régénérés** pour la production :

- [ ] `MONGO_ROOT_USER` / `MONGO_ROOT_PASSWORD` (nouvelle base CI, pas Atlas)
- [ ] `JWT_SECRET` (neuf, fort)
- [ ] `ENCRYPTION_KEY` (clé AES-256 dédiée prod — **attention : changer cette clé rend illisibles les données chiffrées existantes ; sans données réelles préalables, c'est sans risque**)
- [ ] `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` / `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY`
- [ ] `VAULT_TOKEN` + clés de descellement Vault
- [ ] `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD`
- [ ] Révoquer/supprimer le cluster MongoDB Atlas de dev s'il a un jour contenu autre chose que des seeds
- [ ] Vérifier que `.env` est bien dans `.gitignore` et n'a jamais été commité

## 6. Plan de repli (rollback)

- Tant que la production CI n'est pas validée (Phase 2), l'environnement n'a pas de données réelles → un repli consiste à **reporter la bascule**, pas à restaurer des données.
- Conserver une image/snapshot du serveur CI avant go-live pour redéploiement rapide.

## 7. Critères de Go / No-Go (go-live données réelles)

- [ ] Serveur + sauvegardes confirmés en Côte d'Ivoire (contrat).
- [ ] Stack `docker-compose.prod.yml` opérationnel (tous healthchecks verts) en CI.
- [ ] TLS valide, réseau interne fermé (Mongo/MinIO/Vault non exposés à Internet).
- [ ] Secrets neufs en Vault, `.env` non commité.
- [ ] Test de restauration de sauvegarde réussi et tracé.
- [ ] Procédure de violations 72h active, DPO désigné.
- [ ] Attestation : zéro DCP réelle hors CEDEAO.
- [ ] Dossier ARTCI section 4 = NON, prêt au dépôt.

## 8. Impact sur le dossier ARTCI

Une fois cette migration réalisée :
- **Section 4** : transfert hors CEDEAO = **NON**.
- **Section 9-I-3/4** : serveurs et base **localisés en Côte d'Ivoire** (datacenter `<< nom >>`).
- Argument de souveraineté **réel**, opposable à l'ARTCI et au MENA.

> Liens : [00-DOSSIER-AUTORISATION-ARTCI.md](00-DOSSIER-AUTORISATION-ARTCI.md) · [02-contrat-sous-traitance-MENA.md](02-contrat-sous-traitance-MENA.md) · [POLITIQUE_SECURITE](../product/10-conformite/POLITIQUE_SECURITE.md)

## Sources (options d'hébergement)

- ST Digital — Datacenter Tier III souverain VITIB Grand-Bassam : https://techafricanews.com/2025/08/12/st-digital-to-launch-cote-divoires-first-sovereign-tier-iii-data-center/
- OVHcloud × ST Digital, cloud souverain CI : https://www.einpresswire.com/article/854305592/ovhcloud-et-st-digital-s-allient-pour-un-cloud-souverain-en-c-te-d-ivoire
- Datacenter national souverain (ANSUT/État) : https://www.aip.ci/196669/aip-la-cote-divoire-prepare-le-lancement-de-son-datacenter-national-souverain-ministre/
