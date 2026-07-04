---
id: US-SEC-05
titre: Registre IA & transparence algorithmique
epic: EPIC-SEC
priorité: Haute
points: 5
statut: En recette
sprint: Sx
persona: PERSONA-07
created: 2026-06-25
updated: 2026-06-25
---

# [US-SEC-05] Registre IA & transparence algorithmique

## 📝 Story

**En tant que** DPO / pilote national (PERSONA-07)
**Je veux** un registre documentant chaque traitement algorithmique de Doniso (finalité, données, logique, explicabilité, opt-out)
**Afin de** garantir la transparence des décisions assistées par IA et répondre à la gouvernance de l'IA portée par l'ARTCI (feuille de route 2026-2030).

## 🎯 Contexte & valeur

> La feuille de route RAPDP 2026-2030 (animée par l'ARTCI) érige la **gouvernance de l'IA** en enjeu de souveraineté. Doniso embarque déjà un **moteur de recommandation de compétences** (`aide-maison`, commit `0194bed`) et, à venir, l'EWS décrochage (US-IA-11). Sans registre IA, ces traitements sont des angles morts de conformité. Cette US documente chaque modèle de façon lisible et publie une **notice de transparence** côté utilisateur (parent/enseignant), avec **opt-out** et garantie d'absence de décision entièrement automatisée.

## ✅ Critères d'acceptation

### Scénario 1 : Fiche de transparence par traitement IA
```gherkin
Given un traitement algorithmique actif (moteur Aide maison, EWS décrochage)
When le DPO ouvre le registre IA
Then chaque traitement affiche : finalité, données utilisées, logique générale, facteurs d'explicabilité, présence d'un humain dans la décision, et mécanisme d'opt-out
```

### Scénario 2 : Notice de transparence côté utilisateur
```gherkin
Given un parent recevant une recommandation Aide maison
When il consulte "Comment cette suggestion est-elle générée ?"
Then une notice en langage clair explique la logique et propose de désactiver les recommandations (opt-out)
```

### Scénario 3 : Garantie anti-décision automatisée
```gherkin
Given une alerte EWS de risque de décrochage
When elle est produite
Then elle est présentée comme aide à la décision nécessitant une validation humaine, jamais comme une décision automatique sur l'élève
```

## 🔗 Dépendances

- [ ] US-IA-05/US-IA-07 (moteur Aide maison) et US-IA-11 (EWS) — traitements à documenter.
- [ ] Validation DPO du contenu des fiches.

## 🛠️ Notes techniques

- Backend : modèle `AiProcessingRegistry` (finalité, données, logique, version modèle, date revue) ; endpoint `GET /api/ai-registry`.
- Frontend : vue registre (DPO) + composant réutilisable "notice de transparence" injectable près de chaque sortie IA.
- Versionner les fiches (traçabilité des évolutions de modèle).

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Conformité | Aligné gouvernance IA ARTCI ; opt-out effectif |
| Sécurité | Registre en lecture publique interne ; édition réservée DPO |
| Accessibilité | WCAG 2.2 AA ; langage clair |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : versionnement des fiches, application de l'opt-out.
- [ ] Intégration : opt-out désactive effectivement la production de recommandations.
- [ ] E2E : parent consulte la notice et désactive les recommandations.

## 📌 Notes

Différenciateur fort : peu d'EdTech africaines documentent leur IA. Atout direct pour l'ARTCI.

### Implémentation (2026-06-25)
- Backend `backend/src/registre-ia/` : registre **déclaratif, versionné, pur** (`RegistreIaService.FICHES`) documentant les 2 traitements actifs — moteur Aide maison + EWS décrochage (finalité, base légale, données, logique, explicabilité, humain dans la boucle, opt-out, hébergement). Endpoints `GET /api/v{1,2}/registre-ia` (DPO/admin) et `GET …/registre-ia/:id` (notice utilisateur). Module enregistré dans `app.module`.
- Tests : `registre-ia.service.spec.ts` (4 cas — intégrité des fiches, garanties anti-boîte-noire, cadre ARTCI).
- Frontend `frontend/src/app/features/registre-ia/` : page DPO (fiche par traitement + garanties), service `registre-ia-api.service.ts`, route `/registre-ia`, entrée nav « 🛡️ Registre IA ».
- Vérifs : `tsc` propre, `ng build` OK, tests verts.
- **Reste avant « Fait »** : composant « notice de transparence » inline près des sorties IA (scénario 2) + câblage opt-out effectif côté moteur Aide maison.
