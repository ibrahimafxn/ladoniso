---
id: CHARTE_DONNEES
titre: Charte de protection des données personnelles Donisô (publique)
version: 1.0
date: 2026-05-29
référentiels: [Loi 2013-450 CI, RGPD]
owner: DPO + Sponsor
public: utilisateurs (parents, enseignants, direction, autorités)
statut: DRAFT — à finaliser avant publication R1.0 publique
---

# 🛡️ Charte de protection des données personnelles

> Charte publique destinée aux utilisateurs, écrite en langage accessible.
> Complète la [Mention légale](MENTIONS_LEGALES.md), les [CGU](CGU.md) et la [Politique RGPD interne](RGPD.md).

---

## Notre engagement

Donisô est un service numérique qui traite des données d'**enfants mineurs scolarisés** et de leur entourage. Cette responsabilité est immense, et nous nous y engageons sans réserve.

Nous appliquons les principes de **protection des données dès la conception** (Privacy by Design) et de **protection par défaut** (Privacy by Default), conformément à la Loi 2013-450 de Côte d'Ivoire et au RGPD.

## 1. Qui sommes-nous ?

| Information | Détail |
|------------|--------|
| **Responsable de traitement** | `[À compléter — MENET-FP / structure juridique]` |
| **Délégué à la Protection des Données (DPO)** | `ibrahima.fxn@gmail.com` |
| **Récépissé ARTCI** | `n° [à compléter dès obtention]` |
| **Hébergement** | 100% en Côte d'Ivoire (souveraineté) |

## 2. Quelles données traitons-nous ?

Nous traitons uniquement les données nécessaires au fonctionnement de Donisô :

### 📇 Identité
- Nom, prénom, date de naissance, sexe
- Matricule national élève
- Photo de profil (optionnel)

### 📞 Contact
- Email, téléphone
- Adresse (pour parents/responsables)

### 🏫 Scolarité
- École, classe, année scolaire
- Présences, notes, compétences
- Bulletins
- Évènements scolaires

### 📸 Photos & journal de vie
- Photos d'activités scolaires (avec **consentement explicite** du responsable légal)

### 🩺 Santé (uniquement si PAI)
- Allergies, traitement, urgences
- **Consentement renforcé** requis (art. 9 RGPD)
- **Accès strictement limité** : médecin scolaire + direction + ATSEM si nécessaire

### 🔐 Connexion
- Identifiants (email/téléphone), mot de passe **chiffré**
- Date/heure de connexion (audit)

## 3. Pourquoi ces données ?

Chaque donnée a une **finalité précise et limitée** :

| Donnée | Pourquoi ? | Combien de temps ? |
|--------|-----------|---------------------|
| Identité élève | Identifier l'élève dans l'école | Durée scolarité, archivage 5 ans, puis suppression ou anonymisation |
| Contact parent | Communiquer en cas d'absence ou urgence | Durée scolarité, archivage 5 ans, puis suppression ou anonymisation |
| Présences | Suivi scolaire + remontée ministère | Durée scolarité, archivage 5 ans, puis suppression ou anonymisation |
| Notes/compétences | Évaluation pédagogique | Durée scolarité, archivage 5 ans, puis suppression ou anonymisation |
| Photos | Documenter la vie de classe | Durée scolarité, archivage 5 ans, puis suppression sauf opposition ou retrait du consentement |
| Santé (PAI) | Sécurité et bien-être enfant | Durée scolarité, archivage 5 ans, puis suppression ou anonymisation |
| Connexion (logs) | Sécurité du service | 1 an |
| Compte parent de suivi d'inscription | Suivre une demande avant admission | Durée d'instruction ; si le dossier est refusé ou annulé et qu'aucun enfant n'est inscrit, le compte est limité au dossier puis supprimé sous 30 jours |

## 4. Qui voit quoi ?

Donisô applique un **cloisonnement strict** :

| Rôle | Voit |
|------|------|
| 👨‍👩‍👧 Parent | Uniquement les données de SES enfants |
| 👨‍🏫 Enseignant | Uniquement SES classes |
| 🏫 Directeur | Uniquement SON école |
| 🌍 IEPP | Uniquement SA circonscription |
| 🗺️ DREN | Uniquement SA région |
| 🏛️ Ministère | Données nationales (en majorité agrégées) |

**Jamais une école ne peut voir les données d'une autre école.**
**Jamais un parent ne peut voir les données d'un autre enfant.**

## 5. Vos droits

Vous disposez de droits forts sur vos données (et celles de votre enfant si vous êtes responsable légal).

### 🔍 Droit d'accès
Vous pouvez consulter toutes les données vous concernant via l'espace **"Mes données"** dans l'application.

### ✏️ Droit de rectification
Vous pouvez modifier les informations inexactes via l'application ou en contactant la direction d'école.

### 🗑️ Droit à l'effacement
Vous pouvez demander la suppression de vos données :
- **Espace utilisateur** : auto-service immédiat pour les données non-obligatoires
- **DPO** (`ibrahima.fxn@gmail.com`) : pour suppression totale (délai max 1 mois)

⚠️ Exception : les données nécessaires à une obligation légale ou à la défense des droits peuvent être archivées pendant 5 ans avant suppression ou anonymisation.

Lorsqu'un compte parent ne sert qu'à suivre un dossier d'inscription refusé ou annulé, l'accès aux autres pages est fermé. Le parent peut encore consulter la décision et le motif transmis par l'école ; le compte est ensuite supprimé automatiquement sous 30 jours, sauf obligation légale ou demande contraire documentée.

### 📦 Droit à la portabilité
Vous pouvez télécharger toutes vos données en format JSON / CSV via l'espace **"Mes données"**.

### ⛔ Droit d'opposition
Vous pouvez vous opposer à certains traitements :
- **Notifications push / SMS / email** : opt-out à tout moment dans les paramètres.
- **Photos** : révoquer le consentement image à tout moment.

### 🤖 Pas de décision automatisée
Aucune décision concernant votre enfant n'est prise automatiquement par un algorithme sans intervention humaine. Les éventuelles **alertes IA** (absences anormales, par exemple) sont des **suggestions** présentées à la direction qui décide.

### 📋 Comment exercer vos droits ?
- **Auto-service** : espace **"Mes données"** dans l'application.
- **Email** : `ibrahima.fxn@gmail.com`
- **Délai de réponse** : sous 1 mois maximum (souvent moins).

### ⚖️ Recours
Si nous ne répondons pas correctement à votre demande, vous pouvez saisir l'**ARTCI** :
- Site : https://www.artci.ci
- Email : `[à compléter]`
- Adresse : `[à compléter]`

## 6. Protection particulière des mineurs

Donisô traite des données concernant **des enfants**. C'est notre responsabilité la plus importante :

- ✅ Le **consentement du responsable légal** est obligatoire pour le compte d'un mineur de moins de 13 ans.
- ✅ Les mineurs de **plus de 13 ans** peuvent avoir leur propre compte, mais le responsable légal en est informé.
- ✅ Aucun **profilage commercial** des mineurs.
- ✅ Aucune **publicité ciblée** sur les mineurs.
- ✅ Information **adaptée à l'âge** pour les élèves de plus de 13 ans.
- ✅ Mesures de **sécurité renforcées** pour toutes leurs données.

## 7. Photos et droit à l'image

Les photos d'enfants sont une **donnée sensible** que nous traitons avec un soin particulier :

- Le **consentement explicite** du responsable légal est requis **avant** chaque publication.
- Vous pouvez choisir le **périmètre** :
  - 🚫 **Aucune diffusion** (les photos ne sont jamais publiées)
  - 👥 **Classe uniquement** (seuls les parents de la classe peuvent voir)
  - 🏫 **École entière** (visible par tous les parents de l'école)
- Vous pouvez **révoquer** votre consentement à tout moment.
- Les photos sont **automatiquement supprimées** au départ de l'enfant.
- **Aucune indexation** par moteurs de recherche.
- **Aucun usage** publicitaire ou commercial.

## 8. Santé (PAI)

Si votre enfant a un Projet d'Accueil Individualisé (PAI), nous protégeons ces données avec un soin maximal :

- **Consentement écrit** explicite du responsable légal.
- **Accès strict** : médecin scolaire, direction, enseignant principal, ATSEM si nécessaire.
- **Chiffrement renforcé** au repos.
- **Audit log systématique** : chaque consultation est tracée.
- **Notification** au parent à chaque consultation (R1.5+).
- **Pas de traitement automatique** (pas d'IA).

Vous pouvez retirer ces données à tout moment.

## 9. Souveraineté et sécurité

### 🇨🇮 Souveraineté
Toutes vos données sont **hébergées en Côte d'Ivoire**. Elles ne quittent jamais le territoire national.

### 🔒 Sécurité
Nous appliquons les meilleures pratiques de sécurité :
- **Chiffrement** AES-256 des données sensibles.
- **Authentification renforcée** (MFA pour les rôles sensibles).
- **Audits annuels** par tiers indépendant.
- **Sauvegardes** chiffrées quotidiennes.
- **Audit log** de tous les accès.

### 📞 En cas de problème
En cas de violation de données, nous nous engageons à :
- Notifier l'**ARTCI sous 72 heures**.
- Vous informer **sans délai** si vos données sont concernées.
- Mettre en œuvre **immédiatement** les mesures correctives.

## 10. Cookies et traceurs

Donisô utilise très peu de cookies, et uniquement ceux **nécessaires au fonctionnement** :

| Type | Pourquoi ? | Consentement |
|------|-----------|--------------|
| Connexion | Vous garder connecté | Non requis |
| Sécurité | Protéger contre les attaques | Non requis |
| Préférences | Mémoriser votre langue, thème | Non requis |
| Analytics anonymisé | Améliorer le produit (anonymisé) | **OUI** (opt-in) |

**Aucun cookie publicitaire ou tiers commercial.**

## 11. Modifications de cette charte

Cette charte peut évoluer pour refléter des changements de pratique ou de réglementation.
Les changements majeurs vous sont notifiés au moins 30 jours à l'avance via :
- Email
- Notification push
- Bandeau dans l'application

## 12. Nous contacter

| Pour | Contactez |
|------|-----------|
| 💬 Question générale | `ibrahima.fxn@gmail.com` |
| 🛡️ Données personnelles | `ibrahima.fxn@gmail.com` |
| 🚨 Signalement sécurité | `ibrahima.fxn@gmail.com` — objet : « Signalement sécurité Donisô » |
| 📞 Direction d'école | Voir contact dans l'application |
| ⚖️ ARTCI | https://www.artci.ci |

---

## Notre promesse

> Nous comprenons que vous nous confiez les données les plus précieuses : celles de vos enfants. Nous nous engageons à les traiter avec respect, sécurité et transparence, comme si elles étaient celles de nos propres enfants.

---

**Version 1.0 — En vigueur à compter du** `[date de publication]`

## Liens

- [Mentions légales](MENTIONS_LEGALES.md)
- [CGU](CGU.md)
- [RGPD interne](RGPD.md)
- [PIA / AIPD](PIA_AIPD.md)
- [Politique sécurité](POLITIQUE_SECURITE.md)
