---
id: US-GOV-02
titre: RBAC institutionnel par mission
epic: EPIC-GOV
priorité: Haute
points: 8
statut: En recette
sprint: V2-S1
persona: PERSONA-08
created: 2026-06-05
updated: 2026-06-05
---

# [US-GOV-02] RBAC institutionnel par mission

## 📝 Story

**En tant que** responsable SI,
**Je veux** des rôles et permissions distincts pour chaque profil institutionnel,
**Afin de** donner aux directions uniquement les accès nécessaires à leurs fonctions.

## 🎯 Contexte & valeur

Les directions n'ont pas les mêmes besoins. DTSI supervise le SI, DESPS lit les statistiques, DPFC suit la pédagogie, DMOSS suit l'inclusion et la santé scolaire agrégée, DAFP suit les finances et le patrimoine. Le RBAC doit empêcher la dérive vers un accès ministère trop large.

## ✅ Critères d'acceptation

### Scénario 1 : Permissions par direction
```gherkin
Given un compte DRH, DAFP, DESPS, DPFC, DECO, DELC, DOB, DMOSS, DVS, DTSI ou DREN
When il se connecte
Then les menus visibles correspondent à sa matrice de permissions
And les endpoints non autorisés retournent 403
```

### Scénario 2 : Données nominatives limitées
```gherkin
Given un profil central consulte un tableau national
When les données peuvent être agrégées
Then aucun nom d'élève, parent ou agent n'est affiché
And les exports détaillés exigent une permission explicite et un audit
```

### Scénario 3 : Périmètre régional DREN
```gherkin
Given un compte DREN est limité à une région
When il consulte les écoles ou indicateurs
Then seules les écoles de son périmètre régional sont visibles
And une école hors région est refusée
```

### Scénario 4 : Audit des accès sensibles
```gherkin
Given un profil institutionnel exporte ou consulte une donnée sensible
When l'action est réalisée
Then Doniso journalise utilisateur, rôle, périmètre, ressource et motif
```

## 🔗 Dépendances

- US-GOV-01
- EPIC-SEC
- Rôles institutionnels existants ou à étendre.

## 🛠️ Notes techniques

- Ajouter/normaliser les rôles : `DRH`, `DAFP`, `DESPS`, `DPFC`, `DECO`, `DELC`, `DOB`, `DMOSS`, `DVS`, `DTSI`, `DREN`.
- Ajouter une matrice `permission -> role`.
- Étendre les guards pour `scopeRegion`, `scopeNational`, `scopeDirection`.
- Ne pas réutiliser `SUPER_ADMIN` pour les métiers ministère.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | 0 endpoint institutionnel sans guard |
| Audit | 100% exports et lectures sensibles |
| Tests | Cross-scope région + cross-role obligatoires |

## 🧪 Plan de tests

- [ ] Unit : matrice de permissions par rôle.
- [ ] Intégration : 403 sur endpoint hors mission.
- [ ] E2E : DREN A ne voit pas DREN B.
- [ ] E2E : DTSI peut auditer les flux sans lire les dossiers élèves nominaux.
