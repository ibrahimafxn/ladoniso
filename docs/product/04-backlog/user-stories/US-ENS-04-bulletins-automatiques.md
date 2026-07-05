---
id: US-ENS-04
titre: Bulletins automatiques
epic: EPIC-ENS
priorité: Haute
points: 5
statut: En cours
persona: PERSONA-02
created: 2026-06-06
updated: 2026-07-04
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

### Scénario 4 : Format conforme au cycle
```gherkin
Given un élève est affecté à une section primaire CP1, CP2, CE1, CE2, CM1 ou CM2
When son bulletin trimestriel est affiché ou exporté en PDF
Then le bulletin présente les acquis APC du référentiel MENA-DPFC propres à son niveau
And aucune matière, moyenne sur 20, mention ou rang n'est affiché

Given un élève est affecté au collège ou au lycée
When son bulletin trimestriel est affiché ou exporté en PDF
Then le bulletin conserve les matières, coefficients, moyennes sur 20 et rang
```

## 🔗 Dépendances

- US-CN-03
- US-ENS-03
- Workflow direction existant

## 🛠️ Notes techniques

- Calculs côté backend, affichage côté frontend.
- Contrat discriminé `format: competences | notes` selon le cycle de la section active.
- Référentiel primaire versionné par niveau, construit depuis les programmes éducatifs officiels DPFC.
- Import incrémental : ajoute les compétences officielles manquantes sans supprimer les personnalisations existantes.
- Compatibilité des anciens acquis assurée par des alias de libellés ; les acquis hors référentiel officiel ne sont pas exportés.
- Appréciations automatiques optionnelles et désactivables.
- PDF généré par Doniso en arrière-plan.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Effort enseignant | 0 génération PDF manuelle |
| Validation | 1 clic si bulletin complet |
| Audit | Auteur et date de validation conservés |

## 🧪 Plan de tests

- [x] Unit : sélection du format, progression CP1→CM2, alias historiques et génération PDF.
- [ ] Intégration : validation bulletin.
- [ ] Recette : bulletin complet sans génération manuelle.

## État d'implémentation — 2026-07-04

- Fait : séparation primaire (acquis APC) / secondaire (notes et matières), écran individuel, impression par section primaire et PDF serveur.
- Fait : référentiel distinct CP1, CP2, CE1, CE2, CM1 et CM2, source MENA-DPFC tracée dans l'export.
- Restant dans cette story : workflow de validation direction/publication et génération PDF en arrière-plan.
