# Registre de recette • Donisô v1.0.0 pour COSSEF

[Feuille de route et décision](ROADMAP_DONISO_V1_0_0.md) · [Présentation de référence](COSSEF_Une_journee_avec_Doniso.pdf) · [Fichier de suivi à remplir](SUIVI_RECETTE_V1_0_0.csv)

**Situation initiale au 31 décembre 2026.** Les 48 parcours ont un composant ou service identifiable. Aucun n’a été signé par l’école. Les liens indiquent le nombre de tests réussis **dans le fichier entier** à la révision auditée. Ils servent de point de départ pour la recette. Une même suite apparaît sur plusieurs lignes. Un tiret indique qu’aucune suite UI spécifique n’a été associée. La colonne « Contrôle » décrit le travail restant, y compris les fonctions non démontrées.

- **Pilote** · 20 parcours à vérifier avant ouverture. N’activer que le minimum nécessaire. Pour les fonctions exclues, vérifier leur indisponibilité et le refus côté serveur.
- **Écart** · 4 décisions ouvertes. P08 et D01 concernent le parcours pilote. D02 et D09 restent masqués ou corrigés avant exposition. Les quatre exigent une décision pour la v1.
- **Complément** · 20 parcours à valider avant généralisation, avec des données synthétiques pour la santé, les pièces, les photos et la finance.
- **Conditionnel** · 4 parcours dépendant du pays, d’un prestataire ou du cycle. Consigner le paramétrage retenu ou le report accepté.

Pour chaque ligne, exécuter le cas autorisé, son équivalent interdit et le contrôle après reconnexion. Reporter dans le CSV le résultat, la version, le responsable, la preuve expurgée et toute anomalie. Un résultat « Hors pilote » laisse la décision v1 ouverte. Réserver « Validé » aux cas dont toutes les conditions sont observées.


## Parents

| ID · PDF | Périmètre | Fonction | Tests associés | Contrôle à réaliser |
|---|---|---|---|---|
| P01 · p. 3, 10 | Pilote | Accès famille et enfant actif | [API · 46](../../backend/src/schools/schools.service.spec.ts) / [UI · 31](../../frontend/src/app/features/auth/login/login.component.spec.ts) | Ouvrir COSSEF puis changer d’enfant et de compte sur le même téléphone. Aucun écran, badge ou PDF de la session précédente. |
| P02 · p. 3, 11 | Pilote | Arrivée et alerte | [API · 18](../../backend/src/pointage/pointage.service.spec.ts) / [UI · 6](../../frontend/src/app/features/pointage/pointage.component.spec.ts) | Pointer à 07 h 42, rejouer la synchronisation et vérifier l’heure réelle et une seule alerte d’arrivée par responsable habilité. Distinguer l’appel. |
| P03 · p. 3, 11 | Pilote | Justificatif d’absence | [API · 47](../../backend/src/presences/presences.service.spec.ts) / [UI · 27](../../frontend/src/app/features/presences/presences.component.spec.ts) | Soumettre une justification du matin, la faire examiner et retrouver la décision. Le soir et la fratrie restent inchangés. |
| P04 · p. 4, 33 | Pilote | Messages texte et réponse | [API · 21](../../backend/src/messages/messages.service.spec.ts) / [UI · 7](../../frontend/src/app/features/messages/messages.component.spec.ts) | Envoyer puis répondre entre deux comptes autorisés. Vérifier les non-lus par personne, le fil et le destinataire après réouverture. |
| P05 · p. 4, 11 | Complément | Messages vocaux | [API · 6](../../backend/src/messages/messages.gateway.spec.ts) / [UI · 7](../../frontend/src/app/features/messages/messages.component.spec.ts) | Enregistrer et écouter sur deux mobiles. Vérifier le refus d’accès à l’audio après retrait du lien familial. |
| P06 · p. 4, 11 | Pilote | Agenda, réunion et rappel | [API · 25](../../backend/src/agenda/agenda.service.spec.ts) / [UI · 10](../../frontend/src/app/features/agenda/agenda.component.spec.ts) | Publier pour 9e A, modifier la salle et vérifier la mise à jour. Confirmer par message, sans présumer une gestion automatique des réponses. |
| P07 · p. 5, 11 | Pilote | Leçon, support et devoir | [API · 6](../../backend/src/evaluations/cahier.controller.spec.ts) / [UI · 2](../../frontend/src/app/features/cahier/cahier.component.spec.ts) | Publier les exercices 3 et 4 avec échéance au lendemain. Le bon enfant voit la consigne et son travail, aucun camarade ne voit sa copie. |
| P08 · p. 5, 11 | Écart | Guide maison et alerte devoir | [API · 5](../../backend/src/aide-maison/aide-maison.service.spec.ts) / [UI · 7](../../frontend/src/app/features/notifications/notifications.component.spec.ts) | Comparer la publication du cahier seul à celle d’un guide. Identifier la source de l’alerte, recueillir le retour difficile et exclure les autres enfants. |
| P09 · p. 6, 11 | Complément | Bulletin, carnet, observations et PDF | [API · 6](../../backend/src/carnet-numerique/carnet.service.spec.ts) / [UI · 5](../../frontend/src/app/features/carnet-numerique/carnet-numerique.component.spec.ts) | Comparer quatre matières, 14/20 et le rang de la classe avec le PDF. Masquer les observations non validées et contrôler l’année précédente. |
| P10 · p. 7, 11 | Complément | Repas et suivi journalier | [API · 15](../../backend/src/vie-quotidienne/vie-quotidienne.service.spec.ts) / [UI · 2](../../frontend/src/app/features/cantine-repas/cantine-repas.component.spec.ts) | Vérifier trois repas, une absence et un jour sans saisie. Afficher des états distincts et les menus du bon enfant. |
| P11 · p. 7, 11 | Complément | Clubs, encadrants et horaires | [API · 2](../../backend/src/extra-scolaire/extra-scolaire.service.spec.ts) / [UI · 3](../../frontend/src/app/features/mon-activite/mon-activite.component.spec.ts) | Contrôler mardi sans séance, mercredi au dojo, annulation et inscription en attente. Aucun accès à la liste privée du club. |
| P12 · p. 8, 11 | Complément | Dossier et pièces | [API · 62](../../backend/src/inscriptions/dossiers.service.spec.ts) / [UI · 19](../../frontend/src/app/features/mon-dossier/mon-dossier.component.spec.ts) | Déposer une pièce, demander sa correction puis accepter. La famille voit la décision et ses pièces, jamais les notes internes. |
| P13 · p. 8, 11 | Complément | Frais, références et historique | [API · 21](../../backend/src/frais/frais.service.spec.ts) / [UI · 5](../../frontend/src/app/features/mes-paiements/mes-paiements.component.spec.ts) | Comparer la quittance et le compte enfant pour un paiement partiel puis soldé. Distinguer versement au guichet et historique mobile. |
| P14 · p. 8, 11 | Conditionnel | Paiement en ligne | [API · 46](../../backend/src/paiements-mobile/paiements-mobile.service.spec.ts) / [UI · 3](../../frontend/src/app/features/paiement-retour/paiement-retour.component.spec.ts) | Avec fournisseur de test uniquement, rapprocher succès, annulation et confirmation en double. Aucun débit réel pendant le pilote. |
| P15 · p. 9, 11 | Complément | Santé, accueil individualisé et urgences | [API · 21](../../backend/src/sante/sante.service.spec.ts) / [UI · 7](../../frontend/src/app/features/sante/sante.component.spec.ts) | Vérifier la demande de correction et sa validation par une personne habilitée. Aucune donnée médicale dans les aperçus de notification. |
| P16 · p. 9, 11 | Pilote | Accès, rectification et export | [API · 22](../../backend/src/rgpd/rgpd.service.spec.ts) / — | Faire traiter une demande fictive par la direction. Relire le fichier livré et son périmètre, y compris en cas de fratrie et de retrait de droits. |
| P17 · p. 10, 11 | Pilote | Préférences et notifications | [API · 3](../../backend/src/notifications/notification-settings.int.spec.ts) / [UI · 8](../../frontend/src/app/features/notification-settings/notification-settings.component.spec.ts) | Désactiver une catégorie, conserver les autres, rouvrir le compte. Vérifier le comportement en cas de refus des notifications du téléphone. |
| P18 · p. 11 | Complément | Journal, photos et albums | [API · 15](../../backend/src/posts-du-jour/posts-du-jour.service.spec.ts) / [UI · 5](../../frontend/src/app/features/galerie/galerie.component.spec.ts) | Publier pour une classe puis retirer le droit à l’image. Contrôler publication, miniature, téléchargement et anciens liens. |
| P19 · p. 11 | Complément | Bilan annuel et acquis | [API · 8](../../backend/src/parent/parent.service.spec.ts) / [UI · 14](../../frontend/src/app/features/parent-dashboard/parent-dashboard.component.spec.ts) | Changer d’année et de cycle. Vérifier les périodes, les acquis et l’absence de données sans transformer un défaut de saisie en zéro. |

## Direction

| ID · PDF | Périmètre | Fonction | Tests associés | Contrôle à réaliser |
|---|---|---|---|---|
| D01 · p. 12, 25 | Écart | Effectifs, appels et absences | [API · 20](../../backend/src/dashboard/dashboard.service.spec.ts) / [UI · 4](../../frontend/src/app/features/dashboard/dashboard.component.spec.ts) | Comparer 72 inscrits aux appels, puis retirer un appel. Distinguer taux parmi les saisies et couverture des inscrits. Réconcilier la liste des absences. |
| D02 · p. 13, 14, 25 | Écart | Dossiers en attente et notifications | [API · 20](../../backend/src/dashboard/dashboard.service.spec.ts) / [UI · 49](../../frontend/src/app/features/dossiers/dossiers.component.spec.ts) | Comparer les trois statuts du PDF aux compteurs, aux filtres et à la notification. Séparer premières inscriptions et réinscriptions. |
| D03 · p. 14, 25 | Complément | Campagne, admission, refus et attente | [API · 158](../../backend/src/inscriptions/dossiers.service.int.spec.ts) / [UI · 49](../../frontend/src/app/features/dossier-detail/dossier-detail.component.spec.ts) | Ouvrir et clôturer la campagne. Une seule inscription par décision, aucune dette pour le dossier en attente. Contrôler les relances. |
| D04 · p. 15, 25 | Complément | Imports élèves et enseignants | [API · 18](../../backend/src/eleves/eleves-import.service.spec.ts) / — | Rejouer les deux imports Excel avec homonyme, doublon et ligne invalide. Vérifier le rapport, les comptes et les affectations. |
| D05 · p. 16, 25 | Pilote | Fiche, responsables, recherche et CSV | [API · 11](../../backend/src/eleves/eleve-access.service.spec.ts) / [UI · 20](../../frontend/src/app/features/eleves/eleve-detail/eleve-detail.component.spec.ts) | Modifier le lien d’un responsable, rechercher un homonyme et relire le CSV. Un ancien responsable perd immédiatement l’accès. |
| D06 · p. 17, 25 | Pilote | Classes, année, capacités et transferts | [API · 4](../../backend/src/inscriptions/transfert-classe.int.spec.ts) / [UI · 19](../../frontend/src/app/features/sections/sections.component.spec.ts) | Transférer un élève de 9e A en B puis préparer la rentrée. Conserver l’historique, une seule affectation active et des accès à jour. |
| D07 · p. 18, 25 | Pilote | Comptes, invitations, rôles et annuaire | [API · 29](../../backend/src/famille/famille.service.spec.ts) / [UI · 6](../../frontend/src/app/features/annuaire/annuaire.component.spec.ts) | Inviter, affecter et désactiver. Vérifier les sessions ouvertes et les contacts visibles. Un administrateur local reste limité à son école. |
| D08 · p. 19, 25 | Pilote | Pointage, sorties et surveillance | [API · 18](../../backend/src/pointage/pointage.service.spec.ts) / [UI · 4](../../frontend/src/app/features/surveillance/surveillance-dashboard.component.spec.ts) | Rapprocher les entrées, les départs et les élèves restants. Vérifier séparément l’autorisation du tiers et l’historique des corrections. |
| D09 · p. 20, 25 | Écart | Tarifs, recouvrement, reçus et relances | [API · 10](../../backend/src/frais/frais.service.int.spec.ts) / [UI · 9](../../frontend/src/app/features/grilles-tarifaires/grilles-tarifaires.component.spec.ts) | Recalculer le total annuel et l’exigible à date, contrôler les avances, remises, annulations et doublons. Fixer la précision affichée. |
| D10 · p. 21, 25 | Conditionnel | SMS, WhatsApp et rappels | [API · 19](../../backend/src/sms/sms.service.spec.ts) / [UI · 5](../../frontend/src/app/features/whatsapp/whatsapp.component.spec.ts) | Valider le format +223, les consentements et le coût avec le prestataire. Distinguer lien manuel, mise en file et remise. Aucun envoi réel. |
| D11 · p. 22, 25 | Complément | Registre de consentement et images | [API · 33](../../backend/src/consentements/registre-consentements.service.spec.ts) / [UI · 9](../../frontend/src/app/features/consentements/consentements.component.spec.ts) | Retirer un consentement et contrôler chaque support avec l’équipe. Conserver l’historique des décisions et traiter les demandes de droits. |
| D12 · p. 23, 25 | Pilote | Journal, filtres et export d’audit | [API · 10](../../backend/src/logs/logs.service.usage.spec.ts) / [UI · 15](../../frontend/src/app/features/journal/journal.component.spec.ts) | Comparer trois opérations connues avec le journal filtré et exporté. Contrôler acteur, rôle, heure, résultat et confidentialité. |
| D13 · p. 24, 25 | Complément | Locaux et équipements | [API · 9](../../backend/src/facility/facility.service.spec.ts) / — | Créer une salle, modifier sa capacité et signaler une urgence. Rapprocher compteurs, filtres et inventaire exporté. |
| D14 · p. 25, 26 | Pilote | Identité, modules, calendrier et pays | [API · 9](../../backend/src/schools/country-profile.spec.ts) / [UI · 12](../../frontend/src/app/features/parametres-ecole/parametres-ecole.component.spec.ts) | Configurer le profil ML, la 9e, les congés, l’année et le logo. Couper un module et contrôler aussi le refus par le serveur. |
| D15 · p. 25, 26 | Complément | Pilotage pédagogique et organisation | [API · 21](../../backend/src/emploi-du-temps/emploi-du-temps.workflow.spec.ts) / [UI · 1](../../frontend/src/app/features/calendrier-scolaire/calendrier-scolaire.component.spec.ts) | Valider horaires et conflits de salle, consulter le bilan de classe et organiser un conseil via agenda et messages. Vérifier la clôture. |
| D16 · p. 25, 26 | Complément | Cantine, activités et vie scolaire | [API · 2](../../backend/src/cantine/meal-day.integration.spec.ts) / [UI · 2](../../frontend/src/app/features/cantine-repas/cantine-repas.component.spec.ts) | Comparer présences, portions et repas. Contrôler la capacité du club, les encadrants et les listes d’attente. |
| D17 · p. 25, 26 | Conditionnel | Décrochage, statistiques et exports institutionnels | [API · 5](../../backend/src/statmen/statmen.service.spec.ts) / — | Comparer les effectifs et les alertes à une liste vérifiée. Valider colonnes et référentiels avec l’école avant tout usage institutionnel au Mali. |

## Enseignants

| ID · PDF | Périmètre | Fonction | Tests associés | Contrôle à réaliser |
|---|---|---|---|---|
| T01 · p. 27, 34 | Pilote | Accueil, classes et actions fréquentes | [API · 9](../../backend/src/sections/section-access.service.spec.ts) / [UI · 4](../../frontend/src/app/features/tableau-de-bord-enseignant/synthese-classes.spec.ts) | Affecter deux classes, en retirer une puis toutes. Vérifier les compteurs, le changement de classe et la révocation sans reconnexion. |
| T02 · p. 27, 34 | Pilote | Rappels et conseil de classe | [API · 6](../../backend/src/notifications/school-alerts.int.spec.ts) / [UI · 7](../../frontend/src/app/features/notifications/notifications.component.spec.ts) | Programmer une séance et un conseil. Seuls les comptes concernés reçoivent le rappel prévu et une séance déjà saisie ne déclenche pas de relance injustifiée. |
| T03 · p. 28, 34 | Pilote | Appel, retards et justificatifs | [API · 47](../../backend/src/presences/presences.service.spec.ts) / [UI · 27](../../frontend/src/app/features/presences/presences.component.spec.ts) | Tester matin et après-midi, retard, correction puis perte réseau. Retrouver la dernière saisie confirmée sans double écriture ni mauvais destinataire. |
| T04 · p. 29, 34 | Pilote | Emploi du temps, cours et supports | [API · 6](../../backend/src/evaluations/cahier.controller.spec.ts) / [UI · 2](../../frontend/src/app/features/cahier/cahier.component.spec.ts) | Choisir le créneau de 9e A, joindre une fiche, la faire ouvrir par le parent. Vérifier les droits une fois le cours réaffecté. |
| T05 · p. 29, 34 | Pilote | Dépôt et correction des copies | [API · 6](../../backend/src/evaluations/cahier.controller.spec.ts) / [UI · 2](../../frontend/src/app/features/cahier/cahier.component.spec.ts) | Déposer une copie puis enregistrer une correction. Vérifier la lecture par sa famille et le refus pour un autre groupe. |
| T06 · p. 30, 34 | Complément | Groupes fixes et besoins | [API · 5](../../backend/src/sections/groupes.int.spec.ts) / [UI · 3](../../frontend/src/app/features/groupes/groupes.component.spec.ts) | Créer un groupe fixe et un atelier fractions. Vérifier les règles de cumul et les changements simultanés par deux enseignants. |
| T07 · p. 30, 34 | Complément | Notes, coefficients et périodes | [API · 2](../../backend/src/evaluations/cours.int.spec.ts) / [UI · 6](../../frontend/src/app/features/evaluations/parcours-enseignant.spec.ts) | Saisir plusieurs barèmes et corriger une note. Contrôler le refus pour une autre matière, une classe non affectée et un trimestre clos. |
| T08 · p. 31, 34 | Complément | Bulletins, rang, appréciations et impression | [API · 4](../../backend/src/evaluations/calcul-notes.spec.ts) / [UI · 4](../../frontend/src/app/features/bulletin-trimestre/bulletin-trimestre.component.spec.ts) | Comparer bulletin individuel, lot de la section et carnet. Tester ex æquo, zéro, absence de note et changement de classe. |
| T09 · p. 32, 34 | Complément | Santé, repas, repos et suivi quotidien | [API · 15](../../backend/src/vie-quotidienne/vie-quotidienne.service.spec.ts) / [UI · 12](../../frontend/src/app/features/sante-classe/sante-classe.component.spec.ts) | Distinguer ce que voit un enseignant habilité de la fiche médicale complète. Tester repas et repos uniquement pour le cycle concerné. |
| T10 · p. 32, 34 | Complément | Albums, galerie et journal de vie | [API · 49](../../backend/src/galerie/galerie.service.spec.ts) / [UI · 5](../../frontend/src/app/features/galerie/galerie.component.spec.ts) | Publier un travail sans visage puis retirer la publication. Vérifier la visibilité par classe et l’expiration des liens précédents. |
| T11 · p. 33, 34 | Pilote | Dialogue écrit et vocal | [API · 21](../../backend/src/messages/messages.service.spec.ts) / [UI · 7](../../frontend/src/app/features/messages/messages.component.spec.ts) | Recevoir la réponse du parent et vérifier les non-lus et destinataires. Conserver le vocal désactivé tant que P05 ne passe pas. |
| T12 · p. 34 | Conditionnel | Acquis et activités à la maison | [API · 1](../../backend/src/acquis/acquis.service.int.spec.ts) / [UI · 2](../../frontend/src/app/features/staff-aide-maison/aide-maison-banner.spec.ts) | Valider le référentiel du cycle, un acquis en cours puis acquis et une activité publiée. Vérifier que le parent retrouve la bonne période. |

## Cloisonnement obligatoire avant ouverture

Préparer deux établissements fictifs A et B, des classes homonymes, deux familles sans lien en A, une fratrie, un responsable révoqué, un enseignant principal, un intervenant limité à une matière, un remplaçant et deux directions. Aucun compte de supervision dans la recette ordinaire. Utiliser uniquement la plateforme dédiée, des boîtes de test et des documents synthétiques marqués A ou B.

| ID | Situation à reproduire | Résultat requis et trace |
|---|---|---|
| C01 | Direction A puis direction B, mêmes noms de classe et même année | Dossiers, agrégats, exports, annuaire privé et journaux limités à chaque école. Vérifier aussi les totaux et les sélecteurs. Aucun changement dans l’autre école. |
| C02 | Deux familles de la même classe, puis une fratrie | L’enfant sélectionné détermine les données individuelles. Les messages, reçus, fichiers, santé et justificatifs de l’autre famille restent inaccessibles. |
| C03 | Révocation d’un responsable avec une session ouverte | Au prochain accès protégé, refus ou liste filtrée, aucune nouvelle alerte. Vérifier séparément les anciens liens signés et la durée résiduelle autorisée. |
| C04 | Remplacement, changement de matière et de classe | Contrôler lecture et saisie avant, pendant et après l’affectation. Ni ancien enseignant ni intervenant hors matière ne peuvent modifier les notes. |
| C05 | Retrait du consentement, album et dossier exporté | Contrôler les miniatures, médias, pièces et PDF dans les sessions autorisée et exclue. Documenter les copies déjà téléchargées et la procédure de retrait. |
| C06 | Téléphone partagé, perte réseau puis changement de compte | Aucun cache, badge ou brouillon privé visible par le deuxième compte. Aucun rejeu sous une autre identité. Une seule écriture après retour du compte autorisé. |
| C07 | Changement d’année, transfert, archivage puis désactivation du compte | Historique accessible seulement aux habilités. Ni accès renouvelé ni notification pour l’ancien compte. Refaire le contrôle après redémarrage du service. |
| C08 | Diffusion à une classe puis événement répété | Comparer destinataires attendus et réels sur messagerie, notifications, canaux temps réel et files. Aucun tiers, doublon ou détail médical sur écran verrouillé. |
| C09 | Restauration sur infrastructure de test distincte | Rapprocher MongoDB, fichiers, droits, liens et clés. Vérifier les deux écoles après restauration, chronométrer indisponibilité et perte maximale de données, faire valider les objectifs. |

Pour chaque refus, vérifier la réponse, le contenu, l’absence d’effet en base et d’envoi, puis le succès de l’action légitime témoin. Une indisponibilité générale ne prouve aucun cloisonnement. Toute fuite ou écriture hors périmètre bloque l’ouverture.

### S1 • Première correction locale des sessions partagées

**P01, C03, C06 et C07 restent ouverts.** Onze tests de régression frontend complètent l’audit initial. Ils vérifient les opérations asynchrones du navigateur avec des réponses de test.

| Cas couvert | Preuve |
|---|---|
| Déconnexion pendant un renouvellement, succès ou échec tardif de A pendant le renouvellement de B | [Authentification](../../frontend/src/app/core/auth/auth.service.spec.ts) |
| Lecture GET initiale ou rejouée, retrait de rôle et rotation normale du jeton | [Intercepteur JWT](../../frontend/src/app/core/interceptors/jwt.interceptor.spec.ts) |
| Changement de compte, école ou rôle dans un autre onglet et déconnexion | [Événements de session](../../frontend/src/app/core/auth/token-storage.service.spec.ts) |
| Compteur et résumé des saisies en erreur, lecture IndexedDB retardée et conservation de la file | [Synchronisation](../../frontend/src/app/core/services/offline-sync.service.spec.ts) |

**Contre-test sur deux onglets et un téléphone partagé.** Ouvrir la même session A dans deux onglets. Placer une saisie hors ligne en erreur, puis changer de compte dans le premier onglet. Vérifier que le second quitte la vue de A, que B ne voit ni nom ni compteur de A et que le serveur ne reçoit aucune action de A au nom de B. Reconnecter A et vérifier l’envoi unique de la saisie après confirmation. Renouveler ensuite les jetons sans changement de droits et vérifier que le formulaire en cours reste ouvert. Utiliser exclusivement des données fictives. Les fichiers locaux, la révocation serveur avec un jeton déjà émis et la restauration restent à contrôler séparément.

### Journée de référence à rejouer sans simulation des réponses API

1. **07 h 42** — le personnel pointe l’enfant. La famille liée retrouve l’heure. Un autre responsable de la classe ne reçoit rien.
2. **08 h 00** — l’enseignant fait l’appel et corrige une absence. La direction compare appel, pointage et couverture. Le parent dépose un justificatif pour la bonne séance.
3. **11 h 30** — publication du devoir, puis du guide. Noter exactement quel événement émet une notification. Le parent répond et le compteur de l’enseignant évolue une seule fois.
4. **Après-midi** — couper le réseau pendant une saisie, changer de compte, rétablir le réseau. Comparer les deux sessions et le journal. Le cache de lecture prévu concerne les sections, la file de mutations concerne présences, pointage, acquis et appréciations.
5. **Fin de journée** — vérifier un départ, exporter le bilan autorisé, révoquer un accès et contrôler la fermeture de session. Refaire le parcours sur mobile étroit, tablette et ordinateur.

## Preuves techniques

Révision Git `f8b197b470a0436fd9fafc46da10a91196090e89`. Empreinte SHA-256 du PDF de référence `75e8effcadbf9238688a53e114966841372ad5e08ddd29f74a6380a0b744ac01`. Les décomptes sont un instantané des résultats Jest locaux. Les jeux de test, horloges et services simulés ne reproduisent pas toutes les conditions d’exploitation.

- [tenant-route-coverage.spec.ts · 7](../../backend/src/access-rules/tenant-route-coverage.spec.ts)
- [bulletin-pdf.service.spec.ts · 6](../../backend/src/evaluations/bulletin-pdf.service.spec.ts)
- [responsables-lies.int.spec.ts · 3](../../backend/src/famille/responsables-lies.int.spec.ts)
- [enseignants-import.service.spec.ts · 14](../../backend/src/famille/enseignants-import.service.spec.ts)
- [tenant.guard.spec.ts · 17](../../backend/src/auth/guards/tenant.guard.spec.ts)
- [backup.service.int.spec.ts · 1](../../backend/src/backup/backup.service.int.spec.ts)
- [roles-coverage.spec.ts · 3](../../backend/src/access-rules/roles-coverage.spec.ts)
- [country-profile.spec.ts · 9](../../backend/src/schools/country-profile.spec.ts)
- [push-content.util.spec.ts · 3](../../backend/src/notifications/push-content.util.spec.ts)
- [offline.interceptor.spec.ts · 16](../../frontend/src/app/core/interceptors/offline.interceptor.spec.ts)
- [school-context.guard.spec.ts · 11](../../frontend/src/app/core/guards/school-context.guard.spec.ts)
- [cross-tenant-matrix.e2e-spec.ts · 135](../../backend/test/cross-tenant-matrix.e2e-spec.ts)
- [tenant-isolation.e2e-spec.ts · 12](../../backend/test/tenant-isolation.e2e-spec.ts)
- [app.e2e-spec.ts · 147](../../backend/test/app.e2e-spec.ts)
- [school-editor.e2e-spec.ts · 14](../../backend/test/school-editor.e2e-spec.ts)
- [sante-demande-parent.e2e-spec.ts · 2](../../backend/test/sante-demande-parent.e2e-spec.ts)

Les deux barrières d’école sont le [contrôle du slug Angular](../../frontend/src/app/core/guards/school-context.guard.ts) et le [contrôle du contexte JWT côté API](../../backend/src/auth/guards/tenant.guard.ts). Le second vérifie les champs ecoleId explicites, avec exception SUPER_ADMIN. L’appartenance des objets et les liens familiaux restent à contrôler par les services. Le [cache et la file hors ligne](../../frontend/src/app/core/interceptors/offline.interceptor.ts) et la [gestion des sessions](../../frontend/src/app/core/auth/token-storage.service.ts) nécessitent une recette sur appareil partagé.

### Reproduire sur un poste de test

Depuis la racine avec les dépendances installées, les binaires MongoDB de test et des variables de test isolées. Les trois dernières suites API complètent les deux suites d’isolation sans les recompter.

~~~sh
(cd backend && npm run test:cossef && npm run seed:cossef -- --validate)
(cd backend && node_modules/.bin/tsc --noEmit && node_modules/.bin/jest --runInBand)
(cd backend && npm run test:e2e:isolation -- --runInBand)
(cd backend && node_modules/.bin/jest --config ./test/jest-e2e.json --runInBand --runTestsByPath test/app.e2e-spec.ts test/school-editor.e2e-spec.ts test/sante-demande-parent.e2e-spec.ts)
(cd frontend && node_modules/.bin/jest --runInBand)
(cd frontend && NG_BUILD_MAX_WORKERS=2 npm run build -- --configuration production --output-path /tmp/cossef-v1-build)
~~~

Le [parcours navigateur existant](../../frontend/e2e/parcours-ecole.cjs) vérifie quelques écrans des trois rôles et le refus des paramètres. Il reste à exécuter avec les comptes de recette dédiés et à compléter par les scénarios ci-dessus. Ne pas importer le jeu de démonstration dans la base du pilote réel.


## Contrôles de sortie par sprint

| Sprint | Contrôle disponible localement | Preuve complémentaire attendue |
|---|---|---|
| S1 | La [matrice d’isolation](../../backend/test/cross-tenant-matrix.e2e-spec.ts) rejoue les lectures avec le même jeton après retrait puis rétablissement du lien familial. | Séparation des infrastructures et exercice de restauration C09. |
| S2 | Les tests d’agenda et de relance vérifient les destinataires. L’export élève conserve un tableau de messages vide car les conversations entre comptes ne sont pas attribuables à un seul enfant. | Tester une fratrie sur téléphone, les pièces, la reconnexion et le déclenchement de l’alerte P08. |
| S3 | La vue du jour compte le dernier appel des élèves actifs des sections actives de l’année. Pour 12 présents sur 12 appels et 72 inscrits, la présence est de 100 % et la couverture de 16,67 %. La couverture est indisponible un jour fermé, sans effectif ou si les appels dépassent l’effectif. | Rapprocher la liste nominative et les absences du registre. Vérifier D02 et D09 séparément, y compris si les écrans sont masqués. |
| S4 | La matrice vérifie que le même jeton enseignant perd l’accès au portfolio dès la réaffectation. | Refaire C04 par matière, puis les corrections hors ligne sur téléphone. |
| S5 | Exécuter le contrôle pilote ci-dessous sur les versions candidates. | Rejouer les trois rôles ensemble, sans simulation. Vérifier la coupure des canaux externes et recueillir la décision écrite. |
| S6 et S7 | Conserver les versions testées, le nombre d’inscrits, d’appels, de justificatifs traités, de réponses attendues et reçues. | Après autorisation, rapprocher quotidiennement ces totaux du registre de la 9e A. Faire un bilan à deux semaines. Stopper dès un incident de cloisonnement ou une perte de saisie. |
| S8 | Exécuter le contrôle v1 sur les 48 engagements et les 9 contrôles transversaux. | Faire relire les preuves, les reports acceptés et le support actualisé. Obtenir la décision signée. |

Depuis la racine du dépôt, ces commandes lisent le CSV sans le modifier.

```bash
python3 -B scripts/test_controle_recette.py
python3 -B scripts/controle_recette.py pilote
python3 -B scripts/controle_recette.py v1
```

Le [contrôle](../../scripts/controle_recette.py) accepte une copie avec `--registre chemin.csv`. Le code de sortie 1 indique des lignes à traiter. Les 20 parcours pilote, les 4 écarts et les 9 contrôles transversaux exigent un résultat « Validé » pour le pilote. D02 et D09 acceptent aussi « Hors pilote » avec preuve de désactivation. Pour la v1, renseigner « Validé » ou « Report accepté » dans la colonne Décision v1 pour chacun des 48 parcours. Les contrôles transversaux restent obligatoires.

Utiliser une date AAAA-MM-JJ, les deux versions précises et une référence de preuve anonymisée. Toute anomalie consignée exige une référence de contre-test. Les validations doivent porter sur une même paire de versions. Le script vérifie la présence des références. La direction et la QA vérifient leur contenu, la résolution effective des anomalies et l’accord écrit sur chaque report.
