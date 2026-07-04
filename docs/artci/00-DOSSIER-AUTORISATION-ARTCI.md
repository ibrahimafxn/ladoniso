---
id: ARTCI-AUTORISATION-001
titre: Dossier de demande d'autorisation ARTCI — pré-rempli
version: 0.1 (DRAFT à valider RT + DPO + conseil juridique)
date: 2026-06-25
référence: loi n°2013-450 du 19 juin 2013 — régime d'AUTORISATION PRÉALABLE
régime: Autorisation préalable (données sensibles : santé, mineurs, n° identification national, géolocalisation)
scénario: Pilote MENA — Responsable de traitement = MENA ; Sous-traitant = ADAMA SYSTEMS
hébergement: Souverain CI / zone CEDEAO → Transfert hors CEDEAO = NON
---

# Dossier d'autorisation ARTCI — Doniso (pré-rempli)

> Ce document mappe chaque section du formulaire ARTCI (`DEMANDE-DAUTORISATION-PREALABLE-1307201.pdf`)
> aux réponses Doniso. Les champs `<< … >>` restent à compléter/valider par le Responsable de traitement,
> le DPO et le conseil juridique avant signature et dépôt.
> En scénario pilote, **la section 1 est portée par le MENA (RT)** ; ADAMA SYSTEMS renseigne la **section 2**
> (sous-traitant) et la **section 9** (mesures techniques).

---

## Section 1 — Déclarant (Responsable de traitement)

**Scénario pilote MENA → le RT est le Ministère.**

- Personne morale : ☑
- Raison sociale : Ministère de l'Éducation Nationale et de l'Alphabétisation (MENA) — `<< intitulé exact >>`
- N° CC : `<< à fournir par le MENA >>`
- Domaine d'activité : Éducation / Administration publique
- Coordonnées GPS, adresse, BP, tel, email, pays (Côte d'Ivoire), ville (Abidjan) : `<< MENA >>`
- Personne à contacter au sein de l'organisme déclarant : point focal protection des données du MENA — `<< nom / email >>`
- Destinataire de l'autorisation : ☑ Déclarant (MENA), avec ☑ « Prestataire/sous-traitant » renseigné en section 2.

> Pour un futur SaaS écoles privées : remplacer par **ADAMA SYSTEMS** (raison sociale, N° CC, coordonnées GPS du siège).

---

## Section 2 — Service(s) chargé(s) de la mise en œuvre (Sous-traitant)

- Personne morale : ☑
- Raison sociale : **ADAMA SYSTEMS**
- N° CC : `<< N° CC ADAMA SYSTEMS >>`
- Domaine d'activité : Édition de logiciel / EdTech (solution Doniso)
- Coordonnées GPS / adresse / BP / tel / email / pays (Côte d'Ivoire) / ville : `<< siège ADAMA SYSTEMS >>`
- Lien contractuel : **contrat de sous-traitance** (cf. `docs/artci/02-contrat-sous-traitance-MENA.md`) imposant sécurité, confidentialité, réversibilité.

---

## Section 3 — Finalité du traitement

**3.1 Finalité / objectif**
Mise en œuvre d'un espace numérique de travail scolaire (Doniso) pour : (a) la gestion administrative et pédagogique des établissements ; (b) la communication école-famille ; (c) la production de données fiables de pilotage local, territorial et national, en complément du SIGE/STATMEN. Aucune finalité commerciale ou publicitaire sur les données d'élèves.

**3.2 Fondement juridique**
- Mission de service public d'éducation (Code de l'éducation, convention de pilote MENA).
- Consentement du responsable légal pour les traitements spécifiques (image, données de santé/PAI).
- Obligation légale d'enregistrement scolaire.

**3.3 Personnes concernées** : ☑ Étudiants/élèves ☑ Usagers (parents/responsables légaux) ☑ Salariés (personnels : enseignants, direction, ATSEM) — Autres : inspecteurs DRENA/IEPP.

**3.4 Consentement** : ☑ Oui — recueilli via ☑ Formulaire de recueil du consentement, ☑ Conditions générales d'utilisation (CGU), et pour les mineurs **consentement du responsable légal**. (cf. module Consentements S2-04, `CGU.md`, `CHARTE_DONNEES.md`).

**3.5 Technologies particulières** : ☑ Oui → ☑ **Géolocalisation** (coordonnées GPS des **établissements**, pas des personnes). Pas de RFID/NFC, pas de vidéosurveillance, pas de biométrie, pas de nanotechnologie.

---

## Section 4 — Transferts de données hors CEDEAO

> ℹ️ **Architecture de production finale = souveraine en Côte d'Ivoire (réponse « NON »).**
> Séparation assumée des environnements :
> - **Dev / préprod** (actuel) : backend sur Render.com, base MongoDB Atlas, frontend sur Vercel, auth `.ml`. Hébergé hors CEDEAO **mais contenant uniquement des données fictives / anonymisées (jeux de seed)** — cf. section 9, Q11 (environnements distincts) et Q14 (dev/test sur données fictives).
> - **Production finale** : stack Docker auto-hébergé (`docker-compose.prod.yml` : MongoDB `mongo:7.0`, MinIO, Vault) déployé sur un **datacenter / hébergeur ivoirien**. Aucune donnée réelle d'élève traitée avant cette bascule.
>
> **Condition de validité de la réponse « NON »** : à la mise en production des données réelles, l'intégralité du traitement (backend, base, stockage, auth, sauvegardes) doit être en Côte d'Ivoire, ET aucune DCP réelle ne doit jamais résider dans l'environnement de dev hors CEDEAO. Voir bloquant n°0.

- Le transfert concerne-t-il tout ou partie des données ? **☑ NON** (production finale souveraine ; dev = données fictives uniquement).
- Hébergement **souverain en Côte d'Ivoire** : l'ensemble de la solution (base de données MongoDB, stockage objet, secrets, supervision) est **auto-hébergé** sur une infrastructure située en Côte d'Ivoire. **Aucun service cloud managé hors CEDEAO** (ni MongoDB Atlas, ni stockage tiers hors CI).
- Sauvegardes localisées en Côte d'Ivoire. Aucun transfert hors CEDEAO.
- **Condition à confirmer** : datacenter / hébergeur physique en Côte d'Ivoire `<< nom de l'hébergeur ivoirien à renseigner >>`.
- (Si un service tiers hors CEDEAO devait être introduit ultérieurement → annexe transfert + garanties à fournir.)

---

## Section 5 — Données traitées (catégorie / détail / origine / durée / destinataires)

| Catégorie | Détail | Origine | Durée de conservation | Destinataires |
|---|---|---|---|---|
| État-civil / Identité | Nom, prénom, date & lieu de naissance, photo | Directement (établissement/famille) | Durée de scolarité + 10 ans (archivage) | Établissement, MENA (agrégé), DRENA/IEPP |
| Vie personnelle | Situation familiale (responsable légal) | Directement | Durée de scolarité | Établissement |
| Vie professionnelle | Scolarité, formation (personnels) | Directement | Durée du contrat | Établissement, MENA |
| Données de connexion | Identifiants terminaux, logs, horodatage | Collecte automatique (sécurité) | 12 mois | Admin technique (ADAMA), audit |
| Données de localisation | Coordonnées GPS **établissement** (pas personnes) | Directement | Durée du pilote / vie de l'école | MENA, DRENA, cartographie scolaire |

---

## Section 6 — Données sensibles

| Catégorie | Détail | Origine | Durée | Destinataires |
|---|---|---|---|---|
| N° d'identification national | Matricule national élève, n° de téléphone | Directement / SIGE | Durée de scolarité + 10 ans | Établissement, MENA |
| Données de santé | PAI : allergies, pathologies, traitements, conduites à tenir | Directement, **consentement exprès** du responsable légal | Durée de scolarité + 5 ans | Médecin scolaire, direction, ATSEM habilité (accès strict) |

> Pas de données biométriques, génétiques (ADN), d'infractions/condamnations, ni de données « origines raciales/opinions/vie sexuelle ». Si un module futur en introduit → mise à jour de l'autorisation.

---

## Section 7 — Interconnexions

- Interconnexions de fichiers à finalités différentes ? **☑ Oui (à cadrer)** : exports structurés / agrégats vers **SIGE / STATMEN** (remontée administrative).
- Finalité : alimentation du pilotage national à partir de données établissement fiabilisées.
- Prévue par un texte / convention : ☑ convention de pilote MENA. (cf. `ministere/interop-sige-statmen.md`)

---

## Section 8 — Droit d'accès des personnes concernées

- Information des personnes par : ☑ Mentions légales sur formulaire, ☑ Mentions sur site internet, ☑ Affichage (établissement). (cf. `MENTIONS_LEGALES.md`)
- Service chargé des demandes de droit d'accès : ☑ assuré par un service dédié → **DPO Doniso** + point focal établissement. Endpoints techniques RGPD (accès/rectification/opposition/effacement) déjà en production (module RGPD S4-03).

---

## Section 9 — Mesures de sécurité technique et d'organisation (41 questions)

### I. Architecture informatique
1. OS / versions : conteneurs Docker — images officielles (`mongo:7.0`, `nginx:1.25-alpine`, `minio`, `hashicorp/vault:1.15`, `prom/prometheus`, `grafana`) sur hôte `<< OS serveur + version >>`.
2. Logiciels : NestJS (backend TypeScript), Angular (frontend), **MongoDB 7.0**, Redis, Nginx ; stockage objet **MinIO** (photos/journal de vie), gestion des secrets **HashiCorp Vault**, supervision Prometheus/Grafana.
3. Serveurs : ☑ **externalisés — localisation Côte d'Ivoire (auto-hébergé, datacenter ivoirien)** `<< hébergeur >>`.
4. Base de données : ☑ **MongoDB 7.0 auto-hébergé** (conteneur `ent-mongodb`, volume local persistant, **authentification obligatoire** — root user/password), non managé par un tiers hors CEDEAO.
5. Réseaux : ☑ réseaux distants → interconnexion par **TLS / VPN** `<< préciser >>`.
6. Compartimentation réseau (DMZ/VLAN/firewall) : ☑ Oui — Nginx reverse-proxy, CORS strict, isolation services.
7. IDS/IPS : `<< Oui (préciser) / Non + justification >>`.

### II. Confidentialité des DCP
8. Accès physique aux locaux protégé : ☑ Oui (datacenter hébergeur souverain — badge/gardiennage) `<< confirmer hébergeur >>`.
9. Cloisonnement des données par processus métier : ☑ Oui — **TenantGuard** (isolation multi-tenant stricte par école), matrice E2E cross-tenant.
10. Antivirus sur postes : ☑ Oui `<< politique poste de travail >>`.
11. Environnements dev / prod distincts : ☑ Oui.
12. Personnels dev / exploitation distincts : `<< Oui/Non + justification selon organisation ADAMA >>`.
13. Anonymisation irréversible quand possible : ☑ Oui — purge/anonymisation comptes inactifs > 24 mois.
14. Dev/test sur données anonymisées ou fictives : ☑ Oui — jeux de seed fictifs (MENA-CI démo).
15. Chiffrement au niveau OS (partition/conteneur) : `<< Oui (préciser) — chiffrement volume hébergeur >>`.
16. Fichiers/pièces jointes chiffrés : ☑ Oui — **AES-256-GCM** (données sensibles au repos).
17. Canal serveur↔client distant chiffré : ☑ Oui — **TLS 1.2/1.3**.
18. Journalisation des accès aux DCP : ☑ Oui — actions journalisées : ☑ Consultation ☑ Création ☑ Mise à jour ☑ Suppression (audit logs immuables).
19. DCP sur postes nomades / supports amovibles chiffrées : `<< politique — préciser ou interdiction >>`.
20. Échanges internet : ☑ sécurisation canal (TLS) ; ☑ authentification serveur (certificats). Helmet, CSP, HSTS actifs.
21. Équipements en maintenance — procédure de protection DCP : `<< procédure à formaliser >>`.

### (suite) Maintenance & habilitations
22. Télémaintenance sur canal sécurisé : ☑ Oui `<< protocole >>`.
23. Maintenance sous-traitant en présence d'un informaticien : `<< Oui/Non >>`.
24. Tiers externes soumis à clauses de confidentialité : ☑ Oui (contrat de sous-traitance).
25. Profils d'habilitation : ☑ Oui — **RBAC 11 rôles**.
26. Contrôle d'accès logique : ☑ Mot de passe (`<< structure, longueur min, validité — cf. politique >>`) + ☑ **MFA** pour rôles privilégiés ; refresh token rotation + blocklist Redis ; bcrypt (jamais en clair).

### IV. Conservation et suppression
27. Envoi de fichiers DCP limité au besoin d'en disposer : ☑ Oui.
28. Suppression des DCP (système + sauvegardes) quand inutiles / sur demande : ☑ Oui — module purge + endpoints effacement.
29. Détection de fin de durée de conservation : ☑ Oui — TTL / purge automatique.
30. Suppression en fin de conservation avec moyens appropriés : ☑ Oui.
31. Supports en réparation/destruction — procédure de protection : `<< procédure à formaliser >>`.

### V. Disponibilité et intégrité
32. Sauvegardes régulières : ☑ Oui — fréquence `<< ex. quotidienne >>`, support `<< >>`, hébergeur sauvegarde `<< souverain CEDEAO >>`. **Test de restauration à exécuter et tracer.**
33. Sauvegardes protégées au même niveau qu'en exploitation : ☑ Oui.
34. Chiffrement du canal de sauvegarde automatisée : ☑ Oui `<< méthode >>`.
35. Contrôle d'intégrité : `<< Oui (ex. HMAC) + longueur clé / Non >>`.

### VI. Violations sur les DCP
36. Procédure de réaction / remontée en cas de violation : ☑ Oui → cf. `docs/product/10-conformite/PROCEDURE_VIOLATIONS_72H.md`.
37. Inventaire des violations tenu : ☑ Oui — registre des violations (cf. même procédure).

### VII. Sources de risques
38. Mention visible sur documents/courriels/applications contenant des DCP sensibles : ☑ (applications métier) `<< à généraliser docs >>`.
39. Conditions de restitution/destruction par les prestataires formalisées : ☑ Oui (contrat de sous-traitance, clause réversibilité).
40. DCP chiffrées/effacées avant maintenance externe : ☑ Oui.
41. Engagement de confidentialité fournisseur maintenance si DCP non effaçables : ☑ Oui.

---

## Section 10 — Site internet

- Site internet professionnel : ☑ Oui — types de données collectées : `<< email, téléphone, formulaire de contact >>`.
- Cookies : `<< Oui/Non >>` ; si oui, types : ☑ mesure d'audience uniquement (pas de publicité ciblée). Joindre la liste des fonctionnalités de la plateforme.

---

## Section 11 — Personne à contacter & Signature

- Personne ayant renseigné le questionnaire : **DPO Doniso** (cf. `docs/product/10-conformite/DESIGNATION_DPO.md`) — nom, direction/service, adresse, email, mobile : `<< à renseigner >>`.
- Signature du responsable : engagement de respect de la loi n°2013-450 — signé par le **représentant du RT** (MENA en pilote ; gérant ADAMA SYSTEMS en SaaS privé).

---

## Pièces à joindre au dépôt

1. Registre des traitements (source : `dossier-conformite-artci.md` §4 + `ARTCI.md`).
2. Politique de confidentialité publiée (`CHARTE_DONNEES.md`).
3. CGU (`CGU.md`) et mentions légales (`MENTIONS_LEGALES.md`).
4. AIPD : scolarité (AIPD-001), images (AIPD-004), santé (AIPD-008) — `PIA_AIPD.md`.
5. Note d'hébergement souverain + plan de reprise.
6. Procédure de violations 72h.
7. Contrat de sous-traitance MENA/ADAMA.
8. Note de désignation du DPO.

## Reste-à-faire avant dépôt (bloquants)

- [ ] **BLOQUANT N°0 — Bascule production souveraine CI avant toute donnée réelle.** Le dev hors CEDEAO (Render / Atlas / Vercel) est admis tant qu'il ne contient **que des données fictives**. Avant de traiter la première DCP réelle d'un élève : déployer le stack Docker (`docker-compose.prod.yml`) sur un datacenter/hébergeur ivoirien, y migrer base + stockage + auth + sauvegardes, et **garantir qu'aucune DCP réelle ne réside dans l'environnement de dev**.
- [ ] Vérifier/attester que l'environnement de dev (Render/Atlas) ne contient aucune donnée personnelle réelle (uniquement seeds fictifs).
- [ ] Roter les secrets exposés (identifiants MongoDB Atlas présents dans `.env`) avant la mise en production.
- [ ] Désigner formellement le DPO (note signée).
- [ ] Contractualiser l'hébergeur souverain CI/CEDEAO + confirmer localisation sauvegardes.
- [ ] Formaliser la procédure de violations 72h + registre.
- [ ] Exécuter et tracer un test de restauration de sauvegarde.
- [ ] Finaliser politique de mot de passe (Q26).
- [ ] Faire valider le scénario RT/ST par le MENA (convention de pilote) et le conseil juridique.
