---
id: US-GOV-03
titre: Comptes de démonstration institutionnels
epic: EPIC-GOV
priorité: Haute
points: 5
statut: En recette
sprint: V2-S1
persona: PERSONA-07
created: 2026-06-05
updated: 2026-06-05
---

# [US-GOV-03] Comptes de démonstration institutionnels

## 📝 Story

**En tant que** équipe Doniso,
**Je veux** générer des comptes de démonstration pour les profils institutionnels,
**Afin de** présenter Doniso aux directions centrales et régionales sans créer de comptes nominatifs réels.

## 🎯 Contexte & valeur

Les comptes doivent représenter des fonctions, pas des personnes. Cela permet de démontrer les parcours DRH, DAFP, DESPS, DPFC, DECO, DELC, DOB, DMOSS, DVS, DTSI et DREN avec des données fictives ou agrégées.

## ✅ Critères d'acceptation

### Scénario 1 : Seed idempotent
```gherkin
Given je lance le seed institutionnel
When les comptes existent déjà
Then Doniso ne crée pas de doublon
And les rôles et périmètres sont mis à jour si nécessaire
```

### Scénario 2 : Comptes centraux
```gherkin
Given le seed institutionnel est exécuté
When je consulte les utilisateurs
Then les comptes drh@doniso.demo, dafp@doniso.demo, desps@doniso.demo, dpfc@doniso.demo, deco@doniso.demo, delc@doniso.demo, dob@doniso.demo, dmoss@doniso.demo, dvs@doniso.demo et dtsi@doniso.demo existent
And chaque compte possède uniquement son rôle institutionnel
```

### Scénario 3 : Comptes DREN
```gherkin
Given des régions pilotes sont configurées
When le seed institutionnel est exécuté
Then les comptes dren.abidjan1@doniso.demo, dren.bouake1@doniso.demo et dren.yamoussoukro@doniso.demo sont créés
And chaque compte DREN possède un périmètre régional
```

### Scénario 4 : Sécurité démonstration
```gherkin
Given un compte démo est créé
When il est utilisé pour une présentation
Then le mot de passe initial est renouvelable
And le compte est marqué "demo" pour éviter toute confusion avec un compte officiel
```

## 🔗 Dépendances

- US-GOV-01
- US-GOV-02
- Module auth/users existant.

## 🔐 Identifiants de démonstration

Les identifiants sont fonctionnels, non nominatifs, et réservés aux environnements de démonstration ou de recette. Le mot de passe n'est jamais documenté en clair dans Git :

- si `INSTITUTIONAL_DEMO_PASSWORD` est défini, tous les comptes seedés utilisent cette valeur ;
- sinon le script génère un mot de passe temporaire au lancement et l'affiche dans la console.

| Profil | Email de connexion | Rôle | Périmètre |
|--------|--------------------|------|-----------|
| DRH | `drh@doniso.demo` | `DRH` | National agrégé |
| DAFP | `dafp@doniso.demo` | `DAFP` | National agrégé |
| DESPS | `desps@doniso.demo` | `DESPS` | National agrégé |
| DPFC | `dpfc@doniso.demo` | `DPFC` | National agrégé |
| DECO | `deco@doniso.demo` | `DECO` | National agrégé |
| DELC | `delc@doniso.demo` | `DELC` | National agrégé |
| DOB | `dob@doniso.demo` | `DOB` | National agrégé |
| DMOSS | `dmoss@doniso.demo` | `DMOSS` | National agrégé |
| DVS | `dvs@doniso.demo` | `DVS` | National agrégé |
| DTSI | `dtsi@doniso.demo` | `DTSI` | National agrégé |
| DREN Abidjan 1 | `dren.abidjan1@doniso.demo` | `DREN` | Abidjan 1 |
| DREN Bouaké 1 | `dren.bouake1@doniso.demo` | `DREN` | Bouaké 1 |
| DREN Yamoussoukro | `dren.yamoussoukro@doniso.demo` | `DREN` | Yamoussoukro |

## 🛠️ Notes techniques

- Script recommandé : `backend/scripts/seed-institutional-users.ts`.
- Champs utiles : `institutionalProfileCode`, `isDemo`, `scopeRegion`, `scopeDirection`.
- Mot de passe initial uniquement en environnement démo, jamais en production réelle.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Idempotence | 100% |
| Sécurité | Pas de mot de passe en clair dans Git |
| Démo | Comptes facilement listables après seed |

## 🧪 Plan de tests

- [ ] Unit : génération email et rôle.
- [ ] Intégration : seed relancé sans doublon.
- [ ] Recette : connexion de chaque profil et page d'accueil cohérente.
