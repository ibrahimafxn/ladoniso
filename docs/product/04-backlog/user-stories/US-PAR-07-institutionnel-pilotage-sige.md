---
id: US-PAR-07
titre: Institutionnel pilotage sans remplacer le SIGE
epic: EPIC-PAR
priorité: Moyenne
points: 5
statut: À démarrer
persona: PERSONA-07
created: 2026-06-07
updated: 2026-06-07
---

# [US-PAR-07] Institutionnel pilotage sans remplacer le SIGE

## 📝 Story

**En tant que** profil ministère ou territorial,
**Je veux** accéder aux indicateurs agrégés et au connecteur SIGE,
**Afin de** améliorer la qualité des données scolaires sans remplacer le système officiel.

## ✅ Critères d'acceptation

### Scénario 1 : Pilotage national
```gherkin
Given je suis connecté comme ministère
When j'ouvre /pilotage-national
Then je vois écoles, élèves, régions, présences, infrastructures, cantine, alertes et qualité des données
```

### Scénario 2 : Connecteur SIGE
```gherkin
Given je dispose d'un rôle autorisé
When j'ouvre /connecteur-sige
Then je peux préparer, contrôler et transmettre des données fiables vers le SIGE
```

## 🛠️ Notes techniques

- Routes : `/login/ministere`, `/pilotage-national`, `/pilotage-territorial`, `/connecteur-sige`.
