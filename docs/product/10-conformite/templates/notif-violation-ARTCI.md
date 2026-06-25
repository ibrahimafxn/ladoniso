---
id: TEMPLATE-NOTIF-ARTCI
titre: Template de notification de violation de données à l'ARTCI
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 33, Loi 2013-450 CI]
owner: DPO
audience: usage incident (à compléter par DPO + RSSI au moment des faits)
délai_légal: 72h après prise de conscience
---

# 📨 Template — Notification violation de données à l'ARTCI

> Document à compléter et envoyer à l'ARTCI dans un délai maximal de **72 heures** après la prise de conscience de la violation (RGPD art. 33 + Loi 2013-450).

## Mode d'emploi

1. Le **DPO** confirme la violation avec le **RSSI** (qualification < 4h).
2. Compléter ce document avec les informations connues à l'instant T.
3. Faire valider par le **Sponsor** (information, pas blocage).
4. Envoyer à l'ARTCI par voie officielle (email + courrier recommandé selon procédure ARTCI en vigueur).
5. Documenter dans le **journal incidents** : `docs/product/10-conformite/incidents/YYYY-MM-DD-violation-XXX.md` (à créer).
6. Si toutes les informations ne sont pas disponibles dans les 72h → envoyer une notification **initiale** + compléter par des **notifications complémentaires** au fil de l'enquête.

---

## Notification — entête

**À l'attention de** : Autorité de Régulation des Télécommunications de Côte d'Ivoire (ARTCI) — Service Protection des Données
**Objet** : Notification de violation de données personnelles — Donisô — Incident `INC-YYYY-NNN`
**Date d'envoi** : `JJ/MM/YYYY`
**Heure d'envoi** : `HH:MM`
**Délai depuis prise de conscience** : `XX heures` (≤ 72h)

---

## 1. Identification du responsable de traitement

- **Responsable de traitement** : Ministère de l'Éducation Nationale, de l'Enseignement Technique et de la Formation Professionnelle (MENET-FP) — Cabinet, Côte d'Ivoire
- **Sous-traitant (RGPD art. 28)** : Donisô / Adama Systems
- **Numéro de récépissé ARTCI** : `[À compléter post-récépissé 2026-10-31]`

## 2. Identification de la personne déclarante

- **Nom** : `[Nom du DPO]`
- **Fonction** : Délégué à la Protection des Données — Donisô
- **Email** : `dpo@doniso.ci`
- **Téléphone** : `[Numéro DPO]`

## 3. Description de la violation

### 3.1 Date(s) de la violation
- **Date de survenance** : `JJ/MM/YYYY HH:MM` (si connue) ou *en cours d'investigation*
- **Date de prise de conscience par le RT/ST** : `JJ/MM/YYYY HH:MM`
- **Durée estimée** : `XX heures / jours`

### 3.2 Nature de la violation
*Cocher / préciser :*
- [ ] Violation de **confidentialité** (accès non autorisé / divulgation)
- [ ] Violation d'**intégrité** (altération non autorisée)
- [ ] Violation de **disponibilité** (perte ou indisponibilité)
- [ ] Combinée

### 3.3 Description factuelle
*Description chronologique des faits, en termes neutres et factuels (sans extrapolation). À compléter par le RSSI sur la base des logs et investigations.*

```
[À compléter — exemple]
Le JJ/MM à HH:MM, le SIEM a détecté une activité anormale sur le compte utilisateur U-XXX
de rôle DIRECTEUR. Investigation immédiate (cf. journal d'incident INC-YYYY-NNN).
Confirmation par l'équipe RSSI à HH:MM que le compte a été compromis suite à phishing
externe. Le compte a été désactivé à HH:MM. Investigation toujours en cours pour
déterminer l'étendue précise des accès.
```

### 3.4 Cause(s) probable(s) ou avérée(s)
*Cocher / préciser :*
- [ ] Compromission de compte (phishing, vol identifiants…)
- [ ] Faille technique (CVE, mauvaise configuration…)
- [ ] Erreur humaine interne
- [ ] Acte malveillant interne
- [ ] Acte malveillant externe (intrusion ciblée)
- [ ] Perte / vol de support
- [ ] Catastrophe (incendie, inondation…)
- [ ] Autre : `…`

### 3.5 Sources de la violation
*Sources d'information sur la violation :*
- Système de détection (SIEM, IDS, monitoring)
- Signalement utilisateur
- Signalement tiers (chercheur en sécurité)
- Découverte fortuite
- Autre : …

## 4. Catégories et nombre de personnes concernées

### 4.1 Catégories de personnes
*Cocher :*
- [ ] Élèves mineurs (< 18 ans)
- [ ] Parents / responsables légaux
- [ ] Enseignants / personnel école
- [ ] Personnel ministériel (DREN, IEPP, DGPE, etc.)
- [ ] Autres : …

### 4.2 Nombre estimé
- **Personnes concernées** : `[nombre]` (au mieux de la connaissance à l'instant T)
- **Si inconnu** : ordre de grandeur (centaines / milliers / dizaines de milliers)

### 4.3 Catégories d'écoles / périmètre géographique
- Écoles touchées : `[liste ou nombre]`
- DREN : `[liste]`
- Périmètre national / régional / local : `…`

## 5. Catégories et nombre de données concernées

### 5.1 Catégories de données personnelles
*Cocher tous les types touchés :*
- [ ] **Identité** (nom, prénom, date naissance, matricule)
- [ ] **Contact** (adresse, email, téléphone)
- [ ] **Scolarité** (notes, présences, compétences, bulletins)
- [ ] **Connexion** (identifiants, mots de passe hashés, logs)
- [ ] **Photos** (images d'enfants)
- [ ] **Santé (catégorie particulière art. 9)** (PAI, allergies, traitement)
- [ ] **Autres données sensibles** : …

### 5.2 Volume de données
- Nombre de fichiers / enregistrements concernés : `[nombre]`
- Volume estimé : `[X Mo / Go]`

### 5.3 Niveau d'identification
- [ ] Données nominatives directement identifiantes
- [ ] Données pseudonymisées
- [ ] Données anonymisées

## 6. Conséquences possibles / avérées pour les personnes concernées

*Évaluation des risques par le DPO. Voir grille AIPD :*

| Conséquence | Probabilité | Gravité |
|------------|-------------|---------|
| Atteinte vie privée | … | … |
| Stigmatisation enfant | … | … |
| Discrimination | … | … |
| Préjudice psychologique | … | … |
| Risque physique (rapt, harcèlement) | … | … |
| Préjudice financier | … | … |
| Vol d'identité | … | … |
| Préjudice réputationnel | … | … |

**Risque global pour les personnes** : ☐ Faible ☐ Moyen ☐ **Élevé** (→ notification personnes obligatoire art. 34)

## 7. Mesures prises ou envisagées

### 7.1 Mesures immédiates (confinement)
- [ ] Désactivation compte(s) compromis
- [ ] Isolation système touché
- [ ] Rotation secrets / clés
- [ ] Bloquage IP origine
- [ ] Autre : …

### 7.2 Mesures d'investigation
- [ ] Analyse forensique des logs
- [ ] Examen impact réel sur les données
- [ ] Identification de la chaîne d'événements
- [ ] Périmètre exact des accès non autorisés

### 7.3 Mesures correctives
- [ ] Patch faille technique
- [ ] Renforcement authentification (MFA obligatoire, etc.)
- [ ] Mise à jour formations sécurité
- [ ] Modification politique (PSSI)
- [ ] Autre : …

### 7.4 Mesures de notification
- [ ] Notification ARTCI (présent document — < 72h)
- [ ] Notification personnes concernées (si risque élevé — art. 34)
- [ ] Information interne équipe
- [ ] Information Sponsor
- [ ] Information IEPP / DREN concernés
- [ ] Communication publique si nécessaire (à coordonner Sponsor)

## 8. Documents joints

- [ ] Journal d'incident détaillé `INC-YYYY-NNN`
- [ ] Extraits de logs pertinents (avec préservation chaîne de preuve)
- [ ] Rapport préliminaire investigation RSSI
- [ ] Toute autre pièce probante

## 9. Engagements de suivi

Le DPO s'engage à :
- Tenir l'ARTCI informée de l'avancement de l'investigation (notifications complémentaires).
- Fournir un rapport définitif après clôture incident.
- Mettre en œuvre les mesures correctives dans les délais convenus.
- Coopérer avec l'ARTCI pour toute investigation complémentaire.

## 10. Signatures

| Rôle | Nom | Date | Signature |
|------|-----|------|----------|
| DPO | … | … | … |
| RSSI (visa) | … | … | … |
| Représentant légal RT/ST (Sponsor visa) | … | … | … |

---

## Annexes

### Annexe A — Chronologie détaillée
*(à compléter par RSSI/DPO)*

| Heure | Événement | Action prise | Acteur |
|-------|----------|-------------|--------|
| … | … | … | … |

### Annexe B — Plan d'action post-incident
*(actions correctives avec échéances et owners)*

| # | Action | Owner | Échéance | Statut |
|---|--------|-------|----------|--------|
| 1 | … | … | … | … |
| 2 | … | … | … | … |

### Annexe C — Information personnes concernées (si risque élevé)
*Voir template séparé* : [notif-personnes-RGPD.md](notif-personnes-RGPD.md)

---

## Liens

- [RGPD §10 (violation)](../RGPD.md)
- [ARTCI](../ARTCI.md)
- [POLITIQUE_SECURITE (procédure incident)](../POLITIQUE_SECURITE.md)
- [RUNBOOK §3.9 cyber-incident](../../11-deploiement-exploitation/RUNBOOK.md)
- [PIA_AIPD](../PIA_AIPD.md)
