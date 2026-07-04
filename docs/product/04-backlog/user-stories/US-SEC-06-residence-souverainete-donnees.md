---
id: US-SEC-06
titre: Tableau de bord résidence & souveraineté des données
epic: EPIC-SEC
priorité: Haute
points: 5
statut: En recette
sprint: Sx
persona: PERSONA-08
created: 2026-06-25
updated: 2026-06-25
---

# [US-SEC-06] Tableau de bord résidence & souveraineté des données

## 📝 Story

**En tant que** DISI / DPO (PERSONA-08, PERSONA-07)
**Je veux** un tableau de bord prouvant la localisation des données (hébergement souverain CEDEAO, zéro transfert hors-zone)
**Afin de** démontrer à l'ARTCI et au MENA la conformité à l'exigence de souveraineté des données d'enfants.

## 🎯 Contexte & valeur

> La souveraineté des données est l'axe politique central de l'ARTCI et du réseau RAPDP. Doniso a déjà fait le **choix d'un hébergement souverain CEDEAO sans transfert hors-zone** (cf. `docs/artci/`), mais cette propriété n'est **ni visible ni prouvable** dans le produit. Cette US matérialise la preuve : inventaire des lieux d'hébergement, des sous-traitants ultérieurs et de leur localisation, et détection de toute exfiltration hors-zone. Argument de réassurance immédiat en RDV institutionnel.

## ✅ Critères d'acceptation

### Scénario 1 : Cartographie de résidence des données
```gherkin
Given l'inventaire des composants stockant des données personnelles
When le DISI ouvre le tableau de bord souveraineté
Then la localisation (pays/zone) de chaque stockage et sous-traitant ultérieur est affichée
And tout composant hors zone CEDEAO est signalé en non-conformité
```

### Scénario 2 : Attestation exportable
```gherkin
Given une demande de l'ARTCI ou du MENA
When le DPO génère l'attestation de résidence
Then un document daté listant hébergeurs, zones et sous-traitants est exporté (PDF)
```

## 🔗 Dépendances

- [ ] US-SEC-03 (chiffrement) — cohérence du socle sécurité.
- [ ] Dossier `docs/artci/03-note-migration-hebergement-souverain.md`.
- [ ] Inventaire à jour des sous-traitants ultérieurs.

## 🛠️ Notes techniques

- Backend : registre `DataResidency` (composant, hébergeur, zone, sous-traitant, date revue) ; endpoint `GET /api/data-residency`.
- Frontend : vue tableau + génération d'attestation PDF (réutiliser la mécanique d'export print existante).
- Source de vérité : configuration d'infrastructure (à tenir à jour à chaque évolution d'hébergement).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Conformité | Hébergement CEDEAO, zéro transfert hors-zone tracé |
| Sécurité | Lecture réservée DISI/DPO |
| Accessibilité | WCAG 2.2 AA |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : détection d'un composant hors-zone → non-conformité.
- [ ] Intégration : génération de l'attestation.
- [ ] UAT : validation DPO/DISI.

## 📌 Notes

À présenter conjointement avec US-SEC-04 et US-SEC-05 comme triptyque de conformité ARTCI.

### Implémentation (2026-06-25)
- Backend `backend/src/data-residency/` : inventaire **déclaratif** des composants (stockages + sous-traitants) avec zone (CI/CEDEAO/HORS_ZONE), règle de conformité, synthèse + **attestation datée**. Endpoints `GET /api/v{1,2}/data-residency` et `…/attestation` (DISI/DPO/MENA). Module câblé dans `app.module`.
- Tests : `data-residency.service.spec.ts` (5 cas — règle CEDEAO, 100 % conforme en prod, **détection d'une non-conformité hypothétique**, attestation cohérente).
- Frontend `frontend/src/app/features/data-residency/` : tableau de bord (bandeau conforme/non-conforme, table des composants, zones colorées), bouton attestation imprimable, route `/residence-donnees`, entrée nav « 🌍 Résidence données ».
- Vérifs : `tsc` propre, `ng build` OK, tests verts.
### Renforcement (2026-07-03) — inventaire dérivé de la configuration réelle
- L'inventaire n'est plus codé en dur : `DataResidencyService` lit les **endpoints réels** depuis la config (`MONGO_URI`, `MINIO_ENDPOINT`, `REDIS_URL`, `SMS_ENABLED`/`SMS_PROVIDER_HOST`) et la **zone déclarée par l'exploitant** via `RESIDENCY_ZONE_*`.
- Honnêteté de conformité : une appli ne peut pas *prouver* la localisation physique d'un hébergeur ; on distingue donc **endpoint détecté** vs **zone déclarée**. Toute zone non renseignée = `INCONNU` → **non conforme** (fin du « 100 % conforme » par défaut ; compteur `nbNonDeclares`).
- Helpers purs `estConforme` / `parseZone` / `extraireHote` ; 7 tests. Frontend : colonnes « Endpoint détecté » + « Zone déclarée » (⚠ si non déclarée). Variables ajoutées à `.env.example`.
- **Reste avant « Fait »** : renseigner effectivement les `RESIDENCY_ZONE_*` en prod ; co-signature DPO de l'attestation ; export PDF dédié si requis (aujourd'hui via impression navigateur).
