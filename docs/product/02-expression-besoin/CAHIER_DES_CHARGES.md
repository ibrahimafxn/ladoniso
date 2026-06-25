---
id: CDC-001
titre: Cahier des charges général
version: 1.0
date: 2026-05-27
référence: norme NF X 50-151 (CdCF)
auteur: Ibrahima Coulibaly (CdP)
---

# 📄 Cahier des charges général — Doniso ENT

## 1. Présentation

### 1.1 Objet du document

Ce cahier des charges général (CdCG) décrit le besoin fonctionnel et les contraintes du projet Doniso, plateforme ENT (Espace Numérique de Travail) destinée au système éducatif ivoirien. Document **MOA** (maîtrise d'ouvrage).

### 1.2 Contexte

Voir [Charte projet](../00-pilotage-projet/CHARTE_PROJET.md) §2.

### 1.3 Acteurs

Voir [STAKEHOLDERS](../00-pilotage-projet/STAKEHOLDERS.md) et [personas](../03-personas-parcours/INDEX.md).

## 2. Besoin global

> Disposer d'une plateforme ENT multi-tenant, mobile-first, souveraine (hébergée en Côte d'Ivoire, conforme ARTCI), permettant la digitalisation complète du cycle de vie scolaire (préscolaire → secondaire) avec interopérabilité native vers le SIGE national.

## 3. Périmètre fonctionnel

### 3.1 Modules fonctionnels

| # | Module | Description | Statut |
|---|--------|-------------|--------|
| F1 | Authentification & RBAC | JWT + MFA + 11 rôles | ✅ Livré |
| F2 | Élèves | Fiche, identité, scolarité, transferts | ✅ Livré |
| F3 | Présences | Saisie matin/après-midi, QR code (à venir) | 🟡 Partiel |
| F4 | Acquis & compétences | Référentiel CI, saisie enseignant, synthèse | ✅ Livré |
| F5 | Évaluations & bulletins | Notes /20, moyennes pondérées, bulletin DECO | 🟡 En cours |
| F6 | Santé / PAI | Données médicales chiffrées AES-256 | ✅ Livré |
| F7 | Messagerie | École ↔ famille, accusés de lecture | ✅ Livré |
| F8 | Galerie / Journal de vie | Photos, validation, consentement | 🟡 Partiel |
| F9 | Agenda | Événements école-famille | ✅ Livré |
| F10 | Frais scolaires | Création, paiement, recouvrement | ✅ Livré (sandbox) |
| F11 | RGPD / consentements | Export Art.15/17/20, opposition | ✅ Livré |
| F12 | Dashboard direction | KPIs école | 🟡 À étoffer |
| F13 | Vue DREN | Pilotage régional | ⏳ À démarrer |
| F14 | Vue Ministère | Dashboard national | ⏳ À démarrer |
| F15 | Interopérabilité SIGE | API + exports | ⏳ À démarrer |
| F16 | IA & analyses | Absences anormales, prédictif | ⏳ À démarrer |
| F17 | Mobile natif | App parent + enseignant | ⏳ À démarrer |

Voir [backlog INDEX](../04-backlog/INDEX.md) pour la liste détaillée des épics et stories.

### 3.2 Exclusions

Voir [Charte projet §4.2](../00-pilotage-projet/CHARTE_PROJET.md).

## 4. Exigences fonctionnelles

→ Détail dans [EXIGENCES_FONCTIONNELLES.md](EXIGENCES_FONCTIONNELLES.md) et dans les user stories du backlog.

## 5. Exigences non fonctionnelles

→ Détail dans [EXIGENCES_NON_FONCTIONNELLES.md](EXIGENCES_NON_FONCTIONNELLES.md).

## 6. Règles de gestion

→ [REGLES_DE_GESTION.md](REGLES_DE_GESTION.md).

## 7. Contraintes

→ [CONTRAINTES.md](CONTRAINTES.md).

## 8. Annexes

- Référentiel pédagogique MENA-CI.
- Schéma SIGE v2.x (à obtenir DISI).
- Modèle bulletin DECO officiel.

## 9. Validation

| Rôle | Validation |
|------|-----------|
| MOA (ADAMA Systems) | _________ |
| Sponsor (MENET-FP) | _________ |
| DPO (ARTCI) | _________ |
| RSSI | _________ |
