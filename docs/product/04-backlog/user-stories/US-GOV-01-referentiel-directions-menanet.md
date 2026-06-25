---
id: US-GOV-01
titre: Référentiel des directions MENANET
epic: EPIC-GOV
priorité: Haute
points: 5
statut: En recette
sprint: V2-S1
persona: PERSONA-07
created: 2026-06-05
updated: 2026-06-05
---

# [US-GOV-01] Référentiel des directions MENANET

## 📝 Story

**En tant que** PO Doniso,
**Je veux** disposer d'un référentiel des directions centrales et régionales utilisatrices,
**Afin de** configurer les profils, comptes, périmètres et écrans Doniso selon les missions institutionnelles.

## 🎯 Contexte & valeur

Doniso doit éviter un rôle "Ministère" trop large. Le référentiel MENANET sert de base aux comptes, au RBAC, aux menus, aux tableaux de bord et aux démonstrations par direction.

## ✅ Critères d'acceptation

### Scénario 1 : Directions centrales référencées
```gherkin
Given je consulte le référentiel institutionnel
When les données sont chargées
Then je vois DRH, DAFP, DESPS, DPFC, DECO, DELC, DOB, DMOSS, DVS et DTSI
And chaque direction possède un code, un libellé, une mission synthétique et un type "central"
```

### Scénario 2 : DREN référencées comme services extérieurs
```gherkin
Given je consulte le référentiel institutionnel
When j'ouvre la catégorie régionale
Then je vois le profil DREN comme service extérieur régional
And le modèle permet d'ajouter les DREN par région sans changer le code applicatif
```

### Scénario 3 : Missions exploitables par l'app
```gherkin
Given une direction possède des missions
When l'application construit les menus et widgets
Then elle utilise les domaines fonctionnels associés : RH, finances, statistiques, pédagogie, examens, orientation, santé scolaire, vie scolaire, SI ou pilotage régional
```

## 🔗 Dépendances

- Source officielle directions centrales MENET-FP.
- Source officielle directions régionales MENET-FP.
- Validation PO sur le libellé "MENANET".

## 🛠️ Notes techniques

- Créer un référentiel seedable : `institutional_profiles`.
- Champs : `code`, `nom`, `type`, `missionSynthese`, `domaines`, `scopeDefault`, `emailDemo`, `sourceUrl`.
- Prévoir une version JSON/TS constante pour seed démo.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Traçabilité | URL source stockée par profil |
| Maintenabilité | Ajout d'une direction sans migration lourde |
| Sécurité | Aucun droit applicatif déduit sans matrice RBAC |

## 🧪 Plan de tests

- [ ] Unit : référentiel contient tous les codes obligatoires.
- [ ] Unit : chaque profil a une mission et au moins un domaine.
- [ ] Intégration : seed idempotent.
