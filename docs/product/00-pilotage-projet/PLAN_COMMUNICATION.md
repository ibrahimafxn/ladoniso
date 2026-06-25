---
id: COM-001
titre: Plan de communication projet
version: 1.0
date: 2026-05-27
---

# 📡 Plan de communication

> Définit qui communique quoi, à qui, quand, comment. Aligné sur la [Cartographie des parties prenantes](STAKEHOLDERS.md).

## 1. Matrice de communication

| Destinataire | Message | Émetteur | Fréquence | Canal | Format |
|--------------|---------|----------|-----------|-------|--------|
| **Sponsor MENET-FP** | Avancement stratégique, jalons, indicateurs, risques majeurs | CdP | Mensuel (COPIL) | Présentiel + email | Slide deck (10 pages max) + PV |
| **Sponsor MENET-FP** | Synthèse trimestrielle | CdP | Trimestriel | Email officiel | Note de 2-3 pages |
| **DISI** | Spécifications, état d'intégration SIGE | LD | Bi-mensuel | Atelier + email | Doc technique + démo |
| **ARTCI** | Déclaration, AIPD, mises à jour | DPO | Ponctuel (jalons) | Courrier officiel | Dossier formel |
| **COPROJ** | Risques, blocages, arbitrages | CdP | Bi-hebdo | Visio + Slack | Tableau de bord |
| **Équipe** | Sprint planning, daily, rétro | SM | Bi-hebdo / quotidien | Visio + Jira | Cérémonies Scrum |
| **Directions d'écoles pilotes** | Nouveautés, formations, retours | CdP | Mensuel | Email + visite trimestrielle | Newsletter + démos |
| **Enseignants pilotes** | Tutoriels, nouveautés fonctionnelles | PO | Bi-mensuel | In-app + WhatsApp | Mini-tutos vidéo / texte |
| **Parents pilotes** | Onboarding, FAQ, nouveautés | PO | À l'usage | In-app + email | Notifications + emails ciblés |
| **DREN/IEPP** | Démos régionales, dashboards | Sponsor délégué | Trimestriel | Présentiel | Démo + remise dashboard |
| **Équipe élargie projet** | Vision, jalons, succès | CdP | Mensuel | Slack #doniso-news | Récap activité |

## 2. Canaux de communication

| Canal | Usage | Responsable |
|-------|-------|-------------|
| **Email officiel** | Communications formelles, validations, jalons | CdP |
| **COPIL / COPROJ** | Décisions, arbitrages | CdP |
| **Slack / Teams** | Opérationnel quotidien | SM |
| **Jira** | Suivi backlog, tickets | PO |
| **Wiki (docs/product/)** | Référentiel documentaire | Tous |
| **In-app (notifications)** | Communication utilisateurs finaux | PO |
| **SMS** | Alertes critiques utilisateurs (rappels frais, absences) | PO |
| **WhatsApp groupes école** | Communication directrice ↔ enseignants pilotes | CdP |
| **Newsletter mensuelle** | Synthèse écoles pilotes | CdP |

## 3. Communications de crise

En cas d'incident critique (faille sécurité, indisponibilité majeure, fuite de données) :

1. **Détection** → notification immédiate au CdP + RSSI.
2. **Évaluation** (≤ 1h) → décision de communication.
3. **Communication interne** (≤ 2h) → équipe + sponsor.
4. **Communication externe** :
   - Utilisateurs concernés : email + in-app dans les 4h.
   - ARTCI (si fuite données personnelles) : notification dans les 72h (RGPD Art. 33).
   - Sponsor MENET-FP : note immédiate.
5. **Post-mortem** dans les 7 jours, publication interne, REX en rétrospective.

## 4. Templates

### 4.1 Note COPIL (template)

```
# COPIL Doniso — [Date]

## 1. Avancement global
- Sprint en cours : Sx (J / Total)
- Vélocité : x SP / sprint
- % de la roadmap V1 : x%

## 2. Jalons atteints depuis dernier COPIL
- ✅ ...
- ✅ ...

## 3. Jalons à venir
- 🎯 ... (date)

## 4. Indicateurs clés
- Adoption pilote : x écoles
- SLO disponibilité : x%
- Tickets ouverts : x
- Risques 🔴 : x

## 5. Décisions à arbitrer
- ...

## 6. Annexes
- Burn-up / Burn-down
- Registre des risques (extrait)
```

### 4.2 Newsletter écoles (template)

```
# 📬 Newsletter Doniso — [Mois]

## Nouveautés du mois
- ✨ ...

## Astuces & bonnes pratiques
- 💡 ...

## Le coin formation
- 📚 Lien tutoriel : ...

## Prochains événements
- 📅 Webinaire : ...

## Témoignage
> "..." — [Direction école X]

## Contact
support@doniso.ci
```
