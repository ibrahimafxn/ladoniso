---
id: QA-RECETTE
titre: Cahier de recette fonctionnelle Donisô
version: 1.0
date: 2026-05-28
référentiel: NF Z 67-150 (recette logicielle adaptée)
owner: PO
validation: Sponsor + Direction école pilote
---

# 🧾 Cahier de recette fonctionnelle

## 1. Objet

Vérifier que le logiciel **Donisô R1.0** satisfait l'expression du besoin documentée dans :
- [Cahier des charges](../02-expression-besoin/CAHIER_DES_CHARGES.md)
- [Exigences non-fonctionnelles](../02-expression-besoin/EXIGENCES_NON_FONCTIONNELLES.md)
- [Backlog épics/stories](../04-backlog/INDEX.md)

## 2. Conditions préalables de recette

| # | Condition | Statut |
|---|-----------|--------|
| 1 | Build R1.0 déployé en environnement de recette | ⚪ |
| 2 | Données de test seedées (3 écoles, 50 élèves, 10 enseignants, 30 parents) | ⚪ |
| 3 | Documentation utilisateur disponible | ⚪ |
| 4 | Plan de tests internes 100% pass P1 | ⚪ |
| 5 | Bugs P1 ouverts = 0 | ⚪ |
| 6 | Présence : PO + QA + 2 utilisateurs métier minimum | ⚪ |

## 3. Périmètre fonctionnel à recetter

### 3.1 Modules core
- [ ] Authentification & MFA (F2)
- [ ] Gestion utilisateurs & rôles (F2)
- [ ] Multi-tenant strict (F1, F17)
- [ ] Gestion écoles & classes (F3)

### 3.2 Modules métier
- [ ] Présences QR + manuel + alertes (F4)
- [ ] Carnet de compétences (F5)
- [ ] Journal de vie (F6)
- [ ] Messagerie (F7)
- [ ] Agenda (F8)
- [ ] Cantine (F9)
- [ ] Bulletins (F10)

### 3.3 Modules institutionnels
- [ ] Tableau de bord ministère/DREN/IEPP (F11)
- [ ] API SIGE (F12)
- [ ] Exports normalisés (F13)

### 3.4 Modules transverses
- [ ] Mobile PWA + offline (F15)
- [ ] Notifications (push, SMS, e-mail) (F14)
- [ ] IA / alertes anomalies (F16)

## 4. Procès-verbaux de recette

### 4.1 Format

Chaque session de recette produit un PV signé contenant :
- Date, lieu, participants
- Modules testés
- Cas testés (TC-XXX)
- Anomalies relevées (sévérité)
- Décision : ✅ Recetté / ⚠️ Recetté avec réserves / ❌ Refusé

### 4.2 Sévérité des anomalies

| Sévérité | Critère | Impact recette |
|---------|---------|----------------|
| **S1 - Bloquant** | Empêche usage critique | Refus recette |
| **S2 - Majeur** | Contournement possible | Réserves |
| **S3 - Mineur** | Esthétique / confort | Listé, n'empêche pas |
| **S4 - Suggestion** | Évolution | Backlog évolution |

### 4.3 Modèle de PV

```markdown
# PV de recette — Module X — YYYY-MM-DD

## Participants
- PO : Ibrahima Coulibaly
- QA : …
- Métier : Mme/M. … (école pilote)

## Périmètre testé
- TC-XX-01 à TC-XX-NN

## Résultats
| TC | Résultat | Anomalie | Sévérité |
|----|----------|----------|----------|
| TC-XX-01 | ✅ | — | — |
| TC-XX-02 | ⚠️ | BUG-001 wording confus | S3 |

## Décision
☑ Recetté avec réserves S3 (à corriger sous 2 sprints)

## Signatures
- PO : … (date)
- Sponsor : … (date)
- Métier : … (date)
```

## 5. Phases de recette planifiées

| Phase | Période | Audience | Objectif |
|-------|---------|----------|---------|
| **Recette interne PO** | 2026-07-15 → 07-30 | PO + QA | Vérifier conformité backlog |
| **Recette technique** | 2026-08-01 → 08-15 | OPS + Sécu | Vérifier NFR (perf, sécu, dispo) |
| **Recette pilote** | 2026-09-01 → 10-31 | École pilote (Yamoussoukro) | Vérifier usage réel terrain |
| **Recette ARTCI** | 2026-10-01 → 10-31 | DPO + ARTCI | Vérifier conformité données perso |
| **Recette ministère** | 2026-11-01 → 11-30 | MENET-FP + DGPE + DISI | Vérifier interopérabilité SIGE |
| **Bon pour Production** | 2026-12-01 | Sponsor | Décision de mise en production |

## 6. Critères de recette (Acceptance criteria globaux)

### 6.1 Critères fonctionnels
- [ ] 100% cas de tests P1 passés
- [ ] ≥ 95% cas de tests P2 passés
- [ ] Tous les épics du backlog R1.0 livrés

### 6.2 Critères non-fonctionnels
- [ ] Latence p95 API < 500ms (charge 100 RPS)
- [ ] Disponibilité ≥ 99,5% sur 30 jours préprod
- [ ] Audit Lighthouse a11y ≥ 90 sur 5 pages clés
- [ ] Audit sécu : 0 vulnérabilité critique
- [ ] Backup/restore < RTO 4h validé en exercice

### 6.3 Critères conformité
- [ ] Récépissé ARTCI obtenu
- [ ] AIPD validée par DPO
- [ ] Mentions légales conformes loi 2013-450
- [ ] CGU/CGV publiées

### 6.4 Critères documentation
- [ ] Manuel utilisateur publié (parent, enseignant, directeur, admin)
- [ ] Documentation technique livrée (architecture, exploitation, runbook)
- [ ] Vidéos onboarding disponibles
- [ ] FAQ pilote rédigée

## 7. Gestion des réserves

Toute réserve formulée à la recette :
- Est tracée avec ID `RES-NNN`
- A un owner et une échéance
- Bloque ou non la mise en production selon sa sévérité
- Est revue mensuellement par le COPIL jusqu'à clôture

## 8. Validation finale

| Rôle | Nom | Statut | Date | Signature |
|------|-----|--------|------|----------|
| PO | I. Coulibaly | ⚪ | … | … |
| Sponsor | … | ⚪ | … | … |
| Directeur école pilote | … | ⚪ | … | … |
| DPO | … | ⚪ | … | … |
| Représentant DGPE | … | ⚪ | … | … |
| RSSI | … | ⚪ | … | … |

## 9. Liens

- [PLAN_TESTS](PLAN_TESTS.md)
- [STRATEGIE_TESTS](STRATEGIE_TESTS.md)
- [CAS_DE_TESTS](CAS_DE_TESTS.md)
- [Cahier des charges](../02-expression-besoin/CAHIER_DES_CHARGES.md)
- [ARTCI](../10-conformite/ARTCI.md)
