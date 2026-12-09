---
id: EPIC-ADM
titre: Console d'administration plateforme (super-admin)
priorité: Haute
statut: En cours
owner: Ibrahima (PO / Concepteur)
date_creation: 2026-07-07
date_cible: 2026-10-31
stories_count: 9
points_total: 76
---

# 🛰️ [EPIC-ADM] Console d'administration plateforme (super-admin)

## Description

Doter le **concepteur / super-admin Doniso** d'une console unique pour **piloter l'ensemble de la plateforme** : créer et administrer les écoles, gérer tous les utilisateurs, suivre l'activité consolidée et intervenir en support. Objectif : une interface **premium, moderne et intègre** qui remplace les actions techniques manuelles (scripts, accès base) par un cockpit sûr, traçable et cloisonné.

Cet épic **industrialise et prolonge** l'existant (`/supervision`, module `AdminService`, création d'école) plutôt que de le refaire : il capitalise sur `US-PAR-02` (supervision & création école) en lui ajoutant la gestion globale des utilisateurs, l'analytique multi-écoles, le support encadré et un design system console.

## Personas impactés

- [PERSONA-08 DISI / Plateforme](../../03-personas-parcours/personas/PERSONA-08-disi.md)
- Super-admin / Concepteur Doniso (échelon éditeur, non rattaché à une école)
- [PERSONA-03 Directeur](../../03-personas-parcours/personas/PERSONA-03-directeur.md) (bénéficiaire indirect : provisioning école)

## Objectifs métier

- **Autonomie de déploiement** : créer une école opérationnelle (compte direction + rôles + lien d'activation) en < 5 min, sans script.
- **Vision consolidée** : un tableau de bord unique donnant l'état de 100 % des écoles et utilisateurs en < 3 s (p95).
- **Support traçable** : toute action support (reset MDP, activation, impersonation) journalisée et rejouable pour audit ARTCI/RGPD.
- **Zéro accès base directe** : les opérations courantes d'admin plateforme passent par la console, pas par MongoDB.

## Critères de succès (KPI)

| KPI | Cible | Mesure |
|-----|-------|--------|
| Temps de création d'une école prête | < 5 min | Chrono UAT |
| Chargement dashboard plateforme (p95) | < 3 s | Observabilité API |
| Actions admin tracées | 100 % | Couverture `AdminAuditService` |
| Couverture RBAC routes admin | 100 % des routes gardées `SUPER_ADMIN` | Tests `roles.guard` + e2e cross-tenant |
| Actions plateforme nécessitant un accès base | 0 (hors incident) | Revue trimestrielle |

## Stories

| ID | Titre | Priorité | Points | Statut |
|----|-------|----------|--------|--------|
| US-ADM-01 | Tableau de bord plateforme premium | Haute | 8 | En cours |
| US-ADM-02 | Annuaire global des utilisateurs | Haute | 8 | À démarrer |
| US-ADM-03 | Cycle de vie utilisateur cross-tenant | Haute | 13 | À démarrer |
| US-ADM-04 | Cycle de vie établissement (assistant + statuts) | Haute | 8 | En cours |
| US-ADM-05 | Analytique multi-écoles & comparateur | Moyenne | 8 | À démarrer |
| US-ADM-06 | Audit, support & impersonation encadrée | Haute | 8 | À démarrer |
| US-ADM-07 | Sécurité & garde-fous super-admin (MFA, portail) | Critique | 5 | À démarrer |
| US-ADM-08 | Design premium & console UI system | Haute | 5 | À démarrer |

| US-ADM-09 | Provisionnement ivoirien et intégrité du pilotage SaaS | Critique | 13 | Fait |

## Dépendances

- Épics : EPIC-PAR (US-PAR-02 supervision & création école), EPIC-SEC (RBAC, audit, chiffrement), EPIC-GOV (référentiel institutionnel), EPIC-UX (design system, tokens).
- Code : `AdminService` / `AdminController` (`api/v1/admin`), `SchoolsService`, `AuthService` (users), `RoleUiService`, `roles.guard`, `AdminAuditService`.
- Externes : conformité ARTCI (journalisation, souveraineté), politique MDP (`SECURITE_HASHING_MDP.md`).

## Risques

- **Sur-pouvoir** : un super-admin « qui peut tout faire » élargit la surface d'attaque → MFA obligatoire, portail dédié, audit exhaustif, principe du moindre privilège pour l'impersonation.
- **Fuite cross-tenant** : agréger toutes les écoles sans cloisonnement d'affichage → gardes-fous confidentialité (cf. `cartographie-confidentialite-dren`).
- **Dérive de périmètre** : la console peut absorber la facturation, les feature flags, l'observabilité → cadrer en tranches, MVP d'abord.

## Notes

- Conception détaillée : [`../../06-conception/CONSOLE_ADMIN.md`](../../06-conception/CONSOLE_ADMIN.md).
- Point d'entrée existant : `/super-admin/login` → `/supervision` (redirection `UserJourneyService`).
- Première tranche : consolider le dashboard `AdminService.getDashboard()` et le rendu premium (US-ADM-01, US-ADM-08).
