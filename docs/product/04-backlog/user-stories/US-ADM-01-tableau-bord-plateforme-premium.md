---
id: US-ADM-01
titre: Tableau de bord plateforme premium
epic: EPIC-ADM
priorité: Haute
points: 8
statut: En cours
sprint: S6
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-01] Tableau de bord plateforme premium

## 📝 Story

**En tant que** super-admin / concepteur Doniso,
**Je veux** un tableau de bord unique et consolidé sur toutes les écoles et tous les utilisateurs,
**Afin de** connaître l'état de la plateforme en un coup d'œil et décider vite.

## 🎯 Contexte & valeur

Aujourd'hui `AdminService.getDashboard()` renvoie des compteurs bruts (écoles par statut, users, élèves, écoles récentes). Il manque une vue **premium et actionnable** : tendances, santé globale, alertes (trials expirants, comptes inactifs), et accès direct aux fiches. Ce cockpit est la page d'atterrissage `/supervision`.

## ✅ Critères d'acceptation

### Scénario 1 : Vue consolidée à l'atterrissage
```gherkin
Given je suis connecté comme super-admin
When j'arrive sur /supervision
Then je vois des tuiles KPI (écoles totales/actives/essai/suspendues, utilisateurs, élèves)
And je vois les alertes (essais expirant < 7 j, comptes admin inactifs)
And je vois les dernières écoles créées avec accès à leur fiche
```

### Scénario 2 : Tendance d'activité
```gherkin
Given des écoles et utilisateurs existent
When le dashboard se charge
Then je vois une tendance (création écoles / activité) sur les dernières semaines
And chaque indicateur est daté et rafraîchissable
```

## 🖼️ Maquettes / Wireframes

- [ ] Grille de tuiles KPI + bandeau alertes + tableau écoles récentes (desktop-first, responsive ≥ 360px).

## 🔗 Dépendances

- [ ] US-ADM-08 (design system console)
- [ ] `AdminService.getDashboard()` (à enrichir : tendances + alertes)

## 🛠️ Notes techniques

- Endpoints : `GET /api/v1/admin/dashboard` (enrichir : `tendances`, `alertes`).
- Composant Angular : `SupervisionComponent` (`/supervision`).
- Service : `AdminApiService.getDashboard()` + type `AdminDashboard`.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | p95 < 3 s (agrégation ≤ 5 requêtes parallèles) |
| Sécurité | RBAC `SUPER_ADMIN`, aucune donnée nominative élève exposée |
| Accessibilité | WCAG 2.2 AA, contraste tuiles |
| Mobile | Responsive ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : `AdminService.getDashboard` (compteurs, alertes, tendances)
- [ ] Composant : rendu tuiles + états vides
- [ ] E2E : accès refusé hors `SUPER_ADMIN`

## 📌 Notes
