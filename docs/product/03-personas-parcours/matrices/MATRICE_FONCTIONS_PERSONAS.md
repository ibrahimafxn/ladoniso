---
id: MATRICE-FP
titre: Matrice Fonctions × Personas
version: 1.0
date: 2026-05-28
owner: PO
---

# 🧮 Matrice Fonctions × Personas

> Cette matrice croise les **modules fonctionnels (F1-F17)** du [Cahier des charges](../../02-expression-besoin/CAHIER_DES_CHARGES.md) avec les **personas (P1-P8)**. Elle indique qui utilise quoi, à quelle fréquence, et avec quel niveau de droits.

## Légende

- 🔴 **Critique** : usage central, persona dépend de cette fonction
- 🟢 **Régulier** : usage régulier (hebdo+)
- 🟡 **Occasionnel** : usage ponctuel (mensuel/trim.)
- ⚪ **Marginal** : usage rare ou consultation seule
- — : n'utilise pas

## Personas

| Code | Persona | Cible |
|------|---------|-------|
| P1 | Parent (Aminata) | Suivi enfant |
| P2 | Enseignant (Kouamé) | Pédagogie quotidienne |
| P3 | Directeur (Adama) | Pilotage école |
| P4 | ATSEM (Fatou) | Maternelle |
| P5 | Élève >13 (Yann) | Suivi personnel |
| P6 | IEPP/DREN (Mamadou) | Pilotage circo/région |
| P7 | Ministère (Cabinet) | Pilotage national |
| P8 | DISI | Infra/sécu |

## Matrice principale

| Module fonctionnel | P1 Parent | P2 Ens. | P3 Dir. | P4 ATSEM | P5 Élève | P6 IEPP/DREN | P7 Min. | P8 DISI |
|--------------------|:---------:|:-------:|:-------:|:--------:|:--------:|:------------:|:-------:|:-------:|
| F1 Multi-tenant socle | — | ⚪ | ⚪ | ⚪ | ⚪ | ⚪ | ⚪ | 🔴 |
| F2 Authentification + RBAC | 🟢 | 🟢 | 🟢 | 🟢 | 🟢 | 🟢 | 🟢 | 🔴 |
| F3 Gestion école / classes | — | 🟡 | 🔴 | — | — | 🟡 | ⚪ | — |
| F4 Présences (QR + manuel + alertes) | 🔴 | 🔴 | 🟢 | 🟢 | 🟡 | 🟢 | 🟡 | — |
| F5 Carnet compétences | 🟢 | 🔴 | 🟢 | 🔴 | 🟢 | 🟡 | ⚪ | — |
| F6 Journal de vie | 🟢 | 🔴 | 🔴 (validation) | 🟢 | 🟡 | ⚪ | — | — |
| F7 Messagerie | 🟢 | 🔴 | 🔴 | 🟢 | 🟢 | 🟢 | ⚪ | — |
| F8 Agenda | 🟢 | 🟢 | 🟢 | 🟢 | 🟢 | 🟢 | ⚪ | — |
| F9 Cantine | 🟡 | 🟡 | 🟢 | 🔴 | 🟡 | ⚪ | — | — |
| F10 Bulletins | 🔴 | 🔴 | 🔴 (validation) | — | 🟢 | 🟡 | ⚪ | — |
| F11 Tableau de bord institutionnel | — | — | 🟢 | — | — | 🔴 | 🔴 | 🟡 |
| F12 API SIGE | — | — | ⚪ | — | — | 🟢 | 🔴 | 🟢 |
| F13 Exports normalisés | — | — | 🟢 | — | — | 🔴 | 🔴 | 🟡 |
| F14 Notifications | 🔴 | 🟢 | 🟢 | 🟢 | 🟢 | 🟡 | ⚪ | 🟡 |
| F15 Mobile / PWA | 🔴 | 🔴 | 🟢 | 🟢 | 🟢 | 🟡 | 🟡 | — |
| F16 IA / alertes intelligentes | ⚪ | 🟡 | 🟢 | — | — | 🔴 | 🟡 | — |
| F17 Sécurité & conformité | ⚪ | ⚪ | 🟢 | ⚪ | ⚪ | 🟢 | 🟢 | 🔴 |

## Synthèse par persona

### Parent (P1) — Module clés
- 🔴 Présences (recevoir alertes)
- 🔴 Bulletins (consulter)
- 🔴 Notifications (recevoir)
- 🔴 Mobile (utilisation quasi exclusive)
- 🟢 Journal de vie, carnet, messagerie, agenda

### Enseignant (P2) — Module clés
- 🔴 Présences (saisir appel)
- 🔴 Carnet compétences (évaluer)
- 🔴 Journal de vie (publier)
- 🔴 Messagerie (échanges parents)
- 🔴 Bulletins (saisir notes)
- 🔴 Mobile (appel mobile)

### Directeur (P3) — Module clés
- 🔴 Gestion école (admin)
- 🔴 Journal de vie (validation)
- 🔴 Messagerie (échanges + modération)
- 🔴 Bulletins (validation)
- 🟢 Tous les autres (vue d'ensemble)

### ATSEM (P4) — Module clés
- 🔴 Carnet compétences PEC (saisir)
- 🔴 Cantine (saisir repas, allergies)
- 🟢 Présences maternelle, journal, messagerie

### Élève >13 (P5) — Module clés
- 🟢 Bulletins (consulter)
- 🟢 Carnet (consulter)
- 🟢 Messagerie (cadre)
- 🟢 Mobile (utilisation)
- 🟡 Présences (consulter ses propres)

### IEPP / DREN (P6) — Module clés
- 🔴 Tableau de bord (pilotage)
- 🔴 Exports SIGE (DPS)
- 🔴 IA / alertes (anomalies)
- 🟢 Présences agrégées, écoles, messagerie

### Cabinet ministère (P7) — Module clés
- 🔴 Tableau de bord national (KPI temps réel)
- 🔴 API SIGE (interopérabilité)
- 🔴 Exports (rapports officiels)
- 🟢 Sécurité (validation conformité)

### DISI (P8) — Module clés
- 🔴 Multi-tenant socle (architecture)
- 🔴 Authentification (sécurité)
- 🔴 Sécurité globale (RSSI MENET)
- 🟢 KPI techniques, observabilité

## Implication pour la roadmap

| Phase | Modules critiques prioritaires | Personas servis prioritairement |
|-------|-------------------------------|----------------------------------|
| R1.0 (pilote) | F2 + F4 + F6 + F14 + F15 | P1 Parent + P2 Enseignant + P3 Directeur |
| R1.1 (corrections) | tous touchés par pilote | P1 + P2 + P3 |
| R1.5 (extension 3 écoles) | F5 + F10 + F8 + F9 | + P4 ATSEM |
| R2.0 (DREN) | F11 + F12 + F13 + F16 | + P6 IEPP/DREN + P7 Ministère |
| R3.0 (national) | tous à l'échelle | tous |

## Liens

- [INDEX personas](../INDEX.md)
- [Cahier des charges](../../02-expression-besoin/CAHIER_DES_CHARGES.md) — F1-F17
- [Backlog](../../04-backlog/INDEX.md) — 8 épics liés
- [ROADMAP_2026](../../05-roadmap/ROADMAP_2026.md)
- [KPI_PRODUIT](../../09-kpi-pilotage/KPI_PRODUIT.md) — KPI par persona
