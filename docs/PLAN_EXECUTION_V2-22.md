# Plan d'exécution — V2-22 : Carnet numérique de l'élève

Date de référence : 2026-05-31.
Sprint cible : V2-S4 (Carnet numérique) du plan V2.
Branche : `v2/s4` (à créer depuis main une fois le cadrage validé).
Pré-requis : socle V2-S1 ✅ ; spike référentiel CI ✅ (`SPIKE_REFERENTIEL_CI_V2-22.md`).

Objectif : offrir un **carnet numérique unifié** par élève couvrant la **continuité du cursus TPS→Tle**, agrégeant compétences (préscolaire), notes/bulletins (primaire→Tle), observations enseignant, et exportable en **PDF officiel**. Vue parent **mobile-first**.

## Principe fondateur — carnet à deux registres

Le système éducatif CI change de nature selon le cycle (cf. spike). Le carnet l'assume explicitement :

- **Registre A — Compétences (préscolaire TPS→GS)** : approche par compétences APC, niveau de maîtrise (`Acquis` : non_evalue / en_cours / acquis), rattachées aux domaines (`CompetenceRef`).
- **Registre B — Notes (primaire CP1 → Tle)** : système noté (`Evaluation` + bulletins trimestriels, moyennes, rang, examens CEPE/BEPC/BAC).
- **Liant — Continuité longitudinale** : la fiche élève relie les deux registres dans une timeline inter-cycles + observations qualitatives transverses.

## Ce qui existe déjà (à réutiliser, NE PAS reconstruire)

| Brique | Statut |
|--------|--------|
| `Acquis` (suivi maîtrise compétence/période) + routes `api/v2/acquis/*` | ✅ |
| `CompetenceRef` (référentiel compétences préscolaire par école) | ✅ |
| `CATALOGUE_PROGRAMMES_CI` (programmes TPS→Tle, matières, coefficients) | ✅ |
| `Evaluation` + bulletin PDF (style DECO) + alias `api/v2/carnet-numerique/*` | ✅ |
| Synthèse acquis (`/acquis/:eleveId/synthese`) | ✅ |

## Périmètre V2-22 (briques à créer)

### V2-22-01 — Modèle « Observation enseignant »

Spécifications :

- Nouvelle entité `Observation` : observation qualitative d'un enseignant sur un élève, par période, transverse aux registres.
- Champs : `ecoleId`, `eleveId`, `auteurId` (enseignant), `cycle` (prescolaire|primaire|college|lycee), `periode` (ex. `2025-S1`), `texte` (chiffré AES-256 — donnée sensible enfant), `visibleParent` (bool, modération direction), `createdAt`.
- Workflow : enseignant crée → direction valide (`visibleParent`) avant exposition au parent (réutilise le pattern de validation portfolio V2-21).
- Cloisonnement strict : enseignant limité à ses sections, parent limité à ses enfants.

Critères d'acceptation :

- Une observation non validée n'est jamais visible côté parent.
- Le texte est chiffré au repos (CryptoService AES-256-GCM existant).
- Aucun accès cross-élève / cross-famille (test cross-tenant).
- Audit : création/validation tracées (`ActionLog`).

Contrat API :

```http
POST   /api/v2/carnet-numerique/observations            (ENSEIGNANT, DIRECTEUR, ADMIN)
PATCH  /api/v2/carnet-numerique/observations/:id/validation  (DIRECTEUR, ADMIN)
GET    /api/v2/carnet-numerique/observations/:eleveId   (PARENT[ses enfants], ENSEIGNANT[ses sections], DIRECTEUR, ADMIN)
DELETE /api/v2/carnet-numerique/observations/:id        (DIRECTEUR, ADMIN)
```

### V2-22-02 — Vue longitudinale unifiée (agrégation carnet)

Spécifications :

- Endpoint d'agrégation qui assemble le carnet complet d'un élève : identité, parcours (inscriptions par année/cycle), registre A (compétences si préscolaire), registre B (bulletins/moyennes si primaire+), observations validées, synthèse de progression.
- Sélection automatique du/des registre(s) selon les cycles traversés par l'élève (un élève peut avoir un historique préscolaire ET primaire).
- Pas de recalcul lourd : réutilise les synthèses existantes (acquis synthese, bulletins).

Critères d'acceptation :

- Temps de réponse cible < 2 s en environnement nominal.
- Données strictement isolées par élève (test anti-fuite).
- Un élève préscolaire → registre A ; un élève primaire+ → registre B ; un élève ayant traversé les deux → les deux, ordonnés par année.
- États vide/chargement/erreur gérés.

Contrat API :

```http
GET /api/v2/carnet-numerique/eleve/:eleveId/dossier?anneeScol=<optionnel>
    (PARENT[ses enfants], ENSEIGNANT[ses sections], DIRECTEUR, ADMIN)
```

Réponse (forme) :

```json
{
  "eleve": { "id": "...", "nom": "...", "prenom": "...", "cycleActuel": "primaire" },
  "parcours": [ { "anneeScol": "2024-2025", "niveau": "GS", "cycle": "prescolaire", "sectionId": "..." } ],
  "registreCompetences": { "periodes": [ { "periode": "2025-S1", "domaines": [ { "domaine": "Langage", "competences": [ { "libelle": "...", "niveau": "acquis" } ] } ] } ] },
  "registreNotes": { "bulletins": [ { "trimestre": "T1", "anneeScol": "2025-2026", "moyenneGenerale": 14.2, "rang": 3, "effectif": 28 } ] },
  "observations": [ { "periode": "2025-S1", "cycle": "primaire", "texte": "...", "auteur": "..." } ],
  "generatedAt": "ISO-8601"
}
```

### V2-22-03 — Export PDF officiel du carnet

Spécifications :

- Générer un PDF unifié du carnet (identité école/élève + parcours + registre(s) + observations validées), style officiel République de CI cohérent avec le bulletin DECO existant.
- Réutiliser le générateur PDFKit du bulletin (`bulletinPdf`) comme base.
- Lisible mobile et imprimable A4.

Critères d'acceptation :

- Génération cible < 5 s.
- Le PDF porte l'identité élève, l'école, la période/le cursus.
- Aucune donnée d'un autre élève.
- Le PDF n'inclut que les observations validées (visibleParent).

Contrat API :

```http
GET /api/v2/carnet-numerique/eleve/:eleveId/dossier/pdf
    (PARENT[ses enfants], ENSEIGNANT[ses sections], DIRECTEUR, ADMIN)
```

### V2-22-04 — Vue parent mobile-first (frontend)

Spécifications :

- Page Angular `CarnetNumeriqueComponent` consommant `/dossier`.
- Affichage à 2 registres adaptatif (compétences en cartes / notes en tableau de bulletins), timeline de parcours, observations.
- Bouton téléchargement PDF.
- Mobile-first soigné (cf. mémoire : parents surtout sur téléphone), états vide/chargement/erreur/hors-ligne.

Critères d'acceptation :

- Lisible et fluide sur mobile courant, informations clés sans scroll horizontal.
- Switch enfant compatible (réutilise le contexte multi-enfants parent existant).
- Aucune donnée d'un autre enfant après changement de contexte.

### V2-22-05 — Tests & cloisonnement

- Unitaires : agrégation dossier (sélection registre par cycle), validation observation, mapping PDF.
- Cross-tenant : ajout au `cross-tenant-matrix` d'un scénario carnet (parent A ne voit pas le dossier de l'enfant de la famille B ; enseignant hors section refusé).
- RBAC figé dans `access-rules/v2-routes-access.spec.ts` pour tous les nouveaux endpoints `carnet-numerique/*`.

## Backlog GitHub Issues recommandé

| Issue | Titre | Labels |
|-------|-------|--------|
| V2-22-01 | Modèle Observation enseignant + workflow validation | backend, security |
| V2-22-02 | Agrégation dossier carnet (vue longitudinale) | backend |
| V2-22-03 | Export PDF carnet unifié | backend, pdf |
| V2-22-04 | UI parent mobile-first CarnetNumeriqueComponent | frontend, parent |
| V2-22-05 | Tests cloisonnement + RBAC figé carnet | test, security |

## Ordre de livraison recommandé

1. V2-22-01 (Observation) — fondation data, indépendante.
2. V2-22-02 (Agrégation dossier) — dépend de 01 + briques existantes.
3. V2-22-03 (PDF) — dépend de 02.
4. V2-22-04 (UI) — dépend de 02 (et 03 pour le bouton PDF).
5. V2-22-05 (Tests) — en fil rouge, bloquant avant merge.

## Risques à surveiller

- **Hétérogénéité des registres** : ne pas forcer une note sur le préscolaire ni une compétence APC sur le lycée. Le carnet expose chaque cycle dans son registre natif.
- **Continuité inter-cycles** : un élève peut changer d'école entre cycles → le dossier longitudinal dépend de l'historique d'inscriptions disponible dans le tenant courant (un transfert inter-écoles ne ramène pas l'historique d'une autre école — limite à documenter).
- **Données sensibles** : observations = données personnelles enfant → chiffrement obligatoire + modération avant exposition parent + audit.
- **Performance PDF** : réutiliser le générateur existant, éviter une refonte ; cible < 5 s.
- **Référentiel compétences primaire+** : volontairement hors périmètre (le primaire+ est noté) — ne pas réintroduire la fausse dépendance écartée par le spike.

## Definition of Done V2-22

- Endpoints `carnet-numerique/*` livrés, RBAC figé et testé.
- Observations chiffrées + modérées + auditées.
- Dossier longitudinal isolé par élève (cross-tenant vert).
- PDF unifié généré < 5 s, lisible mobile + imprimable.
- UI parent mobile-first, états gérés, switch enfant sans fuite.
- Backend unitaire ≥ plancher CI ; cross-tenant-matrix étendu et vert.

## Indicateurs de succès

- 0 fuite cross-élève / cross-famille (tests).
- Dossier carnet < 2 s, PDF < 5 s.
- 100 % des observations exposées au parent sont validées.
- Carnet cohérent pour les 3 profils : élève préscolaire, élève primaire+, élève ayant traversé les deux cycles.
