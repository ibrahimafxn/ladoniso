---
id: DEPLOY-PILOTE
titre: Plan de déploiement pilote (école Yamoussoukro)
version: 1.0
date: 2026-05-28
owner: PO + Sponsor + Responsable terrain
référentiel: ADKAR + Kotter (8-step change)
---

# 🚦 Plan de déploiement pilote — École Yamoussoukro

## 1. Objectifs

- Valider la valeur de Donisô en condition réelle.
- Mesurer l'impact sur les KPI métier ([KPI_METIER](../09-kpi-pilotage/KPI_METIER.md)).
- Identifier les ajustements nécessaires avant extension.
- Construire des références (cas d'usage, témoignages).
- Préparer l'extension R1.5 (3 écoles) puis R2.0 (10 DREN).

## 2. Critères de choix école pilote

| Critère | Choix retenu |
|--------|--------------|
| Localisation | Yamoussoukro (capitale politique, accès facile) |
| Cycle | École primaire complète (CP1 à CM2) |
| Taille | ~400 élèves (signifiant sans être pilote massif) |
| Profil parents | Mixte (urbain + rural périphérique) |
| Engagement direction | Direction motivée, identifiée |
| Validation MENET-FP | Recommandation officielle |
| Connectivité | 4G correcte + WiFi école |
| Ouverture à l'innovation | Antécédent positif numérique |

## 3. Périmètre pilote

### 3.1 Fonctionnalités activées (R1.0)
- ✅ Authentification + MFA
- ✅ Multi-tenant + RBAC
- ✅ Présences (QR + manuel + alertes)
- ✅ Carnet de compétences
- ✅ Journal de vie + consentement image
- ✅ Messagerie
- ✅ Agenda
- ✅ Notifications (push + SMS)
- ✅ Mobile PWA
- ✅ Tableau de bord direction
- ⚠️ Cantine (option, si école a cantine)
- ⚠️ Bulletins (en validation DECO — peut être activé à mi-pilote)
- ❌ IA / Alertes avancées (R1.5)
- ❌ Paiements Mobile Money (R1.5)
- ❌ API SIGE (en parallèle, pas activée pour le pilote)

### 3.2 Périmètre utilisateurs
- 1 directeur + 1 adjoint
- ~25 enseignants
- ~5 ATSEM (si maternelle attachée)
- ~400 élèves
- ~400 familles (1 parent référent minimum par famille)

## 4. Phases du pilote (modèle Kotter 8 steps)

### Étape 1 — Créer l'urgence (mars-juin 2026)
- Présenter au MENET les enjeux numériques scolaires.
- Cas concrets : statistiques scolaires obsolètes, parents déconnectés.

### Étape 2 — Constituer coalition (juillet 2026)
- Sponsor MENET-FP
- DREN Yamoussoukro
- IEPP Yamoussoukro
- Direction école pilote

### Étape 3 — Vision claire (août 2026)
- Diffuser [VISION_PRODUIT](../01-vision-strategie/VISION_PRODUIT.md) à l'équipe école.
- Réunion COPIL d'orientation.

### Étape 4 — Communication (août 2026)
- Voir [PLAN_COMMUNICATION_UTILISATEURS](PLAN_COMMUNICATION_UTILISATEURS.md).

### Étape 5 — Outiller (août-sept 2026)
- Formation (voir [PLAN_FORMATION](PLAN_FORMATION.md))
- Mise en main produit
- Données seed initiales (élèves, classes, enseignants)
- Référent école identifié

### Étape 6 — Victoires rapides (sept 2026)
- 1er appel QR fait avec succès (J+1)
- 1ère publication journal de vie lue par >70% parents (semaine 1)
- 1ère alerte parent envoyée et acquittée (semaine 1)
- Témoignage parent positif (semaine 2)

### Étape 7 — Renforcer (oct-dec 2026)
- Itérations rapides sur retours
- Mesure de l'impact KPI
- Communication interne et externe sur succès
- Préparation extension R1.5

### Étape 8 — Ancrer (2027+)
- Inscription dans le projet d'école (annuel)
- Ambassadeurs école
- Mention dans projet régional DREN

## 5. Calendrier opérationnel

```mermaid
gantt
    title Pilote Yamoussoukro
    dateFormat YYYY-MM-DD
    section Préparation
    Validation MENET            :done,    p1, 2026-06-01, 2w
    Identification école        :done,    p2, after p1, 2w
    Engagement direction        :         p3, after p2, 2w
    Configuration tenant école  :         p4, 2026-07-15, 2w
    Seeds initiales             :         p5, after p4, 1w
    section Formation
    Direction (4h)              :         f1, 2026-08-15, 1d
    Enseignants (3h × 2)        :         f2, 2026-08-20, 3d
    ATSEM (2h)                  :         f3, after f2, 1d
    Parents (réunion)           :         f4, 2026-08-25, 1d
    Élèves                      :         f5, 2026-09-01, 3d
    section Lancement
    Go-live                     :crit,    g1, 2026-09-04, 1d
    Permanence sur site         :         g2, after g1, 3d
    Hyper-care                  :         g3, after g2, 14d
    section Suivi
    Bilan J+30                  :         s1, 2026-10-04, 1d
    Bilan J+60                  :         s2, 2026-11-04, 1d
    Bilan J+90                  :crit,    s3, 2026-12-04, 1d
    section Extension R1.5
    Sélection 3 écoles          :         e1, 2026-12-15, 3w
    Préparation                 :         e2, after e1, 4w
    Déploiement R1.5            :         e3, 2027-02-15, 2w
```

## 6. Référents

### 6.1 École
- **Référent technique** : enseignant volontaire formé en profondeur (8h)
- **Référent parents** : parent volontaire (ambassadeur)
- **Référent direction** : directeur ou adjoint

### 6.2 Donisô
- **Chef de projet pilote** : 1 personne dédiée
- **Formateur principal** : 1 personne (déplacements)
- **Support N1-N2** : 1 personne joignable
- **Lead Dev référent** : pour incidents techniques

## 7. Mesure du pilote

### 7.1 KPI d'adoption
| KPI | Cible J+30 | Cible J+90 |
|-----|-----------|-----------|
| % comptes parents activés | ≥ 50% | ≥ 80% |
| % parents utilisateurs hebdo | ≥ 30% | ≥ 70% |
| % enseignants saisissant appel quotidien | ≥ 70% | ≥ 95% |
| % publications JV / semaine / classe | ≥ 1 | ≥ 2 |
| SUS (System Usability Scale) | n/a | ≥ 70 |

### 7.2 KPI métier
Voir [KPI_METIER](../09-kpi-pilotage/KPI_METIER.md). Mesure :
- T0 (baseline pré-Donisô) : absentéisme, communication parent-école
- T+90 : delta mesuré

### 7.3 Tickets support
- Volume / semaine
- Catégorie (bug / question / demande)
- Temps de résolution

### 7.4 Retours qualitatifs
- Entretiens directeur (J+30, J+60, J+90)
- Focus groups enseignants (J+30, J+90)
- Verbatim parents (collectés via app)

## 8. Critères de succès pilote (Go / No-Go R1.5)

### 8.1 Critères GO (extension R1.5)
- [ ] Adoption parents ≥ 70% à J+90
- [ ] Adoption enseignants ≥ 95% saisie quotidienne
- [ ] SUS ≥ 70
- [ ] Aucun incident sécurité majeur
- [ ] Tableau de bord direction utilisé hebdo
- [ ] Validation officielle MENET-FP

### 8.2 Critères NO-GO
- Adoption < 50% parents → revoir UX et communication
- Incidents sécu critiques → bloquer extension
- Incompatibilité majeure DECO/SIGE → ajuster avant extension

### 8.3 Critères CONDITIONNELS
- Adoption 50-70% → analyse avant extension
- SUS 60-70 → améliorations UX prioritaires

## 9. Bilan & itération

### 9.1 Bilan J+90 (livrables)
- Rapport quantitatif (KPI, adoption, satisfaction)
- Rapport qualitatif (verbatim, focus groups)
- Liste des ajustements prioritaires
- Décision GO / NO-GO / CONDITIONNEL pour R1.5

### 9.2 Rapport public
- Communiqué résultats (validé Sponsor)
- Publication portail Donisô
- Note d'information MENET
- Présentation conférence Education

## 10. Risques pilote

| Risque | P × I | Mitigation |
|--------|-------|-----------|
| Réticence enseignants (charge perçue) | 3 × 4 | Formation + référent + gain démontré |
| Faible adoption parents (illettrisme, smartphone) | 4 × 4 | SMS audio + référent quartier + WhatsApp |
| Incident technique majeur | 2 × 5 | Hyper-care + astreinte renforcée |
| Coupures électricité / réseau | 3 × 3 | Mode offline + sync |
| Politisation du projet | 2 × 4 | Communication maîtrisée + Sponsor en first |
| Bug bloquant à la rentrée | 2 × 5 | Code freeze + tests recette + hotfix prêt |

## 11. Communication crise pilote

- **Sponsor** : alerté immédiat (incident, presse négative)
- **Directeur école** : ligne directe avec PO
- **Parents** : SMS d'information + permanence direction
- **DREN / IEPP** : informés
- **Médias** : porte-parole Sponsor

## Liens

- [PLAN_FORMATION](PLAN_FORMATION.md)
- [PLAN_COMMUNICATION_UTILISATEURS](PLAN_COMMUNICATION_UTILISATEURS.md)
- [ACCOMPAGNEMENT_UTILISATEURS](ACCOMPAGNEMENT_UTILISATEURS.md)
- [KPI_METIER](../09-kpi-pilotage/KPI_METIER.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
- [PLAN_DEPLOIEMENT](../11-deploiement-exploitation/PLAN_DEPLOIEMENT.md)
- [ROADMAP_2026](../05-roadmap/ROADMAP_2026.md)
