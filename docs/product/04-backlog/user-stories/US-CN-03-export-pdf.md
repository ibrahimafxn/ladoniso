---
id: US-CN-03
titre: Export PDF du carnet
epic: EPIC-CN
priorité: Basse
points: 3
statut: En recette
persona: PERSONA-03
created: 2026-05-27
---

# [US-CN-03] Export PDF du carnet

## 📝 Story

**En tant que** direction,
**Je veux** exporter le carnet d'un élève en PDF,
**Afin de** l'archiver, le remettre aux parents ou le transférer à une autre école.

## ✅ Critères d'acceptation

### Scénario 1 : Génération PDF
```gherkin
Given je suis directeur
When j'ouvre la fiche d'un élève et clique "Exporter le carnet"
Then un PDF est généré avec : en-tête école, identité élève, classes successives, compétences par cycle, photos
And le PDF est téléchargeable (≤ 5 MB)
```

### Scénario 2 : Conformité DECO
```gherkin
Given le format PDF généré
When je le vérifie
Then il suit le modèle officiel DECO-MENA (à valider)
And il est signé numériquement (signature du chef d'établissement)
```

### Scénario 3 : Période personnalisée
```gherkin
Given je veux un export sur une période
When je choisis "Année scolaire 2025-2026"
Then le PDF ne contient que les compétences évaluées sur cette période
```

## 🔗 Dépendances

- US-CN-01, US-CN-02
- Module export PDF existant (PDFKit, déjà utilisé pour bulletins)
- Validation modèle DECO

## 🛠️ Notes techniques

- Endpoint : `GET /carnet/:eleveId/export-pdf?periode=...`
- PDFKit (déjà installé) + template
- Signature : pour l'instant logo + nom direction ; signature crypto plus tard
- Réconciliation 2026-06-25 : export PDF présent ; reste validation modèle DECO-MENA, signature et archivage réglementaire.

## 📊 NFR

| Performance | Génération < 5s |
| Sécu | Auth direction + audit |
| Archivage | Stocké MinIO 5 ans |

## 🧪 Plan de tests

- [ ] Unit : génération template
- [ ] Intégration : route avec PDFKit
- [ ] Recette : validation visuelle DECO
