---
id: US-ENS-04
titre: Bulletins automatiques
epic: EPIC-ENS
priorité: Haute
points: 5
statut: À démarrer
persona: PERSONA-02
created: 2026-06-06
updated: 2026-06-06
---

# [US-ENS-04] Bulletins automatiques

## 📝 Story

**En tant qu'**enseignant,
**Je veux** valider les bulletins sans générer de PDF ni recalculer les moyennes,
**Afin de** consacrer mon temps à l'appréciation pédagogique.

## 🎯 Contexte & valeur

Doniso doit produire les bulletins automatiquement à partir des notes et acquis. L'enseignant intervient uniquement pour relire, compléter l'appréciation et valider.

## ✅ Critères d'acceptation

### Scénario 1 : Génération automatique
```gherkin
Given les notes et compétences sont saisies
When la période de bulletin est ouverte
Then Doniso prépare les bulletins automatiquement
And aucune action "générer PDF" n'est demandée à l'enseignant
```

### Scénario 2 : Moyennes vérifiées
```gherkin
Given un bulletin est affiché
When je consulte les moyennes
Then elles sont déjà calculées et verrouillées selon les règles de période
And les incohérences sont signalées avant validation
```

### Scénario 3 : Validation en un clic
```gherkin
Given le bulletin est complet
When je touche "Valider"
Then le bulletin passe en attente direction ou publication selon workflow
```

## 🔗 Dépendances

- US-CN-03
- US-ENS-03
- Workflow direction existant

## 🛠️ Notes techniques

- Calculs côté backend, affichage côté frontend.
- Appréciations automatiques optionnelles et désactivables.
- PDF généré par Doniso en arrière-plan.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Effort enseignant | 0 génération PDF manuelle |
| Validation | 1 clic si bulletin complet |
| Audit | Auteur et date de validation conservés |

## 🧪 Plan de tests

- [ ] Unit : moyennes et verrouillage.
- [ ] Intégration : validation bulletin.
- [ ] Recette : bulletin complet sans génération manuelle.
