# Proposition d'interopérabilité SIGE — Donisô ↔ MENET-FP / DSPS

Date de référence : 2026-05-31.
Sprint : V2-S1 (V2-S1-06).
Statut : **document de travail — à valider DISI / DPS**.
Tickets liés : V2-12 (interopérabilité SIGE), V2-33 (rapports SIGE programmés).

> ⚠️ Ce document est une **hypothèse de travail** émise par Donisô. Aucun export de production ne doit être livré au SIGE tant que la convention d'interopérabilité officielle n'est pas signée avec la DISI/DPS. Le format est figé côté code (`ConnecteurSigeService.REFERENCE_SCHEMA`) et vérifiable via `GET /api/v2/connecteur-sige/schema/validate`.

## Objectif

Permettre la remontée statistique automatique et normalisée des données des établissements gérés par Donisô vers le Système d'Information de Gestion de l'Éducation (SIGE) du MENET-FP, dans le respect de la loi 2013-450 (aucune donnée nominative élève dans les exports nationaux par défaut).

## Principes directeurs

1. **Anonymisation par construction** : les exports nationaux sont statistiques et agrégés. Aucune donnée nominative élève n'est transmise par défaut.
2. **Traçabilité** : toute remontée est journalisée dans `admin_audit` avec l'action `SIGE.EXPORT` (acteur, horodatage, format, année scolaire).
3. **Validation amont** : le schéma courant est comparable au schéma de référence via l'endpoint `schema/validate` ; tout écart est signalé avant remontée.
4. **Versioning** : le format porte une version explicite (`SIGE-MENA-CI v1`). Toute évolution du contrat passe par un nouveau numéro de version.

## Schéma de données proposé

### Objet `etablissement`

| Champ SIGE | Source Donisô | Type | Notes |
|------------|---------------|------|-------|
| `CODE_ETAB` | `School._id` | string | Identifiant unique établissement. À remplacer par le code officiel MENET-FP si fourni. |
| `NOM_ETAB` | `School.nom` | string | |
| `VILLE` | `School.ville` | string | |
| `REGION_DRENA` | `School.regionDrena` | string | Région administrative DRENA. |
| `CODE_IEPP` | `School.codeIepp` | string | Inspection de rattachement. |
| `TYPE_GESTION` | `School.typeGestion` | enum | Public / Privé / Communautaire / Confessionnel. |
| `TYPE_ETAB` | `School.typeEtablissement` | enum | Préscolaire / Primaire / Secondaire / CAFOP. |
| `STATUT` | `School.statut` | enum | Actif / Suspendu. |

### Objet `indicateurs`

| Champ SIGE | Calcul Donisô | Type | Notes |
|------------|---------------|------|-------|
| `NB_ELEVES_TOTAL` | `count(Eleve where actif)` | int | |
| `NB_ELEVES_G` | `count(Eleve where genre='Garçon')` | int | |
| `NB_ELEVES_F` | `count(Eleve where genre='Fille')` | int | |
| `TAUX_FILLES_PCT` | `NB_ELEVES_F / NB_ELEVES_TOTAL * 100` | float | |
| `NB_ENSEIGNANTS` | `count(User where role=ENSEIGNANT)` | int | |
| `RATIO_E_M` | `NB_ELEVES_TOTAL / NB_ENSEIGNANTS` | float | Ratio élèves/maître. |
| `MOYENNE_GENERALE` | `AVG(note/bareme*20)` sur l'année | float | Indicateur de performance. |
| `TAUX_RECOUVREMENT_PCT` | `frais payés / frais dus * 100` | float | Recouvrement des frais. |

### Objet `synchronisation`

Granularité de la synchronisation incrémentale :

| Niveau | Endpoint | Description |
|--------|----------|-------------|
| `etablissements` | `GET /api/v2/connecteur-sige/delta?since=<ISO>` | Établissements modifiés depuis une date. |
| `classes` | idem | Sections/classes modifiées. |
| `effectifsAgreges` | idem | Effectifs agrégés par établissement × section × genre. |

## Endpoints disponibles

| Endpoint | Rôles | Description |
|----------|-------|-------------|
| `GET /api/v2/connecteur-sige/schema` | SUPER_ADMIN, tutelle nationale | Contrat pilote exposé. |
| `GET /api/v2/connecteur-sige/schema/validate` | idem | Compare schéma courant ↔ référence, renvoie les écarts. |
| `GET /api/v2/connecteur-sige/apercu?anneeScol=` | idem | Aperçu JSON. |
| `GET /api/v2/connecteur-sige/delta?since=` | idem | Synchronisation incrémentale. |
| `GET /api/v2/connecteur-sige/export?anneeScol=&format=csv\|xml\|json` | idem | Téléchargement (journalisé `SIGE.EXPORT`). |

Rôles autorisés : `SUPER_ADMIN`, `SUPERVISEUR_MENA`, `MINISTRE`, `DGPE`, `DPS`, `DISI`. Jamais `DREN`, école, parent, enseignant (figé par `access-rules/v2-routes-access.spec.ts`).

## Format de validation

`GET /api/v2/connecteur-sige/schema/validate` renvoie (format `DONISO-SIGE-SCHEMA-VALIDATION-v1`) :

```json
{
  "schemaVersion": "SIGE-MENA-CI v1",
  "statut": "document_de_travail_a_valider_DISI_DPS",
  "conforme": true,
  "ecartsDetectes": [],
  "recommandations": [
    "Schéma en document de travail : aucun export de production ne doit être livré au SIGE tant que la convention DISI/DPS n'est pas signée."
  ],
  "validatedAt": "ISO-8601",
  "format": "DONISO-SIGE-SCHEMA-VALIDATION-v1"
}
```

Quand un écart est présent :

```json
{
  "conforme": false,
  "ecartsDetectes": [
    { "objet": "etablissement", "champsManquants": ["CODE_IEPP"], "champsEnTrop": [] }
  ],
  "recommandations": [
    "...",
    "Aligner les champs divergents sur le schéma de référence avant toute remontée officielle."
  ]
}
```

## Procédure de mise en conformité (à la signature de la convention)

1. La DISI/DPS communique le format officiel du SIGE.
2. Remplacer `ConnecteurSigeService.REFERENCE_SCHEMA` par le format officiel.
3. Exécuter `GET /schema/validate` : les écarts détectés listent les champs à ajouter/retirer.
4. Aligner `getSchema()` et les méthodes d'export sur la référence.
5. Une fois `conforme: true`, faire passer `statut` de `document_de_travail_a_valider_DISI_DPS` à `valide_DISI_DPS`.
6. À partir de ce statut, les recommandations de blocage export disparaissent et la remontée de production est autorisée.

## Questions ouvertes pour la DSPS

- Le `CODE_ETAB` doit-il être l'identifiant interne Donisô ou un code officiel MENET-FP existant ?
- Quelle fréquence de remontée attendue (temps réel, quotidienne, hebdomadaire, trimestrielle) ?
- Le SIGE attend-il un push (Donisô pousse) ou un pull (le SIGE interroge l'API) ?
- Format de transport privilégié : CSV, XML, JSON ?
- Des indicateurs supplémentaires sont-ils requis (taux de redoublement, taux d'abandon, infrastructures) ?

## Liens

- Service : `backend/src/connecteur-sige/connecteur-sige.service.ts`
- Spec validation : `backend/src/connecteur-sige/connecteur-sige.schema-validate.spec.ts`
- RBAC figé : `backend/src/access-rules/v2-routes-access.spec.ts`
- Politique versioning : `docs/API_VERSIONING.md`
- Plan V2-S1 : `docs/PLAN_EXECUTION_V2_S1.md`
