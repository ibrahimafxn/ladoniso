---
id: US-CN-02
titre: Vue parent du carnet
epic: EPIC-CN
priorité: Moyenne
points: 5
statut: En recette
persona: PERSONA-01
created: 2026-05-27
---

# [US-CN-02] Vue parent du carnet

## 📝 Story

**En tant que** parent,
**Je veux** consulter les compétences acquises de mon enfant,
**Afin de** comprendre ses progrès dans un langage non-jargonneux.

## ✅ Critères d'acceptation

### Scénario 1 : Vue synthétique
```gherkin
Given je suis parent
When j'ouvre `/carnet` pour mon enfant
Then je vois un résumé "Acquis / En cours / À renforcer"
And une jauge de progression globale par domaine
And aucun vocabulaire pédagogique technique (vulgarisation)
```

### Scénario 2 : Détail par compétence
```gherkin
Given je consulte une compétence
When je clique dessus
Then je vois : description simple, observations enseignant, photos associées (si consentement OK)
And la date du dernier mouvement
```

### Scénario 3 : Conseils maison
```gherkin
Given une compétence est "EN_COURS"
When je consulte le détail
Then je vois 1-3 suggestions d'activités à faire à la maison
And ces suggestions proviennent du référentiel CI
```

### Scénario 4 : Historique mensuel
```gherkin
Given je consulte le carnet
When je sélectionne le filtre temporel
Then je peux voir l'évolution sur 3 / 6 / 12 mois
And visualiser les compétences nouvellement acquises
```

## 🔗 Dépendances

- US-CN-01 (saisie)
- Référentiel pédagogique avec vulgarisation FR (à produire)

## 🛠️ Notes techniques

- Endpoint : `GET /carnet/parent/:enfantId`
- Page Angular : à créer
- Filtre `parentId` → `enfantId` via lien famille (existant)
- Réconciliation 2026-06-25 : vue parent carnet présente ; recette à finir sur vulgarisation, historique et verrouillage parent-enfant.

## 📊 NFR

| Mobile-first | Critique |
| Lisibilité | Pas de jargon, langage simple FR |
| Sécurité | TenantGuard + parent-enfant guard |

## 🧪 Plan de tests

- [ ] Unit : vulgarisation des niveaux
- [ ] E2E : parent X ne voit pas enfant Y non rattaché
