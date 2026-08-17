---
id: ADR-019
titre: Accès de la famille au suivi — pas de compte au dépôt, compte à l'admission
date: 2026-08-17
statut: Accepted
décideurs: [Chef de projet / PO]
consultés: [Direction Ladonisô]
informés: [Équipe technique, référent ARTCI]
---

# ADR-019 — Accès de la famille au suivi de son dossier

## Contexte

Une famille dépose un dossier d'inscription sur le portail public, sans compte. Entre le dépôt et la décision s'écoulent plusieurs semaines pendant lesquelles elle a besoin de trois choses : **savoir où en est sa demande**, **déposer les pièces qu'on lui réclame**, et **être prévenue** des décisions qui la concernent.

Le mécanisme en place repose sur le couple **numéro de dossier + date de naissance de l'enfant**, saisi sur `/suivi-dossier/:slug`. Il donne accès à l'état, aux pièces et au dépôt de scans. Il est limité à 20 requêtes par minute, ce qui rend l'énumération impraticable.

Trois forces s'opposent :

- **Le produit** voudrait une expérience continue : un identifiant dès le dépôt, un espace où tout se suit.
- **La conformité** (dossier ARTCI, minimisation) répugne à créer une identité durable pour une personne qui ne sera peut-être jamais en relation avec l'école — une partie des dossiers est refusée.
- **Le terrain** malien impose ses contraintes : téléphones partagés, faible pénétration de l'e-mail, et chaque mot de passe oublié devient un appel au secrétariat.

S'ajoute une contrainte technique dure : tout le cloisonnement famille repose sur `eleve.parentIds`. Un compte parent créé au dépôt n'aurait **aucun enfant rattaché** — l'élève n'existe pas encore — et atterrirait sur un ENT dont tous les écrans sont vides.

## Options envisagées

### Option 1 : Compte ENT complet dès le dépôt
- ✅ Avantages : expérience continue, identité unique, notifications internes possibles dès le premier jour.
- ❌ Inconvénients : crée une identité et un secret pour des personnes non admises, avec la question de rétention associée ; le compte n'a rien à afficher tant qu'aucun élève n'est rattaché ; impose un mot de passe pour une interaction de quelques semaines ; exige un mode « parent restreint » — nouveau rôle, nouveaux guards, nouvelle surface d'attaque à auditer.

### Option 2 : Statu quo — numéro + date de naissance, sans rien transmettre
- ✅ Avantages : aucun compte créé, droits exactement limités au dossier concerné, coût nul.
- ❌ Inconvénients : le numéro n'est affiché qu'une fois ; une famille qui ferme l'onglet perd l'accès à sa propre demande et doit téléphoner ; aucune information proactive.

### Option 3 : Suivi sans compte, mais transmis — et compte à l'admission
- ✅ Avantages : conserve les droits minimaux du couple actuel ; supprime la perte du numéro en l'envoyant ; le compte naît au moment où la relation existe réellement ; aucun rôle ni guard supplémentaire.
- ❌ Inconvénients : dépend d'un canal sortant (courriel, puis SMS) qui n'est pas encore configuré ; laisse de côté les familles sans adresse tant que le SMS n'est pas branché.

## Décision

> Option choisie : **Option 3**

La famille suit son dossier **sans compte** jusqu'à l'admission. Le couple numéro + date de naissance reste l'authentifiant : il accorde exactement les droits utiles — lire l'avancement de *ce* dossier et y déposer des pièces — là où un compte en accorderait davantage sans usage.

Ce qui change, c'est la **transmission** : un accusé de réception part au dépôt, portant le numéro, l'année visée, les pièces à fournir et le lien de suivi. Les trois décisions suivantes (pièces manquantes, acceptation, refus motivé) sont adressées de la même façon.

Le **compte ENT est créé à l'inscription effective**, au moment précis où l'élève existe et où `eleve.parentIds` peut être écrit — c'est-à-dire quand le compte a enfin quelque chose à montrer.

## Conséquences

### Positives
- Aucune identité durable créée pour une personne non admise : la minimisation est structurelle, pas déclarative.
- Pas de rôle « parent restreint » à concevoir, ni de guards supplémentaires à auditer.
- Le mot de passe n'arrive qu'une fois, au moment où la direction peut le remettre en main propre.
- Les droits accordés avant l'admission sont exactement ceux nécessaires, ni plus ni moins.

### Négatives / Trade-offs acceptés
- **Dépendance à un canal sortant.** Tant que `SMTP_USER`/`SMTP_PASS` restent des valeurs factices, rien ne part et chaque envoi est tracé en échec — comportement correct, mais qui ne prévient personne.
- **Les familles sans adresse e-mail ne reçoivent rien.** C'est une part importante du public visé. Le SMS y répondrait, mais il demande `REDIS_ENABLED=true`, un compte Africa's Talking hors sandbox et une extension de `SmsService` pour accepter un numéro brut sans compte utilisateur.
- **Saisie manuelle du numéro et de la date** sur un téléphone. Un lien signé, à portée et durée limitées, lèverait cette friction sans créer de compte — décision différée, à instruire séparément.

### Neutres
- L'écran de suivi public existant reste le point d'entrée ; seule sa découvrabilité change.
- La trace des envois est conservée sur le dossier (`notificationsFamille`), ce qui sert autant la direction que la démonstration ARTCI d'information de la personne concernée.

## Suivi

- Réexaminer si le volume de familles sans adresse rend l'accusé de réception inopérant en pratique.
- Instruire séparément le lien de suivi signé (confort d'accès, sans création de compte).

## Liens

- [US-INS-15](../../04-backlog/user-stories/US-INS-15-ouverture-acces-famille.md) — ouverture de l'accès à l'inscription
- [US-INS-16](../../04-backlog/user-stories/US-INS-16-information-famille-etapes.md) — information de la famille à chaque étape
- [ADR-018](ADR-018-dossier-scolarite.md) — dossier de scolarité et chiffrement au champ
