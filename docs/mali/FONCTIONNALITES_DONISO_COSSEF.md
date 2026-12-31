---
id: FONCTIONNALITES_DONISO_COSSEF
titre: Inventaire fonctionnel DONISO et adéquation COSSEF
version: 1.0
date: 2026-12-24
owner: Produit DONISO
statut: REVIEW
---

# Inventaire fonctionnel DONISO × COSSEF

Ce document sert de référence versionnée pour présenter le périmètre fonctionnel de DONISO à la direction du Complexe Scolaire Bilingue SEKOU FOFANA (COSSEF), à Kalaban-Coro, Bamako.

L’inventaire est établi à partir des domaines applicatifs du dépôt (`backend/src/`, `frontend/src/app/features/`) et de la documentation produit. **La présence de code n’est pas une preuve de disponibilité en production, d’activation, de paramétrage pour une école ni de recette avec le COSSEF.** Les statuts ci-dessous empêchent de confondre capacité existante et promesse de développement.

## Statuts

| Statut | Sens |
|---|---|
| **BASE DONISO** | Fonction représentée par des modules applicatifs présents dans le dépôt. Activation et périmètre de production à confirmer. |
| **CONFIGURATION / RECETTE** | Fonction existante à configurer, tester et faire valider avec les utilisateurs du COSSEF. |
| **ADAPTATION MALI** | Référentiel, règle, fournisseur, langue, cadre légal ou infrastructure à vérifier spécifiquement pour le Mali. |
| **PROPOSITION** | Besoin COSSEF visible ou plausible, mais parcours spécifique non déclaré livré. À prioriser, estimer et valider. |
| **HORS PÉRIMÈTRE COSSEF** | Fonction institutionnelle ou d’exploitation de la plateforme, qui n’est pas un besoin quotidien de l’école. |

## 1. Synthèse d’adéquation

| Domaine | Base déjà présente dans DONISO | Statut pour le COSSEF |
|---|---|---|
| École, année, niveaux, classes et comptes | Configuration d’établissement, année scolaire, sections, utilisateurs, rôles et invitations | Configuration / adaptation des cycles maliens |
| Élèves, familles et admissions | Fiches élèves, responsables, dossiers et pièces, inscriptions/réinscriptions, suivi et affectation | Configuration et reprise de données à cadrer |
| Présences et vie scolaire | Appel, justifications, notifications, pointage, suivi quotidien et statistiques | Recette du flux et des canaux locaux |
| Enseignement et résultats | Évaluations, appréciations, compétences, bulletins, carnet et référentiels | Adaptation du programme/référentiel malien |
| Communication et espace famille | Espace parent, messages, publications, notifications et contenus partagés | Choix des canaux et consentements |
| Emploi du temps et calendrier | Agenda, calendrier scolaire, emplois du temps et événements | Import et vérification du calendrier COSSEF |
| Frais et encaissements | Grilles, échéances, reçus, suivi et fonctions d’encaissement mobile | Devise, prestataire et rapprochement au Mali à valider |
| Cantine, activités, sorties et médias | Menus/repas, activités extra-scolaires, sorties, galerie et portfolio | Configurer les parcours réellement utilisés par l’école |
| Communauté d’Apprentissage | Briques agenda, messagerie, évaluations et contenus partagés | Workflow CA dédié à concevoir avec l’équipe |
| Site public COSSEF | Aucun connecteur spécifique à cossef.com identifié | Intégration à concevoir séparément |
| Protection des données | Contrôle d’accès, consentements, chiffrement ciblé, droits et journaux | Analyse de conformité et hébergement pour le Mali avant toute donnée réelle |

## 2. Inventaire fonctionnel détaillé

### A. Administration de l’école et comptes

**BASE DONISO**

- Paramètres d’établissement, profil école, périodes/années scolaires et configuration des sections.
- Comptes et rôles distincts pour direction, administration, enseignants, parents et autres profils de l’application.
- Invitations, authentification, gestion de session, changement de mot de passe, MFA et préférences de notification.
- Annuaire, profils enseignants, import de personnels enseignants et recherche d’informations accessibles selon le rôle.
- Supervision technique et administration de la plateforme multi-écoles.

**À confirmer pour le COSSEF :** répartition des tâches entre direction et administration, catégories du personnel, droits par classe et gestion des comptes parents. Les outils de profil/import enseignants ne constituent pas un module complet de recrutement ou de gestion RH.

### B. Élèves, familles, dossiers et inscriptions

**BASE DONISO**

- Création et mise à jour de fiches élèves et de responsables légaux.
- Dossiers d’inscription et de réinscription avec étapes, pièces justificatives, complétude et suivi d’instruction.
- Campagnes et configuration de niveaux, admission, affectation en classe, transfert et clôture d’année.
- Import d’élèves, rattachement d’un dossier à une famille et ouverture/suivi de comptes famille.
- Portail de suivi du dossier parent, accès aux documents et gestion d’autorisations famille.

**À CONFIGURER / RECETTE :** documents requis, règles d’admission, niveaux, libellés et workflow d’entretien du COSSEF.

**PROPOSITION :** connecter le formulaire public cossef.com au traitement des dossiers dans DONISO. Aucun branchement entre les deux systèmes n’est présumé.

### C. Présences, absences, pointage et alertes

**BASE DONISO**

- Saisie des présences et absences, dont saisie groupée par classe et suivi par période.
- Justification d’absence, pièce justificative et circuit de validation.
- Notifications liées aux événements de présence; préférences de réception et suivi des notifications.
- Pointage et historique des arrivées/départs; gestion des sorties selon le rôle.
- Statistiques de présence et alertes pédagogiques / de suivi.

**À CONFIGURER / RECETTE :** horaires, journées, demi-journées, retards, personnes autorisées et règles de notification de l’école.

**ADAPTATION MALI :** disponibilité et coût des SMS, numéros, opérateur, connectivité et exigences de consentement. La présence de modules SMS/push dans le dépôt ne garantit pas qu’un fournisseur malien soit configuré ou contracté.

### D. Pédagogie, évaluations et résultats

**BASE DONISO**

- Création et suivi d’évaluations, périodes et appréciations.
- Bulletins et exports PDF, vues parent/enseignant/direction et suivi des résultats.
- Suivi des compétences et acquis, carnet numérique, portfolio et passeport élève.
- Cahier/suivi d’activités pédagogiques, journal de classe et observations.
- Outils de visualisation de classe et indicateurs pédagogiques.
- Aide à la maison et fonctionnalités assistées par IA présentes dans certains parcours; activation, périmètre et garde-fous à vérifier.

**ADAPTATION MALI :** le dépôt inclut des référentiels pour la Côte d’Ivoire. Les matières, compétences, trimestres, pondérations, formats de bulletin et correspondance avec le programme malien doivent être validés avant d’afficher des résultats officiels.

### E. Espace parents, messagerie et publications

**BASE DONISO**

- Tableau de bord parent et sélection des enfants rattachés au foyer.
- Consultation de présences, agenda, résultats, bulletins, notifications et informations de suivi.
- Messagerie école-famille, notifications in-app et push, publications de classe/école et préférences de notification.
- Post du jour, journal/timeline, contenus, albums et espaces de suivi parent.
- Pages d’aide et d’accompagnement à la maison selon les modules activés.

**CONFIGURATION / RECETTE :** textes, fréquence, destinataires, langues, heures calmes, appareils compatibles et règles de modération.

**ADAPTATION MALI :** définir le rôle respectif de l’application, du SMS, du téléphone et de WhatsApp. La présence d’une interface ou d’un connecteur dans le dépôt ne garantit pas la disponibilité d’un service tiers ou son activation.

### F. Agenda, emplois du temps et vie scolaire

**BASE DONISO**

- Agenda partagé, événements et calendrier scolaire.
- Emplois du temps associés aux classes.
- Publications du jour, suivi journalier et bilans de semaine.
- Gestion de sorties, activités et informations à destination des familles.
- Gestion de météo école et locaux/infrastructures lorsque ces modules sont activés.
- Calendrier et notifications d’événements.

**À CONFIGURER / RECETTE :** calendrier officiel de l’école, congés maliens, dates de compositions, horaires réels et calendrier 2026–2027.

**PROPOSITION :** faire du portail Doniso une source opérationnelle d’information du site public (ou synchroniser les deux), après cadrage de l’intégration et définition du contenu publiable.

### G. Cantine, activités et événements

**BASE DONISO**

- Gestion des menus et suivi des repas/cantine.
- Activités extra-scolaires, inscriptions, séances et vues parent associées.
- Animations et événements, gestion de sorties et pointage.

**À CONFIGURER / RECETTE :** fonctionnement de la cantine au COSSEF, clubs, capacité, tarifs, responsables, autorisations et règles de présence.

**PROPOSITION :** réservation numérique des anniversaires et formules (demande, confirmation, logistique, autorisations photo et éventuel paiement). La page publique présente des formules; un parcours complet de réservation n’est pas identifié comme livré.

### H. Galerie, photos, vidéos et documents

**BASE DONISO**

- Galerie d’images, albums partagés avec les familles et gestion des accès.
- Portfolio élève, pièces et fichiers associés aux dossiers ou activités.
- Téléversement et stockage d’objets via le service configuré.
- Consentements image liés à l’usage des photos.

**À CONFIGURER / RECETTE :** modération, visibilité par classe, téléchargement, tailles de fichiers, durée de conservation et autorisations.

**PROPOSITION :** relier certaines actualités/vidéos publiques COSSEF à une publication institutionnelle approuvée, avec circuit de validation et consentements; ne pas publier automatiquement les contenus privés d’élèves.

### I. Frais de scolarité et paiements

**BASE DONISO**

- Grilles tarifaires par école/niveau, versionnement et échéanciers.
- Engagements financiers, frais dus, paiements enregistrés, reçus et relances.
- Suivi parent de paiements et montants restant à régler.
- Modules de paiement mobile et paramètres de paiement présents dans le produit.

**ADAPTATION MALI :** la devise affichée par le COSSEF est le FCFA, mais les montants de la page consultée étaient des valeurs provisoires. Les tarifs, opérateurs/passerelles utilisables au Mali, frais, remboursements, rapprochement et obligations contractuelles doivent être confirmés. Aucune acceptation de paiement par Orange Money/Moov Money au Mali n’est promise dans ce dossier.

### J. Tableaux de bord, exports et pilotage

**BASE DONISO**

- Tableaux de bord école, parent et enseignant.
- Statistiques d’effectifs, présences, inscriptions, activités et suivi pédagogique/financier selon les modules disponibles.
- Exports et rapports; outils de supervision, alerting et indicateurs techniques.
- Pilotage territorial et national, profils institutionnels et connecteurs/export d’interopérabilité référencés dans le produit.

**HORS PÉRIMÈTRE QUOTIDIEN COSSEF :** consoles super-administration, vues de pilotage institutionnelles, connecteurs SIGE/STATMEN ou reporting national, sauf demande et cadre d’échange séparés.

### K. Données personnelles, sécurité et exploitation

**BASE DONISO**

- Gestion des rôles et permissions, cloisonnement des écoles et contrôle d’accès.
- MFA, politiques d’accès, journalisation et suivi des actions sensibles.
- Consentements, gestion de certains droits des personnes, exports et traitements de suppression/anonymisation.
- Chiffrement des catégories de données sensibles prises en charge (dont données de santé) et fonctions de rétention/purge.
- Configuration de résidence des données, sauvegarde, contrôle de santé et métriques d’exploitation présents dans le dépôt.

**ADAPTATION MALI :** faire examiner par les responsables compétents le droit malien, les formalités applicables, les transferts internationaux, les sous-traitants, la localisation réelle des données, les durées, l’information des parents et les procédures de réponse aux incidents. Les mentions RGPD/ARTCI du produit ne valent pas conformité au Mali.

### L. Fonctions assistées par IA

**BASE DONISO (périmètre à vérifier avant activation)**

- Assistance pour certains parcours de soutien pédagogique/à la maison.
- Alertes de suivi et fonctions d’analyse précoce présentes dans le code produit.
- Registre et paramètres de gouvernance IA disponibles dans le produit.

**GARDE-FOUS / ADAPTATION MALI :** finalités, données envoyées, prestataires, contrôle humain, consentement, explicabilité, conservation et interdiction de décision scolaire automatisée doivent être définis avant usage. Le pilote COSSEF peut exclure l’IA.

### M. Gestion commerciale et exploitation de la plateforme

**BASE DONISO — fonctions opérateur, non fonctions scolaires**

- Abonnements, état des services, comptes super-administrateur, invitations et supervision multi-écoles.
- Sauvegardes, métriques, alertes techniques, vérifications de santé et services de déploiement.
- Connecteurs e-mail/SMS/push et paramètres associés selon l’environnement.

**À CONVENIR :** offre, coûts, support, environnement, mises à jour et engagements de service. Aucun prix ni niveau de service n’est fixé dans le présent dossier.

## 3. Besoins particuliers révélés par le site du COSSEF

| Élément présenté par l’école | Couverture DONISO | Suite possible |
|---|---|---|
| Formulaire de demande d’inscription | Dossiers/portail d’inscription existent; intégration au site non identifiée | Cadrer la transmission et le traitement des demandes |
| Calendrier, avis, emplois du temps et programmes | Agenda, calendrier, emplois du temps et référentiels existent | Importer les données vérifiées; adapter les périodes et référentiels au Mali |
| Frais de scolarité en ligne | Tarifs et suivi des frais existent; montants web provisoires dans la page consultée | Faire valider les montants et les canaux de règlement |
| Réunions de Communauté d’Apprentissage | Agenda, communication, ressources et résultats sont des briques disponibles | Développer le cycle CA : réunion, compte rendu, décisions, actions, bilan |
| 28 personnels / 9 catégories affichés | Profils/imports enseignants et utilisateurs existent | Valider l’annuaire et catégories; développer RH/recrutement si requis |
| Taekwondo, clubs, activités et anniversaires | Activités extra-scolaires et agenda existent | Adapter inscription et suivi; concevoir la réservation anniversaire si souhaitée |
| Galerie photos/vidéos et actualités | Galerie, portfolio et publications existent | Définir validation éditoriale, consentements et intégration au site public |
| Recrutement en ligne | Pas de module de gestion des candidatures identifié | Hors pilote initial; développer uniquement si priorité confirmée |
| Ressources de veille et pédagogie | Référentiels, ressources et aides existent en partie | Constituer une bibliothèque validée par niveau et matière, si souhaitée |

Les chiffres d’effectifs, résultats, calendriers, tarifs et offres d’emploi proviennent du site public consulté le 24 décembre 2026; ils doivent être confirmés par la direction.

## 4. Évolutions proposées — à confirmer avec la direction

### Priorité de cadrage

1. **Référentiel Mali** : cycles, niveaux, matières, calendrier et formats de résultats.
2. **Canaux de communication** : besoins réels des familles, connectivité, SMS/push/WhatsApp et fournisseurs disponibles.
3. **Données et conformité** : analyse juridique, localisation des données, consentements, durées et responsabilités.
4. **Paiements** : parcours réel, paiements au guichet/mobile, fournisseurs, frais et rapprochement.

### Pistes produit pour le COSSEF

- Connecteur ou processus fiable entre formulaire/site public et dossier d’inscription DONISO.
- Flux de publication contrôlé pour calendrier, avis, emploi du temps, actualités et contenus autorisés.
- Espace opérationnel de la Communauté d’Apprentissage : réunions, observations, ressources, comptes rendus, décisions et actions.
- Parcours de réservation d’anniversaire et d’activités, avec validation et autorisations parentales.
- Gestion du personnel élargie (au-delà des comptes/profils enseignants), si le besoin RH est confirmé.
- Rapports adaptés aux objectifs COSSEF et à la préparation du DEF, après validation des données et référentiels.

Ces pistes sont des propositions non engagées, non tarifées et non planifiées.

## 5. Approche pilote recommandée

1. **Découverte** : direction, enseignants, administration; confirmer les irritants, le matériel, la connectivité et les objectifs.
2. **Cadrage fonctionnel et conformité** : niveaux, données, rôles, traitements, hébergement, canaux, responsabilités.
3. **Configuration et formation** : environnement d’essai, comptes limités, données fictives ou minimisées et parcours mobile.
4. **Pilote borné** : classe(s) ou processus désignés par l’école, avec enseignants/familles volontaires et support identifié.
5. **Bilan partagé** : mesurer adoption, qualité et délais; décider d’ajuster, d’élargir ou de ne pas poursuivre.

La durée, le prix, le support et tout transfert de données réelles sont à définir après cadrage. Ne pas utiliser de données réelles d’élèves avant validation juridique, contractuelle et technique.

## 6. Références vérifiables

- Code backend : `backend/src/` (modules fonctionnels et API).
- Interfaces : `frontend/src/app/features/` (écrans par rôle/domaine).
- Dossier d’inscription : `docs/product/06-conception/adr/ADR-018-dossier-scolarite.md`.
- Stratégie financière : `docs/product/06-conception/FINANCES_GRILLE_TARIFAIRE_PAIEMENTS.md`.
- Documentation de référence : `docs/product/README.md`.
- Audit du site et sources consultées : [note de cadrage COSSEF](COSSEF_DONISO_Cadrage.md).

## 7. Couverture complète des domaines applicatifs recensés

Les tableaux ci-dessous rattachent les domaines présents dans le dépôt aux rubriques fonctionnelles de ce catalogue. Les noms entre accents graves sont les répertoires de code source; leur inventaire ne garantit pas à lui seul qu’une route est active ou une intégration externe opérationnelle.

### Backend (`backend/src/`)

| Groupe | Modules recensés |
|---|---|
| École, comptes, accès et administration | `access-rules`, `admin`, `auth`, `config`, `invitations`, `schools`, `sections`, `teacher-profile` |
| Élèves, familles et dossiers | `completude`, `eleves`, `export`, `famille`, `inscriptions`, `parent`, `upload` |
| Présences, alertes et pilotage de suivi | `alerting`, `ews`, `pointage`, `presences` |
| Pédagogie et apprentissages | `acquis`, `aide-maison`, `appreciations`, `carnet-numerique`, `evaluations`, `referentiel`, `referentiel-ci` |
| Agenda et vie de l’école | `agenda`, `animations`, `calendrier-scolaire`, `cantine`, `emploi-du-temps`, `extra-scolaire`, `facility`, `posts-du-jour`, `vie-quotidienne` |
| Familles, médias et communication | `devices`, `galerie`, `mail`, `messages`, `notifications`, `portfolio`, `push`, `sms` |
| Finances et abonnement | `frais`, `paiements-mobile`, `subscriptions` |
| Sécurité, données personnelles et conformité | `breach-notification`, `consentements`, `crypto`, `data-residency`, `dsar`, `logs`, `policies`, `purge`, `rgpd`, `registre-ia`, `sante` |
| Rapports et interopérabilité | `connecteur-sige`, `dashboard`, `institutionnel`, `pilotage-national`, `pilotage-territorial`, `referentiel-territorial`, `statmen` |
| Socle et exploitation | `backup`, `common`, `demo-seed`, `health`, `metrics`, `offline-operations` |

### Interfaces (`frontend/src/app/features/`)

| Parcours | Répertoires d’interface recensés |
|---|---|
| Comptes, école et administration | `abonnement`, `abonnement-confirmation`, `auth`, `changement-mot-de-passe`, `config-ecole`, `nouvelle-ecole`, `parametres-ecole`, `profil`, `securite-mfa`, `supervision`, `utilisateurs`, `policy-acceptance`, `politique-confidentialite`, `service-indisponible`, `introuvable` |
| Dossiers, élèves, inscriptions et recherche | `affectation-classes`, `annuaire`, `dossier-detail`, `dossiers`, `dossiers-kanban`, `eleves`, `import-eleves`, `import-enseignants`, `inscription-ladoniso`, `mon-dossier`, `recherche`, `suivi-dossier` |
| Enseignement et résultats | `acquis`, `alertes-pedagogiques`, `annee-en-chiffres`, `appreciation-editor`, `bilan-semaine`, `bulletin`, `bulletin-trimestre`, `bulletins-section`, `cahier`, `carnet-numerique`, `evaluations`, `ews`, `radar-classe`, `referentiel`, `staff-aide-maison`, `surveillance`, `tableau-de-bord-enseignant` |
| Familles et élève | `aurore-parent-shell`, `bulletins-parent`, `mes-droits`, `mon-activite`, `parent-aide-maison`, `parent-cantine-history`, `parent-dashboard`, `parent-extra-scolaire`, `parent-timeline`, `passeport-eleve` |
| Présence et vie quotidienne | `alertes`, `gestion-sorties`, `meteo-ecole`, `pointage`, `presences`, `sante-classe`, `suivi-journalier`, `vie-quotidienne` |
| Calendrier, classe et activités | `agenda`, `animations`, `calendrier-scolaire`, `cantine`, `cantine-repas`, `emploi-du-temps`, `extra-scolaire`, `sections` |
| Finances | `frais`, `grilles-tarifaires`, `mes-paiements`, `paiement-mobile-settings`, `paiement-retour` |
| Communication et médias | `galerie`, `galerie-partage`, `journal`, `messages`, `notifications`, `notification-settings`, `portfolio`, `post-du-jour`, `sms-settings`, `whatsapp` |
| Pilotage, institutionnel et conformité | `connecteur-sige`, `consentements`, `data-residency`, `file-dsar`, `institutionnel`, `locaux-infrastructures`, `pilotage`, `pilotage-national`, `pilotage-territorial`, `referentiel-territorial`, `registre-ia`, `sante`, `dashboard` |

## 8. Historique des versions

| Version | Date | Changement |
|---|---|---|
| 1.0 | 2026-12-24 | Premier inventaire des domaines DONISO, état d’adéquation COSSEF, adaptations Mali et pistes produit |
