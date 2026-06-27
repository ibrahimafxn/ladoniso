---
id: US-SEC-04
titre: Portail des droits des personnes (DSAR — loi n°2013-450)
epic: EPIC-SEC
priorité: Critique
points: 8
statut: En recette
sprint: Sx
persona: PERSONA-01
created: 2026-06-25
updated: 2026-06-25
---

# [US-SEC-04] Portail des droits des personnes (DSAR — loi n°2013-450)

## 📝 Story

**En tant que** parent / représentant légal (PERSONA-01)
**Je veux** exercer mes droits sur mes données et celles de mon enfant (accès, rectification, portabilité, effacement, opposition) depuis l'application
**Afin de** maîtriser nos données personnelles, conformément à la loi n°2013-450.

## 🎯 Contexte & valeur

> Pièce maîtresse du « oui » ARTCI : un **artefact de conformité visible dans le produit** sur des données de **mineurs**, aligné sur la feuille de route RAPDP 2026-2030 (données des enfants, souveraineté). Doniso a déjà le socle (`consentements`, `politique-confidentialite`) mais **pas** de portail self-service d'exercice des droits (DSAR — Data Subject Access Request). Cette US le crée et fournit au DPO le tableau de traitement des demandes avec respect du délai légal (< 30 j, KPI EPIC-SEC).

## ✅ Critères d'acceptation

### Scénario 1 : Demande d'accès / portabilité
```gherkin
Given un parent authentifié
When il demande l'export de ses données et de celles de son enfant
Then un export structuré et lisible (JSON + PDF) est généré
And la demande est journalisée (horodatage, demandeur, périmètre)
```

### Scénario 2 : Demande de rectification ou d'effacement
```gherkin
Given un parent constatant une donnée erronée
When il soumet une demande de rectification/effacement avec motif
Then la demande entre dans la file de traitement DPO avec échéance légale (< 30 j)
And l'effacement respecte les obligations de conservation (données scolaires légales non effaçables sont signalées avec base légale)
```

### Scénario 3 : Suivi du délai légal côté DPO
```gherkin
Given des demandes en cours
When le DPO ouvre sa file de traitement
Then chaque demande affiche son délai restant, son statut et un compteur d'alerte si l'échéance approche
```

## 🔗 Dépendances

- [ ] US-SEC-01 (consentement) et US-SEC-02 (rôles) — base d'identité et de consentement.
- [ ] Validation DPO du périmètre exportable et des données à conservation obligatoire.
- [ ] Cohérence avec la politique de confidentialité (`politique-confidentialite`).

## 🛠️ Notes techniques

- Backend : `dsar.service.ts` — orchestration des demandes, génération d'export, journal d'audit immuable.
- Endpoints : `POST /api/dsar` (créer), `GET /api/dsar/:id`, `GET /api/dsar/export/:id`, `GET /api/dsar/file` (DPO).
- Frontend : espace "Mes données et mes droits" (parent) + file de traitement DPO.
- Distinguer données effaçables vs à conservation légale (afficher la base légale).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Conformité | Loi n°2013-450 — délai de réponse < 30 j tracé |
| Sécurité | Authentification forte avant export ; cloisonnement tenant ; journal d'audit immuable |
| Accessibilité | WCAG 2.2 AA ; langage clair (public non juriste) |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : génération d'export, calcul d'échéance, distinction effaçable/conservation légale.
- [ ] Intégration : journal d'audit non modifiable ; cloisonnement cross-tenant.
- [ ] E2E : parcours parent (accès → export) et DPO (traitement → clôture).
- [ ] UAT : validation DPO.

## 📌 Notes

Démontrable en RDV ARTCI comme preuve concrète de « privacy by design ». Lien fort avec [NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI](../../01-vision-strategie/NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI.md).

### Implémentation (2026-06-25)
Le backbone préexistait dans le module `rgpd` (export portabilité JSON+PDF, effacement, opposition, registre). Cette US a complété :
- Backend : **droit de rectification (Art.16)** — `dto/rectification.dto.ts`, `RgpdService.rectification()` (journalisation + **échéance légale < 30 j**), endpoint `POST /api/v{1,2}/rgpd/rectification` (PARENT). 2 tests ajoutés (13 verts au total sur le module).
- Frontend : **portail self-service parent** `frontend/src/app/features/mes-droits/` — sélection de l'enfant, accès/portabilité (JSON+PDF), rectification (avec échéance affichée), opposition par module ; service `rgpd-api` étendu, route `/mes-droits`, entrée nav parent « 🛡️ Mes droits ».
- Vérifs : `tsc` propre, `ng build` OK, tests verts.

### Complément (2026-06-27) — file de traitement DPO + DPO désigné
- Backend : nouveau module `backend/src/dsar/` — schéma `DemandeDsar` persistant (type, statut, **échéance légale +30 j**), `DsarService` (création, file avec **jours restants / retard / urgence**, traitement cloisonné), contrôleur `GET /api/v{1,2}/dsar` + `PATCH /:id` (DIRECTEUR/ADMIN, TenantGuard). Le contrôleur RGPD enregistre désormais chaque **rectification** et **opposition** dans la file. 5 tests `dsar.service.spec.ts`.
- **DPO désigné** : `getRegistre()` lit `DPO_NOM`/`DPO_EMAIL`/`DPO_RESPONSABLE` (champ `dpoDesigne`), fin du « À désigner » codé en dur. Variables ajoutées à `.env.example`.
- Frontend : page direction `/file-dsar` (« Demandes RGPD ») — synthèse (total/attente/urgents/retard), instruction (clôturer/refuser avec réponse), badges d'échéance. Service `dsar-api`, route, nav.
- AIPD du profilage décrochage créée : [AIPD-011](../../10-conformite/aipd/AIPD-011-alerte-precoce-decrochage.md).
- **Reste avant « Fait »** : désignation réelle du DPO (valeur des variables) ; distinction fine données effaçables vs à conservation légale dans l'UI ; relances automatiques d'échéance.
