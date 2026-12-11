---
id: ADR-019
titre: Accès de la famille au suivi — pas de compte au dépôt, compte à l'admission
date: 2026-08-17
date_complement: 2026-08-18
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
- **Dépendance à un canal sortant.** Un relais mal configuré ne prévient personne : chaque envoi est alors tracé en échec, ce qui est le comportement correct mais reste un silence côté famille. Relais retenu au 2026-08-18 : Brevo (`smtp-relay.brevo.com:587`), dont le login SMTP n'est pas l'adresse du compte — l'expéditeur doit en outre être validé chez le relais.
- **Les familles sans adresse e-mail ne reçoivent rien.** C'est une part importante du public visé. Le SMS y répondrait, mais il demande `REDIS_ENABLED=true`, un compte Africa's Talking hors sandbox et une extension de `SmsService` pour accepter un numéro brut sans compte utilisateur.
- **Saisie manuelle du numéro et de la date** sur un téléphone. Un lien signé, à portée et durée limitées, lèverait cette friction sans créer de compte — décision différée, à instruire séparément.

### Neutres
- L'écran de suivi public existant reste le point d'entrée ; seule sa découvrabilité change.
- La trace des envois est conservée sur le dossier (`notificationsFamille`), ce qui sert autant la direction que la démonstration ARTCI d'information de la personne concernée.

## Complément du 2026-08-18 — le corollaire : où se recueillent les consentements

La décision ci-dessus dit *quand* la famille obtient un compte. Elle laissait
ouverte une question que la direction a tranchée le lendemain : *où* se
recueillent les données qui engagent l'école — consentements, déclarations de
santé, engagement financier.

**Décision : à l'entretien de présentation de l'enfant, pas sur la fiche en
ligne.** Ce sont des données qui se valident ensemble, en présence de la
famille ; les faire cocher seule, à distance, produisait un accord de qualité
douteuse — deux d'entre eux étaient même pré-cochés, ce qui enregistrait un
consentement jamais donné activement.

Ce complément est cohérent avec la décision initiale, et pas seulement
compatible avec elle : les deux disent que la relation se noue au guichet, et
que le système enregistre ce qui s'y passe plutôt que de simuler à distance un
accord ou une identité.

Conséquences propres à ce complément :

- **L'entretien devient un prérequis bloquant de l'inscription, sans
  dérogation** — contrairement à la complétude des pièces, qui en a une. Une
  pièce peut être en réédition à la mairie ; un entretien non tenu signifie
  que personne n'a recueilli les consentements, et rien ne viendrait le
  rattraper après l'inscription.
- **Le registre ARTCI n'est plus alimenté par le portail** mais par
  l'entretien. Un dossier sans entretien n'a aucune ligne de registre — et
  c'est précisément ce que le blocage empêche d'ignorer.
- **Il n'y a plus de « non renseigné »** : chaque case est cochée ou refusée
  devant la famille. Un refus devient une décision opposable au lieu d'une
  absence de réponse.
- Les blocs `autorisations` et `financier` restent acceptés par le DTO
  public, devenus facultatifs : aucune migration, et la réinscription pourra
  les réintroduire si la politique l'exige.

Voir [US-INS-19](../../04-backlog/user-stories/US-INS-19-fiche-allegee-entretien.md).

## Suivi

- Réexaminer si le volume de familles sans adresse rend l'accusé de réception inopérant en pratique.
- Instruire séparément le lien de suivi signé (confort d'accès, sans création de compte).

## Liens

- [US-INS-15](../../04-backlog/user-stories/US-INS-15-ouverture-acces-famille.md) — ouverture de l'accès à l'inscription
- [US-INS-16](../../04-backlog/user-stories/US-INS-16-information-famille-etapes.md) — information de la famille à chaque étape
- [US-INS-19](../../04-backlog/user-stories/US-INS-19-fiche-allegee-entretien.md) — fiche allégée et entretien de présentation
- [ADR-018](ADR-018-dossier-scolarite.md) — dossier de scolarité et chiffrement au champ

## Réinscription authentifiée

La politique de réinscription est désormais définie par [ADR-032](ADR-032-campagnes-et-reinscription-famille.md) : le compte parent et son rattachement à l'enfant remplacent toute preuve anonyme. Les autres décisions d'accès et de consentement de cette ADR restent applicables.
