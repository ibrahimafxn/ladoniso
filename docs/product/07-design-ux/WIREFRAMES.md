---
id: WIREFRAMES
titre: Index des wireframes & maquettes UX Donisô
version: 1.0
date: 2026-05-29
owner: UX Lead + PO
référentiels: [DESIGN_PRINCIPLES, DESIGN_SYSTEM, ACCESSIBILITE_WCAG]
---

# 🖼️ Wireframes & maquettes Donisô

> Index centralisé des maquettes UX. Source de vérité : Figma (lien à intégrer).
> Snapshots PNG / PDF stockés dans `docs/product/07-design-ux/maquettes/` (à créer au fil).

## 1. Sources

| Source | Type | URL |
|--------|------|-----|
| **Figma master** | Maquettes interactives | `[à intégrer dès disponible]` |
| **Storybook** | Composants UI | `[à publier — URL interne]` |
| **Snapshots** | PNG / PDF gelés | `maquettes/` (ce dossier) |
| **Prototypes cliquables** | Figma prototypes | par persona |

## 2. Conventions de nommage

```
WF-<MODULE>-<PERSONA>-<ÉCRAN>.png
ex : WF-PR-ENS-appel-matinal.png
     WF-MOB-PARENT-alerte-absence.png
     WF-TB-MINISTRE-dashboard-national.png
```

| Code module | Signification |
|------------|---------------|
| AUTH | Authentification |
| MOB | Mobile parent |
| PR | Présences |
| JV | Journal de vie |
| CN | Carnet compétences |
| MSG | Messagerie |
| AG | Agenda |
| BULL | Bulletin |
| TB | Tableau de bord |
| ADM | Administration |
| SIGE | API SIGE |
| CFG | Configuration |

## 3. Maquettes par parcours utilisateur (UJ)

### 3.1 UJ-01 — Parent reçoit une alerte d'absence
*Persona : Aminata Koné (P1)*

| Écran | Fichier | Statut |
|-------|---------|--------|
| Notif push sur écran verrouillé | `WF-MOB-PARENT-notif-lockscreen.png` | ⚪ À produire |
| Écran d'alerte détaillée (deep link) | `WF-MOB-PARENT-alerte-detail.png` | ⚪ À produire |
| Formulaire justification | `WF-MOB-PARENT-justif-rapide.png` | ⚪ À produire |
| Composer message école (vocal possible) | `WF-MOB-PARENT-message-vocal.png` | ⚪ À produire |
| Confirmation école (accusé) | `WF-MOB-PARENT-accuse-ecole.png` | ⚪ À produire |

Référence : [UJ-01](../03-personas-parcours/parcours/UJ-01-parent-alerte-absence.md)

### 3.2 UJ-02 — Enseignant appel matinal
*Persona : Kouamé N'Dri (P2)*

| Écran | Fichier | Statut |
|-------|---------|--------|
| Ouverture session classe | `WF-PR-ENS-ouverture-session.png` | ⚪ À produire |
| Scan QR avec feedback | `WF-PR-ENS-scan-qr.png` | ⚪ À produire |
| Mode manuel + recherche élève | `WF-PR-ENS-recherche-manuel.png` | ⚪ À produire |
| Indicateur hors-ligne | `WF-PR-ENS-hors-ligne.png` | ⚪ À produire |
| Synthèse classe pré-validation | `WF-PR-ENS-synthese.png` | ⚪ À produire |
| Sync au retour réseau | `WF-PR-ENS-sync.png` | ⚪ À produire |

Référence : [UJ-02](../03-personas-parcours/parcours/UJ-02-enseignant-appel-matinal.md)

### 3.3 UJ-03 — Directeur pilote son école
*Persona : Adama Ouattara (P3)*

| Écran | Fichier | Statut |
|-------|---------|--------|
| Dashboard école (vue d'ensemble) | `WF-TB-DIR-dashboard-ecole.png` | ⚪ À produire |
| Vérif appels du jour | `WF-TB-DIR-appels-jour.png` | ⚪ À produire |
| Drill-down élève à risque | `WF-TB-DIR-drilldown-eleve.png` | ⚪ À produire |
| Liste JV à valider | `WF-JV-DIR-validation-liste.png` | ⚪ À produire |
| Validation/modération JV | `WF-JV-DIR-modere-pub.png` | ⚪ À produire |
| Export rapport mensuel | `WF-TB-DIR-export-mensuel.png` | ⚪ À produire |

Référence : [UJ-03](../03-personas-parcours/parcours/UJ-03-directeur-pilotage.md)

### 3.4 UJ-04 — IEPP consolide circonscription
*Persona : Mamadou Bamba (P6)*

| Écran | Fichier | Statut |
|-------|---------|--------|
| Carte circonscription (heatmap écoles) | `WF-TB-IEPP-carte.png` | ⚪ À produire |
| Liste écoles en retard | `WF-TB-IEPP-retards.png` | ⚪ À produire |
| Drill-down école | `WF-TB-IEPP-drilldown-ecole.png` | ⚪ À produire |
| Alertes IA + suggestions | `WF-TB-IEPP-alertes-ia.png` | ⚪ À produire |
| Génération rapport mensuel | `WF-TB-IEPP-rapport.png` | ⚪ À produire |

Référence : [UJ-04](../03-personas-parcours/parcours/UJ-04-iepp-pilotage-circonscription.md)

### 3.5 UJ-05 — Cabinet ministère
*Persona : Cabinet MENET-FP (P7)*

| Écran | Fichier | Statut |
|-------|---------|--------|
| Dashboard national | `WF-TB-MIN-dashboard-national.png` | ⚪ À produire |
| Carte CI (heatmap DREN) | `WF-TB-MIN-carte-CI.png` | ⚪ À produire |
| Drill-down DREN → IEPP → école | `WF-TB-MIN-drilldown.png` | ⚪ À produire |
| Comparaisons historiques | `WF-TB-MIN-compare-historique.png` | ⚪ À produire |
| Alertes nationales | `WF-TB-MIN-alertes.png` | ⚪ À produire |
| Export institutionnel | `WF-TB-MIN-export-rapport.png` | ⚪ À produire |

Référence : [UJ-05](../03-personas-parcours/parcours/UJ-05-ministre-suivi-temps-reel.md)

## 4. Maquettes transverses (à produire)

### 4.1 Authentification & onboarding
- `WF-AUTH-login-mobile.png` — Login mobile
- `WF-AUTH-login-desktop.png` — Login web direction/IEPP/ministère
- `WF-AUTH-mfa-totp.png` — Saisie code TOTP
- `WF-AUTH-mfa-setup.png` — Activation MFA (QR Code)
- `WF-AUTH-recovery-flow.png` — Récupération mot de passe
- `WF-AUTH-first-time.png` — Première connexion + onboarding
- `WF-AUTH-consent-data.png` — Consentement données (RGPD)

### 4.2 Mobile parent (PWA + future app)
- `WF-MOB-PARENT-home.png` — Accueil avec switcher enfant
- `WF-MOB-PARENT-presences-jour.png` — Vue présences du jour
- `WF-MOB-PARENT-carnet-enfant.png` — Carnet de compétences
- `WF-MOB-PARENT-journal-classe.png` — Journal de vie classe
- `WF-MOB-PARENT-bulletin-pdf.png` — Visualiseur bulletin PDF
- `WF-MOB-PARENT-messages-inbox.png` — Messagerie inbox
- `WF-MOB-PARENT-message-compose.png` — Composer message (texte + vocal)
- `WF-MOB-PARENT-agenda.png` — Agenda événements
- `WF-MOB-PARENT-parametres.png` — Préférences notifications
- `WF-MOB-PARENT-mes-donnees.png` — Espace "Mes données" (RGPD)
- `WF-MOB-PARENT-cantine.png` — Cantine + paiement Mobile Money

### 4.3 Mobile enseignant
- `WF-MOB-ENS-home.png` — Accueil enseignant
- `WF-MOB-ENS-appel.png` — Appel rapide (cf. UJ-02)
- `WF-MOB-ENS-publication-jv.png` — Publier au journal de vie
- `WF-MOB-ENS-evaluation-rapide.png` — Évaluer une compétence
- `WF-MOB-ENS-messagerie-classe.png` — Messages classe
- `WF-MOB-ENS-bulletin-saisie.png` — Saisie notes bulletin

### 4.4 Direction école (responsive)
- Voir UJ-03 + écrans transverses :
- `WF-CFG-DIR-comptes-utilisateurs.png` — Gestion comptes
- `WF-CFG-DIR-classes.png` — Gestion classes & enseignants
- `WF-CFG-DIR-parametres-ecole.png` — Paramètres école
- `WF-CFG-DIR-imports-csv.png` — Import comptes CSV

### 4.5 ATSEM (maternelle)
- `WF-CN-ATSEM-pec-saisie.png` — Saisie compétences PEC
- `WF-CN-ATSEM-observation.png` — Observation libre
- `WF-CFG-ATSEM-repas.png` — Suivi repas / sieste
- `WF-CFG-ATSEM-pai-acces.png` — Consultation PAI (santé) — accès strict

### 4.6 Modales / dialogues critiques
- `WF-DLG-consentement-image.png` — Consentement image (à chaque publication)
- `WF-DLG-confirmation-suppression.png` — Confirmation actions destructives
- `WF-DLG-erreur-reseau.png` — Erreur réseau (mode dégradé)
- `WF-DLG-suspension-compte.png` — Suspension compte (audit)

### 4.7 États système
- `WF-SYS-loading-skeleton.png` — Squelette de chargement
- `WF-SYS-empty-state.png` — État vide (pas de données)
- `WF-SYS-error-state.png` — État d'erreur
- `WF-SYS-offline.png` — Mode hors-ligne (bandeau)
- `WF-SYS-maintenance.png` — Page maintenance

## 5. Wireframes basse fidélité (low-fi)

> Phase exploratoire — croquis sur tableau blanc, photos archivées dans `maquettes/lowfi/`.

| Atelier | Date | Participants | Artefact |
|---------|------|--------------|---------|
| Atelier UX 1 — Parent flow | 2026-04-XX | PO + UX + 2 parents pilote | `maquettes/lowfi/atelier-01-parent.jpg` (à archiver) |
| Atelier UX 2 — Enseignant flow | 2026-04-XX | PO + UX + 2 enseignants pilote | idem |
| Atelier UX 3 — Direction | 2026-05-XX | PO + UX + Directeur Yamoussoukro | idem |

## 6. Maquettes haute fidélité (hi-fi)

> Production Figma. Validation PO + tests utilisateurs avant développement.

### 6.1 Process de validation
1. **Brief PO** (référence : US + persona + UJ)
2. **Sketches UX** + revue PO (J+2)
3. **Maquette Figma hi-fi** (J+5)
4. **Revue interne** (équipe + PO + UX)
5. **Test utilisateur** (5 participants minimum — Nielsen)
6. **Validation finale PO**
7. **Snapshot PNG/PDF** dans ce dossier + lien Figma

### 6.2 Test utilisateurs
- **Nb participants** : 5 par maquette critique (Nielsen)
- **Profil** : recruté chez personas cibles
- **Méthode** : observation + verbalisation (think-aloud)
- **Mesure** : SUS + taux de succès tâche + temps d'exécution
- **PV** : `maquettes/tests-utilisateurs/test-WF-XXX-YYYY-MM-DD.md`

## 7. Prototypes interactifs Figma

| Prototype | Persona | URL Figma | Statut |
|-----------|---------|-----------|--------|
| Onboarding parent | P1 | `[à publier]` | ⚪ |
| Appel matinal enseignant | P2 | `[à publier]` | ⚪ |
| Validation JV directeur | P3 | `[à publier]` | ⚪ |
| Dashboard IEPP | P6 | `[à publier]` | ⚪ |

## 8. Snapshots gelés (par release)

À chaque release majeure, gel d'un set de maquettes :
- `maquettes/R0.9/` — pré-prod
- `maquettes/R1.0/` — pilote
- `maquettes/R1.5/` — extension
- `maquettes/R2.0/` — DREN

## 9. Accessibilité des maquettes

Chaque maquette est validée contre la checklist :
- [ ] Contrastes ≥ WCAG AA (vérifié Figma plugin Stark)
- [ ] Taille tactile ≥ 44×44 px
- [ ] Hiérarchie typographique respectée
- [ ] États focus visibles
- [ ] Alternatives non-visuelles (alt text) documentées
- [ ] Texte ≤ 60 caractères / ligne

## 10. Backlog maquettes (priorité Vague 2)

### Sprint UX 1 (priorité absolue R1.0)
- WF-AUTH-login + MFA + first-time
- WF-MOB-PARENT-home + presences + carnet + bulletin
- WF-PR-ENS-appel (QR + manuel)
- WF-JV-ENS-publication + WF-JV-DIR-validation
- WF-DLG-consentement-image

### Sprint UX 2 (R1.0)
- WF-TB-DIR-dashboard + drill-down
- WF-MOB-PARENT-alerte (UJ-01 complet)
- WF-MOB-ENS-* (tous)
- WF-CFG-DIR-comptes + classes

### Sprint UX 3 (R1.5/R2.0)
- WF-TB-IEPP-* (carte + drilldown)
- WF-TB-MIN-* (national)
- WF-CN-ATSEM-* (maternelle)

## Liens

- [DESIGN_PRINCIPLES](DESIGN_PRINCIPLES.md)
- [DESIGN_SYSTEM](DESIGN_SYSTEM.md)
- [ACCESSIBILITE_WCAG](ACCESSIBILITE_WCAG.md)
- [Personas](../03-personas-parcours/INDEX.md)
- [User Journeys](../03-personas-parcours/parcours/)
- [Backlog](../04-backlog/INDEX.md)
