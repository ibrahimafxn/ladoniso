---
id: ACCOMPAGNEMENT
titre: Accompagnement utilisateurs Donisô
version: 1.0
date: 2026-05-28
owner: PO + Responsable accompagnement
référentiel: ADKAR (Reinforcement)
---

# 🤝 Accompagnement utilisateurs (post-déploiement)

## 1. Mission

Garantir l'**ancrage durable** des usages Donisô au-delà du moment du lancement, par un dispositif d'accompagnement continu adapté à chaque public.

## 2. Principes

- **Proximité** : être physiquement présent les premières semaines.
- **Patience** : pas de pression sur les utilisateurs (transition).
- **Outils** : self-service abondants pour autonomie.
- **Référents** : capillarité humaine dans chaque école.
- **Itération** : ajuster selon retours.
- **Reconnaissance** : valoriser les utilisateurs actifs.

## 3. Dispositif

### 3.1 Support utilisateurs (helpdesk)

| Niveau | Rôle | Cible | Délai |
|--------|------|-------|-------|
| **N0** | Référent école | Question simple école | < 1h |
| **N1** | Helpdesk Donisô | Question, bug simple | < 24h |
| **N2** | Helpdesk avancé | Diagnostic, escalade | < 48h |
| **N3** | Dev + OPS | Bug profond, incident | selon SLA |

### 3.2 Canaux de support

| Canal | Utilité | Audience |
|-------|---------|---------|
| Email | `support@doniso.ci` | Tous |
| Téléphone | Numéro vert (h. ouvrées) | Direction, enseignants |
| WhatsApp Business | Conversation rapide | Parents (langue vernaculaire possible) |
| Chat in-app | Aide contextuelle | Tous |
| Formulaire bug | Dans l'app + portail | Tous |
| Visite sur site | Premières semaines | École pilote |

### 3.3 Self-service

- **FAQ** : ≥ 50 questions répondues (à enrichir au fil)
- **Tutoriels vidéo** : ~20 vidéos courtes (1-3 min)
- **Guide papier** : 4 versions (Directeur, Enseignant, ATSEM, Parent)
- **Bulles d'aide in-app** : contextuelles, accessibles via "?"
- **Storybook démo** : pour formateurs

## 4. Calendrier d'accompagnement (école pilote)

### Semaine 1 (J+0 à J+7)
- Permanence sur site (1 personne)
- Astreinte renforcée 7j/7
- Brief quotidien directeur

### Semaine 2-4 (J+7 à J+30)
- Visite 2× / semaine sur site
- Helpdesk renforcé
- Brief hebdo directeur

### Mois 2-3 (J+30 à J+90)
- Visite mensuelle
- Helpdesk standard
- Retours d'expérience structurés

### Régime permanent (J+90+)
- Helpdesk standard
- Visite trimestrielle ou à la demande
- Webinaires trimestriels par persona

## 5. Référents école

### 5.1 Rôle référent
- Premier niveau de support (N0)
- Animation usages (rappels, conseils)
- Remontée de besoins et bugs
- Ambassadeur

### 5.2 Sélection
- Volontariat
- Formation approfondie (8h vs 3h standard enseignant)
- 1 référent par école (cible)

### 5.3 Reconnaissance
- Attestation officielle
- Mention dans bilan annuel
- Possibilité de devenir formateur ambassadeur (R2.0)
- Réunion trimestrielle nationale référents

## 6. Animation continue

### 6.1 Newsletter mensuelle
- Nouveautés produit
- Témoignages utilisateurs
- Astuces du mois
- Statistiques de la communauté
- FAQ enrichie

### 6.2 Webinaires trimestriels
- 1h par persona
- Démo + Q&R
- Replay disponible

### 6.3 Évènements annuels
- **Journée Donisô** : rencontre utilisateurs, partage bonnes pratiques
- **Award école Donisô de l'année** : reconnaissance

### 6.4 Communauté
- WhatsApp groupes par école (modérés)
- Forum public (à terme)
- Page Facebook officielle

## 7. Mesure de l'accompagnement

| KPI | Cible R1.0 |
|-----|-----------|
| Volume tickets support / utilisateur / mois | < 0,1 |
| Délai 1ère réponse | < 24h ouvré |
| Délai résolution moyen | < 1 semaine |
| Satisfaction support (CSAT) | ≥ 4/5 |
| Taux de référents formés | 1 / école |
| Taux d'engagement référents (actions/mois) | ≥ 5 |
| Taux d'ouverture newsletter | ≥ 30% |
| Participation webinaires | ≥ 30% inscrits actifs |

## 8. Boucle d'amélioration continue

```
Retours utilisateurs (support, surveys, focus groups)
       │
       ▼
Analyse & priorisation (PO)
       │
       ▼
Ajustements (UX, content, fonctionnalités, formation)
       │
       ▼
Déploiement (release ou mise à jour comm)
       │
       ▼
Mesure de l'impact (KPI)
       │
       ▼
Communication retour aux utilisateurs ("vous nous avez dit, nous avons fait")
```

## 9. Cas particuliers

### 9.1 Parents illettrés
- Audio messages
- SMS simples
- Référent quartier (parent ambassadeur)
- Aide direction école au besoin

### 9.2 Parents sans smartphone
- SMS basique (présences, alertes)
- Demande auprès de la direction école (papier)
- Pas d'exclusion : accès garanti

### 9.3 Conflits parent-école
- Médiation par direction
- Donisô = outil neutre, traces consultables
- Pas de communication directe parent-enseignant sans cadre direction

### 9.4 Problèmes réseau persistants
- Activation mode offline renforcé
- Accompagnement technique (point d'accès WiFi école)
- Communication réaliste (pas d'irréalisme)

## 10. Documents associés

### Outils opérationnels
- `templates/email-support.md` (à créer)
- `templates/whatsapp-parent.md` (à créer)
- `templates/visite-suivi.md` (à créer)
- `templates/satisfaction-survey.md` (à créer)

### Mesures
- Tableau KPI accompagnement (Notion / Sheets)
- Journal des visites terrain
- Verbatim utilisateurs

## 11. Budget accompagnement (pilote)

| Poste | Estimation pilote |
|-------|-------------------|
| 1 personne accompagnement (ETP) | 3 mois × 1 ETP = 0,25 ETP an |
| Déplacements Yamoussoukro | 12 visites × coût |
| Hotline mensuelle | abonnement opérateur |
| Production contenus | … |

(À chiffrer avec Sponsor)

## Liens

- [PLAN_FORMATION](PLAN_FORMATION.md)
- [PLAN_COMMUNICATION_UTILISATEURS](PLAN_COMMUNICATION_UTILISATEURS.md)
- [PLAN_DEPLOIEMENT_PILOTE](PLAN_DEPLOIEMENT_PILOTE.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [KPI_PRODUIT](../09-kpi-pilotage/KPI_PRODUIT.md)
