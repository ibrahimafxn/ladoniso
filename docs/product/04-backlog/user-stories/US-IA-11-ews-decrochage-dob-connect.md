---
id: US-IA-11
titre: Système d'alerte précoce décrochage (EWS) interopérable DOB Connect
epic: EPIC-IA
priorité: Haute
points: 13
statut: En cours
sprint: Sx
persona: PERSONA-07
created: 2026-06-25
updated: 2026-06-25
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

Bénéfice chiffrable pour le pitch : nombre d'élèves repérés/accompagnés avant rupture. KPI à remonter au DESPS.

Réconciliation 2026-06-25 : une implémentation EWS locale existe (`backend/src/ews/`, `frontend/src/app/features/ews/`, service frontend associé), avec scoring explicable et export DOB Connect. Elle est non versionnée dans Git à cette date ; la story reste donc `En cours` jusqu'à commit, tests, validation du payload DOB Connect et documentation de la base légale.
