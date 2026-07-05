---
id: US-IA-11
titre: Système d'alerte précoce décrochage (EWS) interopérable DOB Connect
epic: EPIC-IA
priorité: Haute
points: 13
statut: En recette
sprint: Sx
persona: PERSONA-07
created: 2026-06-25
updated: 2026-07-04
---

# [US-IA-11] Système d'alerte précoce décrochage (EWS) interopérable DOB Connect

## 📝 Story

**En tant que** pilote national / IEPP-DREN / directeur (PERSONA-07, PERSONA-06, PERSONA-03)
**Je veux** un système d'alerte précoce du décrochage scolaire consolidant plusieurs signaux quotidiens, du **primaire au secondaire**, interopérable avec **DOB Connect**
**Afin de** repérer et accompagner les élèves à risque avant la rupture, et alimenter le dispositif national existant.

## 🎯 Contexte & valeur

> Le MENA dispose de **DOB Connect** (Banque mondiale/PAGDS) pour la détection du décrochage, mais limité au **secondaire général** et dépendant de la fraîcheur des signaux terrain. Doniso capte au quotidien les signaux primaires (présences, notes, cantine, impayés) du **préscolaire au lycée** : il peut donc **prolonger DOB Connect** (couverture primaire + signaux multi-sources temps réel) plutôt que le concurrencer. Positionnement validé dans [NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI](../../01-vision-strategie/NOTE_CADRAGE_PARTENARIAT_MENA_ARTCI.md).

Score de risque **explicable** combinant des signaux pondérés :
- absentéisme (fréquence/tendance, via `presences`/`pointage`) ;
- chute de moyenne (via `evaluations`) ;
- décrochage de fréquentation cantine (via `cantine`) ;
- impayés persistants (via `frais`, signal socio-économique).

L'explicabilité est une exigence (cf. registre IA US-SEC-05) : chaque alerte affiche les facteurs contributifs, jamais un score opaque.

## ✅ Critères d'acceptation

### Scénario 1 : Génération d'une alerte explicable
```gherkin
Given un élève dont l'absentéisme augmente et la moyenne chute sur 3 semaines
When le moteur EWS recalcule les scores de risque
Then l'élève apparaît en alerte "risque élevé" avec les facteurs contributifs listés et pondérés
And une action d'accompagnement peut être assignée et suivie
```

### Scénario 2 : Interopérabilité DOB Connect
```gherkin
Given un élève du secondaire en alerte dans Doniso
When le connecteur DOB Connect est activé pour l'établissement
Then le signal de risque est transmis au format d'échange DOB Connect
And aucune donnée nominative n'est transmise sans base légale (cf. consentement / mission MENA)
```

### Scénario 3 : Couverture primaire (hors périmètre DOB Connect)
```gherkin
Given un élève du primaire en alerte
When le directeur consulte le tableau EWS
Then l'alerte est visible et actionnable, alors qu'elle n'existe pas dans DOB Connect (secondaire seul)
```

## 🔗 Dépendances

- [ ] US-IA-01 (absences anormales) et US-IA-02 (analyse prédictive) — briques de signaux.
- [ ] US-SEC-05 (registre IA) — explicabilité et transparence du modèle.
- [ ] Spécifications d'échange DOB Connect (à obtenir auprès du MENA/Ediata).

## 🛠️ Notes techniques

- Backend : `ews.service.ts` — agrégation pondérée des signaux, recalcul programmé (cron) + historisation des scores.
- Endpoints : `GET /api/ews/eleves?ecoleId=&niveau=`, `POST /api/ews/dob-connect/sync`.
- Modèle : pondérations configurables par le ministère (paramètre national).
- Frontend : tableau EWS (direction + vues consolidées DREN/national dans `pilotage-national`).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Recalcul nocturne ; consultation p95 < 800 ms |
| Sécurité | RBAC strict ; données nominatives cloisonnées par tenant ; transfert DOB Connect tracé |
| Éthique/IA | Score 100% explicable, opt-out documenté, pas de décision automatisée sans humain |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : pondération des signaux, calcul du score, génération des facteurs contributifs.
- [ ] Intégration : payload DOB Connect conforme ; non-transmission si base légale absente.
- [ ] E2E : directeur identifie un élève à risque et assigne une action.

## 📌 Notes

### Implémentation (2026-06-25)
- Backend `backend/src/ews/` : `ews-scorer.ts` (moteur **pur, déterministe, explicable** — chaque point du score rattaché à un facteur) + `ews.service.ts` (agrégation présences/notes/frais/vulnérabilités, couverture **tous cycles**, résumé par cycle, fenêtre récente 30 j) ; `ews.controller.ts` : `GET /api/v{1,2}/ews/ecole` et `GET …/ews/dob-connect` (TenantGuard, rôles direction). Module enregistré dans `app.module`.
- Tests : `ews-scorer.spec.ts` (6 cas verts — cumul, tendance, chute, bornage à 100, données insuffisantes).
- Frontend `frontend/src/app/features/ews/` : page direction (tuiles résumé, filtres risque/cycle, cartes explicables, export DOB Connect JSON), service `ews-api.service.ts`, route `/alerte-decrochage`, entrée nav.
- Vérifs : `tsc` propre, `ng build` OK, 18 tests backend verts (EWS + connecteur-SIGE).
- **Reste avant « Fait »** : commit + validation du format d'échange DOB Connect réel (specs MENA/Ediata à obtenir) + base légale de transmission nominative + fiche au registre IA (US-SEC-05). Statut `En recette` en attendant.

### Renforcement d'intégrité EWS v2 (2026-07-04)

- Le contrat `DONISO-EWS-v2` distingue désormais les niveaux `eleve`, `surveille`, `aucun` et `indetermine`. Un dossier sans signal pédagogique exploitable n'est plus classé à tort « sans alerte ».
- La qualité des données est exposée pour chaque élève (`complete`, `partielle`, `insuffisante`) et dans les KPI agrégés. Le nombre d'élèves évalués exclut strictement les dossiers indéterminés.
- Le signalement humain `vulnerabilite.risqueDecrochage` est intégré comme facteur explicite et prioritaire (`SIGNALEMENT_HUMAIN`), ce qui aligne la page EWS avec le tableau national d'inclusion.
- Les tendances comparent la fenêtre récente de 30 jours à la période antérieure, avec un volume minimal de sessions. La baisse de fréquentation cantine est désormais un facteur calculé (`CANTINE_BAISSE`).
- Les moyennes utilisent les coefficients des évaluations, excluent les barèmes invalides et séparent moyenne récente et référence antérieure.
- Les impayés ne contribuent au score que si leur échéance est dépassée depuis au moins 30 jours.
- Le périmètre élève et les sections sont contraints à l'année scolaire demandée ; les dates futures sont exclues et le format d'année est validé.
- Les tuiles KPI suivent les filtres risque, cycle et qualité. L'interface mobile distingue visuellement les données insuffisantes et expose les données manquantes.
- Validation automatisée : tests unitaires du moteur, tests d'agrégation du service, tests du composant Angular, contrôles des invariants de résumé et compilations TypeScript.
- Le composant est présenté avec exactitude comme un **moteur de règles déterministe**. La qualification de modèle prédictif et la cible F1 ≥ 0,75 restent conditionnées à une campagne séparée de validation sur des résultats de décrochage labellisés.

Bénéfice chiffrable pour le pitch : nombre d'élèves repérés/accompagnés avant rupture. KPI à remonter au DESPS.
