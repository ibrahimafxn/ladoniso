---
id: ROADMAP-NOTIFICATIONS
titre: Notifications et préférences de réception
version: 1.1
date: 2026-12-15
statut: En cours
owner: PO Doniso + Lead Front + Lead Backend
---

# Notifications et préférences de réception

**Objectif.** Un parent doit pouvoir couper les messages sur un téléphone, conserver le suivi des présences et comprendre quels autres canaux restent ouverts. Chaque alerte doit désigner son destinataire, son déclencheur et l'écran à ouvrir.

Cette feuille de route complète [EPIC-PUSH](../04-backlog/epics/EPIC-PUSH-notifications-pwa.md). Les lots indiquent un ordre de travail proposé. Le pilote et les dates de production restent à planifier avec les écoles.

## Point de départ et cible

L'audit du 14 décembre a identifié des appels métier pour **13 des 29 types déclarés**. Cette mesure compte le raccordement dans le code. Elle ne mesure ni les envois ni les réceptions sur téléphone. Les 11 catégories d'origine couvraient les 29 types mais associaient les sorties aux absences et les acquis aux devoirs.

La cible est de qualifier les 29 types. Pour chacun, documenter un déclencheur testé ou une décision explicite de retrait. Suivre séparément le nombre de types effectivement raccordés. Tout nouveau type doit avoir une catégorie, une audience, un test de refus et une destination accessible.

## Avancement du lot 1

| État | Périmètre |
|---|---|
| Implémenté localement | 12 catégories après séparation des acquis, sorties rattachées aux présences, lien des acquis vers le tableau de bord parent, options regroupées par rôle et disponibilité. |
| Implémenté localement | Refus de push conservé pour ce compte dans le stockage de cet appareil, reprise manuelle si la révocation échoue. Effacer les données du navigateur ou réinstaller l’application efface aussi ce choix local. |
| Vérifié automatiquement | Migration depuis « Devoirs », persistance et isolation sur MongoDB temporaire, filtrage avant envoi, rôles cumulés et gestion des erreurs réseau simulées. |
| À valider avant généralisation | Réception et révocation sur téléphones physiques avec les fournisseurs configurés, bascule de compte hors ligne et reprise après réinstallation. |

## Lot 2 · Raccordements scolaires du 15 décembre

**18 types sur 29 ont désormais un déclencheur dans le code.** Le lot apporte trois alertes à la saisie ou à la publication et deux actions manuelles. Les envois aux fournisseurs restent à vérifier sur appareils physiques.

| Événement | Action qui déclenche la notification | Préférence et destination | Vérification |
|---|---|---|---|
| Retard | Cocher « En retard » pour un élève présent puis enregistrer l'appel | Absences · tableau de bord parent | Le retard remplace l'alerte de présence pour cette saisie. L'élève reste présent dans l'effectif. Aucun seuil horaire automatique. |
| Journal de vie | Publier le premier post du jour de la classe | Photos · journal de vie | Une famille avec deux élèves dans la même classe reçoit une seule alerte. Remplacer la photo ne déclenche aucun nouvel envoi. |
| Activité à domicile | Publier pour la première fois une recommandation avec guide validé | Devoirs · aide à la maison | Un brouillon ou une simple validation reste silencieux. Seuls les comptes parents rattachés à l'élève sont éligibles. |
| Bulletin annuel | Depuis le bulletin individuel, la direction ou un administrateur confirme « Annoncer le bulletin » | Bulletins · liste des bulletins | L'élève et la classe doivent être actifs, en maternelle ou primaire, pour l'année demandée, avec des acquis ou une appréciation. L'impression, la clôture des notes et les bulletins du secondaire restent hors de ce mécanisme. |
| Appel incomplet | Depuis les présences du jour, la direction ou un administrateur confirme « Relancer l’enseignant » | Administratif · présences | Contrôle en base au moment de la demande. Seul l'enseignant ou l’ATSEM affecté est ciblé, par classe et séance. Aucun rappel programmé. |

Les actions manuelles utilisent les routes POST `notifications/bulletin` et `notifications/appel` en v1 et v2, décrites dans [les intégrations](../06-conception/INTEGRATIONS.md). Le serveur vérifie les rôles DIRECTEUR ou ADMIN et prend l'établissement dans la session. « Demande traitée » confirme le traitement de la demande sans divulguer le choix des destinataires ni garantir la réception. La déduplication utilise les notifications conservées pendant 90 jours. Pour un bilan annuel, une nouvelle demande après expiration peut ainsi produire une nouvelle alerte.

## Ordre de livraison proposé

| Lot et priorité | Responsable proposé | Périmètre et dépendances | Critère de sortie |
|---|---|---|---|
| 1 · P0 · En cours | Front et backend | Catégories, migration des acquis, refus par appareil et sauvegarde. [Préférences](../04-backlog/user-stories/US-PUSH-05-preferences-heures-calmes.md) | Refus conservé après reconnexion, aucun envoi pour une catégorie refusée, séparation entre écoles et utilisateurs testée. Vérifier aussi sur appareils physiques. |
| 2 · P1 · École · Implémenté localement | Équipes scolarité et pédagogie | Après le lot 1, connecter les événements de la vie scolaire et des apprentissages. [Règles métier](../04-backlog/user-stories/US-PUSH-07-regles-metier-notifications.md) | Pour chacun des 5 types, tester le déclencheur réel, le bon destinataire, la déduplication et le clic. |
| 3 · P1 · Gestion et sécurité | Équipes gestion et sécurité | Après le lot 1, traiter les 6 types de gestion et sécurité. Faire valider les destinataires des alertes sensibles. | Aucune information sensible sur écran verrouillé. Vérifier qu'un paiement régularisé annule la relance et qu'un refus bloque l'envoi. |
| 4 · P1 · Canaux et horaires | Produit, front et backend | Après le lot 1, distinguer application, push, SMS et e-mail. Valider les règles de coûts, consentement et urgence avant d'ouvrir un canal. | Chaque canal peut être testé seul. Aucun report vers un canal refusé. Revérifier les choix au départ de la file. |
| 5 · P2 · Pilotage | Équipes pilotage et plateforme | Après validation des périmètres et des accès, traiter les 5 types de pilotage. Prévoir un écran accessible aux profils institutionnels. | Vérifier les périmètres école et territoire, les seuils et le routage. Aucune donnée individuelle d'élève dans une alerte territoriale. |
| 6 · Pilote puis généralisation | QA, support et écoles pilotes | Après les lots concernés, appliquer les scénarios de [livraison](../04-backlog/user-stories/US-PUSH-03-service-worker-livraison.md) et de [suivi des envois](../04-backlog/user-stories/US-PUSH-06-observabilite-fallback.md). | Pilote proposé par l'épic sur 2 écoles, 30 parents et 10 enseignants. Aucun envoi à un compte non autorisé ou après refus. Corriger les écarts avant extension. |

## Registre des 29 types

Les noms abrégés correspondent aux membres de `TypeNotification`. Les audiences des lots futurs sont des propositions à valider avec les responsables métier.

| Catégorie | Types avec appel métier identifié (18) | Types restant à connecter ou retirer (11) | Destinataires et condition attendue |
|---|---|---|---|
| Présences | PRESENCE_ENREGISTREE, SORTIE_ENREGISTREE | — | Parents rattachés, à l'arrivée, l'appel ou la sortie |
| Absences | ABSENCE_ENREGISTREE, JUSTIFICATION_DEMANDEE, RETARD_ENREGISTRE | — | Parents concernés, à la saisie ou à la décision sur un justificatif. Distinguer une demande d'un refus. |
| Photos | PHOTO_GALERIE_AJOUTEE, PHOTO_AJOUTEE | — | Familles autorisées lors de la publication d'un album ou du journal, jamais au brouillon |
| Messages | NOUVEAU_MESSAGE | — | Destinataires du texte ou du vocal, hors expéditeur |
| Événements | EVENEMENT_AJOUTE | — | Parents visés par un événement visible. Les rappels programmés sont une extension. |
| Acquis | NOUVEAU_ACQUIS | — | Parents de l'élève, au passage à la maîtrise. Vérifier la réédition sans changement. |
| Devoirs | DEVOIR_AJOUTE | — | Parents de l'élève à la publication de l'activité |
| Bulletins | BULLETIN_PUBLIE | — | Familles concernées à l’annonce du bulletin annuel |
| Paiements | PAIEMENT_CONFIRME | PAIEMENT_ECHEANCE (lot 3) | Responsables concernés, à la confirmation ou pour un solde encore dû |
| Administratif | VALIDATION_REQUISE, DOSSIER_DEPOSE, DOSSIER_MODIFIE_FAMILLE, DOSSIER_INSCRIT, APPEL_NON_FAIT | CONSENTEMENT_EXPIRE et EXPORT_DISPONIBLE (lot 3) | Enseignant ou ATSEM pour l'appel, instructeur pour le dossier, famille pour l'inscription et le consentement, demandeur pour l'export |
| Sécurité | — | INCIDENT_SECURITE, ACCES_SENSIBLE, ALERTE_ACCES (lot 3) | Limiter aux personnes habilitées selon le type d'incident et l'école |
| Institutionnel | — | ALERTE_DECROCHAGE, INCIDENT_TECHNIQUE, SIGE_SYNC_ECHEC, ECOLE_SILENCIEUSE, RAPPORT_DISPONIBLE (lot 5) | Suivi individuel réservé à l'équipe éducative, incidents techniques à la plateforme, agrégats aux décideurs du périmètre |

### Décisions et contrôles du lot 1

- Une sortie suit désormais « Présences ». Expliquer ce changement aux utilisateurs ayant choisi des valeurs différentes pour présences et absences.
- « Acquis » reprend la préférence historique « Devoirs » jusqu'à la première écriture. Ensuite les deux choix évoluent indépendamment. Déployer l'API avant l'interface et conserver la clé supplémentaire en cas de retour arrière.
- Le centre et les push partagent aujourd'hui le même filtre. Les anciens éléments restent lisibles. SMS et e-mails ont leurs propres règles. Aucun nouveau canal ne doit être activé par la migration.
- Le refus sur un appareil doit persister séparément de la permission système. Vérifier une désactivation hors ligne, une reconnexion puis le changement de compte sur un téléphone partagé. Un échec de révocation doit pouvoir être réessayé.

## Expérience mobile et extensions

Afficher en premier les catégories utiles aux rôles cumulés et aux modules de l'école. Placer les options futures dans une section repliée clairement identifiée. Conserver les préférences quand un rôle disparaît. Contrôler les droits de réception côté serveur, y compris si un utilisateur appelle directement l'API.

Au lot 4, ouvrir le détail de chaque catégorie pour choisir les canaux sur smartphone. Sur grand écran, autoriser une vue en tableau. Séparer les messages de service liés au compte des alertes facultatives. Définir les heures calmes dans le fuseau de l'utilisateur, tester une plage de 21 h à 6 h et le changement de jour. Une urgence autorisée peut franchir cette plage après validation produit. Elle ne réactive jamais un canal refusé.

À instruire séparément, hors des 29 types actuels, les rappels d'agenda, les annonces, les évaluations, la cantine et la santé. Pour chaque besoin, confirmer la source, le destinataire, le caractère sensible, le coût et le risque de doublon avant d'ajouter un interrupteur.

## Recette et exploitation

1. Vérifier la persistance MongoDB, les mises à jour concurrentes et l'isolation de deux comptes dans deux écoles. Tester une erreur réseau au chargement et à l'enregistrement.
2. Sur Android natif, iOS natif, PWA installée et navigateur, tester les états ouvert, arrière-plan et fermé, puis le clic et les droits de destination. Le serveur Angular de développement désactive le service worker.
3. Distinguer dans les mesures les événements éligibles, filtrés, dédupliqués, soumis au fournisseur, rejetés et ouverts. Ne compter une livraison que sur preuve de réception. Ne pas journaliser le contenu, le jeton ou le nom d'un élève.
4. Si un refus ou une audience est contourné, suspendre le déclencheur concerné, vérifier les files en attente et rejouer les tests d'isolation. Conserver les préférences durant le retour arrière.
