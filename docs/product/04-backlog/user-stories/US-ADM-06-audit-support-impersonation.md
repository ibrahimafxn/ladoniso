---
id: US-ADM-06
titre: Audit, support & impersonation encadrée
epic: EPIC-ADM
priorité: Haute
points: 8
statut: À démarrer
sprint: S7
persona: PERSONA-08
created: 2026-07-07
updated: 2026-07-07
---

# [US-ADM-06] Audit, support & impersonation encadrée

## 📝 Story

**En tant que** super-admin Doniso,
**Je veux** un journal d'audit exhaustif et une impersonation encadrée,
**Afin de** dépanner un utilisateur en voyant son contexte, sans compromettre la traçabilité.

## 🎯 Contexte & valeur

`AdminAuditService` existe déjà. Cette story l'**expose dans la console** (recherche/filtre du journal) et ajoute une **impersonation temporaire, tracée et révocable** pour le support, conforme RGPD/ARTCI.

## ✅ Critères d'acceptation

### Scénario 1 : Journal d'audit consultable
```gherkin
Given des actions admin ont eu lieu
When j'ouvre le journal d'audit
Then je filtre par école, auteur, type d'action et période
And chaque entrée montre auteur, cible, action, horodatage et résultat
```

### Scénario 2 : Impersonation encadrée
```gherkin
Given je dois reproduire un problème utilisateur
When je lance une session d'impersonation
Then j'obtiens une session limitée dans le temps, bannière visible, écritures restreintes
And le début et la fin sont journalisés
```

## 🔗 Dépendances

- [ ] `AdminAuditService` (existant), US-ADM-07 (garde-fous), conformité ARTCI
- [ ] `GET /api/v1/admin/audit` (existant — à filtrer)

## 🛠️ Notes techniques

- Endpoints : `GET /api/v1/admin/audit` (filtres), `POST /api/v1/admin/impersonation` (token court, scope réduit), `DELETE .../impersonation`.
- Impersonation : jeton signé de courte durée, `actAs` + `realUser`, interdiction d'actions destructrices.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Performance | Journal p95 < 1 s |
| Sécurité | MFA requis, session impersonation ≤ 15 min, audit 100 %, RGPD |
| Accessibilité | WCAG 2.2 AA |
| Mobile | Journal lisible ≥ 360px |

## 🧪 Plan de tests

- [ ] Unitaires : filtres audit + cycle impersonation
- [ ] Sécurité : expiration jeton, restrictions d'écriture, double journalisation

## 📌 Notes
