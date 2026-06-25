---
id: TEMPLATE-NOTIF-PERSONNES
titre: Template de notification aux personnes concernées (violation données)
version: 1.0
date: 2026-05-28
référentiels: [RGPD art. 34, Loi 2013-450 CI]
owner: DPO + PO + Sponsor
audience: usage incident — à finaliser par DPO/PO/Sponsor au cas par cas
délai: "sans délai injustifié" (typiquement < 7 jours après qualification)
---

# 📣 Template — Notification aux personnes concernées

> Obligatoire si la violation est **susceptible d'engendrer un risque élevé pour les droits et libertés** des personnes (RGPD art. 34). À envoyer dans un délai *sans retard injustifié* après qualification (en pratique : 7 jours max sauf cas particulier).

## Critères déclenchant la notification aux personnes

- [ ] Données sensibles touchées (santé, mineurs, identifiants…)
- [ ] Volume significatif
- [ ] Identification directe possible
- [ ] Risque concret d'usage malveillant (vol identité, harcèlement, exploitation)
- [ ] Pas de mesures suffisantes pour réduire le risque à un niveau acceptable

Si **au moins un critère** coché → notification obligatoire.

## Canaux de notification

À choisir selon le contexte (cumul recommandé) :

| Canal | Quand | Audience |
|-------|------|----------|
| **Email** | Standard | Tous comptes avec email |
| **SMS** | Urgent | Tous comptes avec phone |
| **Push** | Standard | Comptes actifs app |
| **Lettre recommandée** | Cas grave | Si risque réputationnel/financier élevé |
| **Annonce in-app** | Standard | Tous utilisateurs (transparence) |
| **Communiqué public** | Si grande échelle | Tous + médias |

---

## Template courrier / email

**Objet** : Information importante concernant vos données — Donisô

**Date** : `JJ/MM/YYYY`

---

Madame, Monsieur,

En tant qu'utilisateur ou utilisatrice de la plateforme Donisô, nous tenons à vous informer en toute transparence d'un incident de sécurité survenu le **`[date]`** et susceptible d'avoir affecté certaines de vos données personnelles (ou celles de votre enfant).

## Ce qui s'est passé

`[Description claire et compréhensible, sans jargon technique. Exemple :]`

> Le [date], nous avons détecté un accès non autorisé à une partie de notre base de données. Cet accès a été immédiatement coupé. Nous avons immédiatement lancé une enquête approfondie avec nos équipes de sécurité.

## Quelles données ont pu être concernées

`[Liste précise des catégories. Exemple :]`

- Identifiants de connexion (email, nom, prénom)
- Informations scolaires (classe, école)

`[Préciser ce qui N'A PAS été touché, pour rassurer si applicable :]`

> **Ne sont pas concernés** : vos mots de passe (chiffrés), les données de santé de votre enfant, les photos publiées dans le journal de vie.

## Mesures déjà prises

- Désactivation immédiate du point d'accès.
- Rotation des secrets de sécurité.
- Investigation menée avec nos équipes de sécurité.
- Notification à l'Autorité de Régulation des Télécommunications de Côte d'Ivoire (ARTCI).
- `[Autre mesure spécifique]`

## Ce que nous vous recommandons

`[Recommandations adaptées à l'incident. Exemples :]`

- **Changez votre mot de passe** Donisô dès que possible.
- **Activez l'authentification à deux facteurs (MFA)** si ce n'est pas déjà fait.
- **Restez vigilant** face à des emails suspects qui prétendraient venir de Donisô (nous ne vous demanderons jamais votre mot de passe par email).
- Si vous constatez une activité inhabituelle sur votre compte, signalez-le immédiatement à : `support@doniso.ci`.

## Vos droits

Vous disposez de droits sur vos données personnelles, notamment :
- Accéder à vos données (art. 15 RGPD)
- Rectifier les informations inexactes (art. 16)
- Demander l'effacement (art. 17)
- Vous opposer au traitement (art. 21)
- Déposer plainte auprès de l'ARTCI : https://www.artci.ci

Pour exercer ces droits : `dpo@doniso.ci`

## Notre engagement

Donisô prend très au sérieux la protection de vos données et de celles de votre enfant. Cet incident nous conduit à renforcer encore nos mesures de sécurité. Nous vous prions de bien vouloir nous excuser pour la situation et la gêne occasionnée.

Si vous avez la moindre question ou inquiétude, notre équipe est à votre disposition :
- **Email** : `support@doniso.ci`
- **Téléphone** : `[numéro vert]` (heures ouvrées)
- **Sur place** : votre direction d'école est également informée et peut vous accompagner.

Cordialement,

`[Nom du DPO]`
Délégué à la Protection des Données — Donisô

---

## Template SMS court

```
[Doniso] Information importante : un incident de sécurité a été détecté
le [date] et a pu affecter certaines de vos données. Nous avons pris
des mesures immédiates. Détails et conseils :
https://doniso.ci/info-securite-[code]
```

## Template push notification

**Titre** : 🔒 Information importante de Donisô
**Corps** : Un incident concernant la sécurité de vos données est survenu. Cliquez ici pour les détails et nos recommandations.

## Template annonce in-app (bannière)

```
🔒 Information importante concernant vos données

Le [date], un incident de sécurité a affecté Donisô. Nous vous avons informé
par email. Pour plus de détails et nos recommandations, [cliquez ici].

[En savoir plus] [Fermer]
```

## Adaptation pour parents illettrés

- **Message vocal** envoyé par SMS audio : version simple et claire en français de CI (ou langue locale si possible).
- **Référent école** prévenu pour accompagner les familles.
- **Visite à l'école** organisée si besoin pour explications individualisées.

---

## Check-list avant envoi

- [ ] Information factuelle, sans jargon technique excessif
- [ ] Pas d'aveu de responsabilité juridique excessive (factualité)
- [ ] Pas de minimisation indue
- [ ] Pas de panique injustifiée
- [ ] Mesures concrètes recommandées
- [ ] Contact DPO clairement indiqué
- [ ] Mention droits RGPD + recours ARTCI
- [ ] Adaptation linguistique (français simple)
- [ ] Validation Sponsor avant envoi grande échelle
- [ ] Plan de gestion des retours / questions (helpdesk renforcé)

## Suivi post-envoi

- Monitoring volume de questions support
- Suivi changements mots de passe
- Suivi activations MFA
- Délai moyen de prise en compte
- Retours média (le cas échéant)

## Liens

- [Template notif ARTCI](notif-violation-ARTCI.md)
- [RGPD §10 violation](../RGPD.md)
- [ARTCI](../ARTCI.md)
- [PLAN_COMMUNICATION (interne)](../../00-pilotage-projet/PLAN_COMMUNICATION.md)
- [PLAN_COMMUNICATION_UTILISATEURS](../../12-conduite-changement/PLAN_COMMUNICATION_UTILISATEURS.md)
