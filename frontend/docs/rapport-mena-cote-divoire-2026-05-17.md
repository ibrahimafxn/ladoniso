# Rapport d'évaluation MENA Côte d'Ivoire

Date: 17 mai 2026

Périmètre analysé:
- Frontend Angular/Capacitor/PWA dans ce dépôt
- Backend NestJS adjacent (`../backend`)
- Alignement institutionnel et réglementaire avec les orientations publiques actuelles de la Côte d'Ivoire

## 1. Conclusion exécutive

Doniso est déjà une base produit sérieuse pour un pilote d'établissement scolaire en Côte d'Ivoire. Le projet couvre des usages très concrets: gestion des élèves, présences, pointage, santé, consentements, messagerie, agenda, bulletins, frais scolaires, dashboards, PWA, mobile Android, notifications, SMS, RGPD-like flows, multi-écoles, et plusieurs briques de gouvernance.

En revanche, dans son état actuel, Doniso n'est pas encore "présentable au ministre" comme solution MENA pleinement alignée au premier rendez-vous si le discours est: "nous sommes prêts pour une généralisation ministérielle". Il est présentable si le discours est plus précis:

> Doniso est une plateforme opérationnelle de terrain, déjà adaptée à plusieurs réalités ivoiriennes, que nous proposons comme brique de gestion d'établissement, de relation école-famille, de collecte structurée des données et de pilotage local, avec un plan d'alignement explicite sur la SNDECI 2024-2028 et le SIGE.

Verdict recommandé:
- `Oui` pour un premier rendez-vous institutionnel, si le positionnement est celui d'un `pilote opérationnel aligné MENA`.
- `Non` pour un discours de `solution nationale prête à déployer telle quelle`.

## 2. Ce que le projet a déjà de très fort

### 2.1 Valeur métier déjà réelle

Le produit n'est pas une simple maquette. Le code montre déjà des modules métier substantiels:
- Authentification JWT native avec rôles.
- Gestion des élèves et responsables légaux.
- Santé / PAI, consentements, vie quotidienne, portfolio.
- Présences, pointage, agenda, messages, notifications.
- Bulletins, évaluations, emploi du temps, annuaire.
- Frais scolaires et reçus.
- Export RGPD, journaux d'audit, purges automatiques.
- PWA et mode offline partiel.
- Application mobile Android via Capacitor.

Indices de code:
- [src/app/app.routes.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/app.routes.ts)
- [../backend/src/app.module.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/app.module.ts)

### 2.2 Adaptation déjà avancée à la Côte d'Ivoire

Le projet a dépassé le stade "générique":
- Référentiel MENA CI présent côté frontend et backend.
- Catalogue officiel de programmes ivoiriens du préscolaire au lycée.
- Champs école utiles au contexte ivoirien: `numeroAgrement`, `codeIepp`, `typeGestion`.
- Export `STATMEN` prêt côté backend.
- Inventaire des locaux et fiche signalétique d'établissement.

Indices de code:
- [src/app/features/referentiel/referentiel.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/referentiel/referentiel.component.ts)
- [src/app/features/config-ecole/config-ecole.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/config-ecole/config-ecole.component.ts)
- [src/app/core/services/referentiel-ci-api.service.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/services/referentiel-ci-api.service.ts)
- [../backend/src/referentiel-ci/programmes-ci.const.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/referentiel-ci/programmes-ci.const.ts)
- [../backend/src/statmen/statmen.controller.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/statmen/statmen.controller.ts)
- [../backend/src/schools/school.schema.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/schools/school.schema.ts)

### 2.3 Base technique crédible

Vérifications locales exécutées le 17 mai 2026:
- Frontend `npx tsc --noEmit`: succès.
- Backend `npx tsc --noEmit`: succès.
- Backend `npm test -- --runInBand`: `32 suites`, `256 tests`, `256 passés`.
- Frontend `npm test -- --runInBand`: `20 suites`, `98 tests`, `1 test échoué`.

Lecture:
- Le backend paraît nettement plus stable que le frontend.
- Le produit a une base d'ingénierie réelle, donc défendable.
- Mais il ne faut pas vendre une "maturité totale" tant que le frontend n'est pas remis au vert.

## 3. Ce que le ministère attendra implicitement

À la lecture des sources officielles, un premier rendez-vous MENA ne portera pas seulement sur "une application qui marche". Il portera sur cinq questions:

1. `Alignement politique`
Le projet sert-il réellement la stratégie nationale de digitalisation 2024-2028?

2. `Complémentarité avec l'État`
Le projet complète-t-il le SIGE et les plateformes existantes, ou crée-t-il un silo concurrent?

3. `Capacité de généralisation`
Le produit sait-il gérer autre chose qu'une seule école maternelle privée?

4. `Conformité et souveraineté`
Les données des élèves, surtout les données sensibles, sont-elles gérées dans un cadre juridiquement propre pour la Côte d'Ivoire?

5. `Capacité d'exécution`
L'équipe a-t-elle un plan réaliste de déploiement, formation, support, gouvernance, indicateurs, interopérabilité et accompagnement terrain?

## 4. Alignement avec la SNDECI 2024-2028

### 4.1 Axe 1 — Accès équitable des apprenants aux ressources et compétences numériques

Ce que Doniso couvre déjà bien:
- Suivi de la présence, de l'assiduité et de la vie scolaire.
- Communication école-famille.
- Dossiers élèves et indicateurs de progression.
- Référentiel et acquis en maternelle.
- Bulletins, évaluations, emploi du temps.

Ce qui manque encore pour un alignement fort:
- Connexion explicite avec `Mon école à la maison`.
- Ressources pédagogiques numériques natives pour apprenants.
- Dispositif inclusif pour handicap sensoriel et accessibilité formelle.
- Contenus offline plus riches qu'une simple file d'attente d'actions.
- Suivi des usages numériques des apprenants à l'échelle MENA.

Conclusion:
- `Alignement partiel mais crédible`.
- Doniso peut soutenir l'axe 1 comme outil d'accompagnement et de suivi.
- Doniso ne peut pas encore être présenté comme plateforme nationale de contenus d'apprentissage.

### 4.2 Axe 2 — Accès équitable des enseignants et encadreurs aux ressources et compétences numériques

Ce que Doniso couvre déjà:
- Tableaux de bord enseignant et direction.
- Messagerie, agenda, emploi du temps.
- Référentiel de programmes pour plusieurs cycles.
- Evaluations et bulletins.

Ce qui manque:
- Parcours de formation continue des enseignants.
- Bibliothèque structurée de ressources pédagogiques.
- Outils de montée en compétences numériques du personnel.
- Indicateurs RH de déploiement et d'usage par enseignant / inspection / région.

Conclusion:
- `Alignement encore incomplet`.
- Le produit aide déjà l'enseignant dans l'opérationnel.
- Il ne répond pas encore au volet MENA de professionnalisation numérique des personnels.

### 4.3 Axe 3 — Gouvernance digitale efficace et efficiente

C'est ici que Doniso a le meilleur potentiel institutionnel, mais aussi les principaux écarts.

Points forts:
- Multi-écoles.
- Structures `schools`, `admin`, `statmen`, `facility`, `referentiel-ci`.
- Audit, santé, sécurité, métriques, health checks.
- Export Excel STATMEN.

Points faibles:
- Pas d'intégration SIGE visible.
- Pas de hiérarchie MENA native: DRENA, IEPP, inspection, DECO, DESPS, DTSI, COGES.
- Pas de console de pilotage régional / national.
- Certaines briques de gouvernance sont backend-only et non démontrables en UI.

Conclusion:
- `Potentiel élevé`.
- `Prêt pour un pilote local ou réseau d'écoles`.
- `Pas encore prêt pour une promesse de gouvernance ministérielle à grande échelle`.

## 5. Écarts critiques à traiter avant le 1er rendez-vous

## 5.1 Rouge — Écarts bloquants

### R1. Le projet n'est pas encore positionné comme complément du SIGE

Le MENA a officiellement remis le SIGE le `10 juillet 2025`. Si Doniso est présenté sans stratégie d'interopérabilité, il sera perçu comme un silo concurrent.

Ce qu'il faut dire au ministre:
- Doniso n'a pas vocation à remplacer le SIGE.
- Doniso sert de `couche de gestion d'établissement`, `collecte terrain`, `relation école-famille`, `pré-qualité des données`, `outillage local`.
- Les exports et API devront être alignés sur les formats attendus par le SIGE.

Ce qu'il faut ajouter:
- Un plan d'interopérabilité `SIGE-ready`.
- Un mapping de données: école, élèves, classes, personnel, effectifs, fréquentation, infrastructures, incidents.
- Un export standardisé "pré-SIGE".

### R2. Le produit reste encore visiblement orienté SaaS privé

Des indices très visibles montrent un produit pensé pour l'abonnement d'écoles:
- `trial`, `active`, `suspended`.
- module `subscriptions`.
- écrans `abonnement`.
- emails de paiement / renouvellement.

Indices de code:
- [../backend/src/schools/school.schema.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/schools/school.schema.ts)
- [src/app/features/abonnement/abonnement.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/abonnement/abonnement.component.ts)
- [../backend/src/subscriptions/subscriptions.controller.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/subscriptions/subscriptions.controller.ts)

Risque:
- Mauvais signal politique au premier rendez-vous.

Action immédiate:
- Préparer un environnement de démonstration sans vocabulaire `trial`, `abonnement`, `paiement`, `standard/premium`.
- Repositionner le discours sur `pilote institutionnel`, `gouvernance`, `services aux établissements`, `collecte structurée`.

### R3. La conformité documentaire et la conformité technique ne sont pas encore alignées

La politique de confidentialité front expose:
- MongoDB Atlas EU/US
- Cloudflare R2
- Firebase
- logs d'audit à 90 jours

Alors que le code montre:
- stockage fichiers via MinIO
- push désactivé en environnement
- logs d'audit TTL 12 mois

Indices:
- [src/app/features/politique-confidentialite/politique-confidentialite.component.html](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/politique-confidentialite/politique-confidentialite.component.html)
- [src/environments/environment.prod.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/environments/environment.prod.ts)
- [../backend/src/upload/upload.service.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/upload/upload.service.ts)
- [../backend/src/logs/journal-acces.schema.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/logs/journal-acces.schema.ts)

Risque:
- En rendez-vous ministériel, une seule incohérence sur la donnée enfant suffit à fragiliser tout le dossier.

Action immédiate:
- Refaire la politique de confidentialité et le registre de traitement pour qu'ils reflètent exactement l'architecture réelle.
- Décider et documenter la stratégie d'hébergement.
- Si des transferts hors Côte d'Ivoire ou hors zone locale existent, constituer le dossier ARTCI correspondant.

### R4. Les briques institutionnelles les plus pertinentes ne sont pas encore démontrables côté frontend

Le backend contient des éléments à très forte valeur ministérielle:
- `statmen`
- `facility`
- `schools`
- `admin`
- `referentiel-ci`

Mais côté frontend, les interfaces démontrables restent dominées par les usages établissement / famille. L'export STATMEN, l'inventaire des locaux et le pilotage multi-écoles ne sont pas des démonstrations front évidentes.

Risque:
- Le ministre n'achète pas le backend. Il achète une démonstration de gouvernance et d'impact.

Action immédiate:
- Ajouter une `console direction / institution` avec:
  - fiche signalétique école
  - completion rate STATMEN
  - effectifs par niveau / sexe / nationalité
  - inventaire des locaux
  - alertes de qualité de données
  - export STATMEN

### R5. Les rôles et la hiérarchie MENA sont absents

Rôles actuels côté frontend:
- `PARENT`
- `ENSEIGNANT`
- `ATSEM`
- `DIRECTEUR`
- `ADMIN`

Indice:
- [src/app/core/auth/auth.models.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/auth/auth.models.ts)

Il manque la hiérarchie publique:
- inspecteur
- IEPP
- DRENA
- direction centrale
- supervision privée
- auditeur / contrôleur
- point focal DTSI / DESPS

Conséquence:
- Doniso est aujourd'hui pensé pour l'école.
- Pas encore pour le pilotage territorial et administratif du ministère.

### R6. Plusieurs zones du frontend restent centrées sur la maternelle

Le backend sait déjà modéliser primaire, collège, lycée. Mais des parties du frontend restent explicitement limitées à TPS/PS/MS/GS:
- référentiel
- sections
- acquis
- certaines vues dashboard

Indices:
- [src/app/features/referentiel/referentiel.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/referentiel/referentiel.component.ts)
- [src/app/features/sections/sections.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/sections/sections.component.ts)
- [src/app/features/acquis/acquis.component.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/features/acquis/acquis.component.ts)
- [../backend/src/sections/section.schema.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/sections/section.schema.ts)

Conséquence:
- Le discours "solution MENA" est prématuré si le produit visible reste surtout préscolaire.

### R7. Des endpoints institutionnels semblent fragiles ou incohérents

Le `JwtStrategy` retourne `req.user.ecoleId`, mais certains contrôleurs attendent `req.user.ecole_id`, notamment:
- `facility`
- `teacher-profile`

Indices:
- [../backend/src/auth/strategies/jwt.strategy.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/auth/strategies/jwt.strategy.ts)
- [../backend/src/facility/facility.controller.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/facility/facility.controller.ts)
- [../backend/src/teacher-profile/teacher-profile.controller.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/teacher-profile/teacher-profile.controller.ts)

Hypothèse la plus probable:
- ces endpoints peuvent casser ou retourner des comportements incohérents si le champ attendu n'existe pas dans `req.user`.

Conséquence:
- dangereux de promettre ces briques sans les stabiliser.

### R8. Une régression frontend est déjà visible

Résultat de test local:
- `1 test frontend échoué` sur l'authentification / connexion socket.

Constat associé:
- warnings asynchrones de `TranslationService`.

Indices:
- [src/app/core/auth/auth.service.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/auth/auth.service.ts)
- [src/app/core/auth/auth.service.spec.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/auth/auth.service.spec.ts)
- [src/app/core/services/translation.service.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/services/translation.service.ts)

Ce n'est pas un drame produit, mais c'est un signal de finition insuffisante pour un rendez-vous de haut niveau.

## 5.2 Orange — Écarts importants mais non bloquants

### O1. Pas d'accessibilité formelle

Le ministère parlera d'équité, inclusion, et parfois handicap. Or je n'ai pas trouvé:
- audit WCAG
- navigation clavier documentée
- lecteur d'écran validé
- mode haut contraste
- parcours handicap visuel / auditif

### O2. Offline encore trop limité pour les zones à connectivité variable

Le mode offline actuel met seulement en file certaines mutations critiques:
- présences
- pointage
- acquis
- appréciations

Indice:
- [src/app/core/interceptors/offline.interceptor.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/frontend/src/app/core/interceptors/offline.interceptor.ts)

Ce n'est pas encore un vrai mode "terrain dégradé" pour des écoles publiques ou zones moins connectées.

### O3. Pas de stratégie de déploiement territorial visible

Il manque au dossier:
- plan de formation des directeurs et enseignants
- support de proximité
- helpdesk
- SLA
- procédure de reprise après incident
- documentation d'exploitation

### O4. Incohérence de périmètre sur les types d'établissements

Le schéma école accepte:
- `prescolaire`
- `maternelle`
- `primaire`
- `college`
- `lycee`
- `mixte`

Mais les DTO de création / inscription n'autorisent que:
- `maternelle`
- `primaire`
- `college`

Indices:
- [../backend/src/schools/school.schema.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/schools/school.schema.ts)
- [../backend/src/schools/dto/create-school.dto.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/schools/dto/create-school.dto.ts)
- [../backend/src/schools/dto/register-school.dto.ts](/home/coulibaly/Bureau/ADAMA%20SYSTEMS/Ladoniso/backend/src/schools/dto/register-school.dto.ts)

Conséquence:
- le modèle dit "national" est plus large que les flux opérationnels réellement ouvrables.

### O5. Pas de gouvernance COGES, inspection, contrôle ou patrimoine MENA

Les sources officielles rappellent l'importance de la gouvernance scolaire et du pilotage du patrimoine. Doniso n'expose pas encore:
- workflows COGES
- inspection / visites
- suivi patrimoine éducatif au sens MENA
- circuits de validation territoriale

## 5.3 Vert — Améliorations souhaitables après le 1er rendez-vous

- Localisation plus pertinente pour la Côte d'Ivoire, y compris langues nationales selon le périmètre.
- Connecteurs ENT / SSO / annuaire public.
- BI nationale et tableaux croisés région / cycle / sexe / handicap / statut.
- Connecteurs de contenus pédagogiques et "Mon école à la maison".
- Module de formation continue des personnels.

## 6. Ce qu'il faut dire au ministre

## 6.1 Positionnement recommandé

Le bon message n'est pas:
- "Nous avons déjà la plateforme nationale."

Le bon message est:
- "Nous avons une plateforme déjà opérationnelle pour la gestion quotidienne des établissements, adaptée au contexte ivoirien, que nous proposons comme brique de terrain compatible avec la stratégie nationale de digitalisation."

## 6.2 Proposition de valeur institutionnelle

Doniso peut être présenté comme:
- une `brique établissement` pour la direction, les enseignants et les familles
- une `brique de fiabilisation des données`
- une `brique d'export et de remontée structurée`
- une `brique de relation école-famille`
- une `brique de suivi local` utile avant agrégation régionale / nationale

## 6.3 Ce qu'il ne faut surtout pas promettre

- remplacement du SIGE
- généralisation nationale immédiate
- conformité totale déjà acquise sans réserve
- couverture complète de tous les cycles et toutes les structures publiques

## 7. Ce qu'il faut absolument ajouter avant le 1er rendez-vous

## 7.1 Paquet minimal "présentation ministre"

À livrer avant la rencontre:

1. `Une note institutionnelle de 2 pages`
Contenu:
- problème adressé
- positionnement par rapport à la SNDECI
- articulation avec le SIGE
- proposition de pilote
- résultats attendus

2. `Une architecture et sécurité de 2 pages`
Contenu:
- hébergement réel
- chiffrement
- gestion des accès
- journaux
- sauvegardes
- plan de reprise
- localisation / transfert des données

3. `Un dossier conformité ARTCI`
Contenu:
- registre des traitements
- politique de confidentialité corrigée
- base légale par type de donnée
- traitement des données sensibles enfants / santé
- stratégie de transfert transfrontalier le cas échéant

4. `Un environnement de démonstration MENA-ready`
Contenu:
- branding sobre et institutionnel
- suppression des références visibles à l'abonnement
- jeu de données ivoirien crédible
- écran école, écran section, écran effectifs, écran statistiques, écran export

5. `Une console direction / institution`
Minimum:
- fiche établissement
- effectifs
- locaux
- complétude des données
- export STATMEN

## 7.2 Paquet produit prioritaire

Priorité rouge:
- Stabiliser `facility` et `teacher-profile` sur le champ `ecoleId`.
- Corriger le test frontend rouge.
- Refaire la politique de confidentialité.
- Masquer ou désactiver les écrans commerciaux en mode institutionnel.
- Exposer `STATMEN` et `facilities` côté frontend.

Priorité orange:
- Ajouter rôles `INSPECTEUR`, `IEPP`, `DRENA`, `SUPERVISION`.
- Ajouter écrans de pilotage multi-écoles.
- Ajouter import/export et mapping SIGE-ready.
- Formaliser accessibilité et mode offline renforcé.

## 8. Plan d'action recommandé

## 8.1 En 7 jours

- Corriger les incohérences critiques de conformité.
- Corriger les endpoints `ecoleId`.
- Corriger le test frontend rouge.
- Préparer une démo dédiée MENA.
- Produire une note de positionnement institutionnel.

## 8.2 En 15 jours

- Ajouter interface `STATMEN`.
- Ajouter interface `fiche établissement`.
- Ajouter interface `inventaire des locaux`.
- Ajouter indicateurs de complétude.
- Cacher les flux commerciaux dans le parcours démo.

## 8.3 En 30 jours

- Ajouter rôles territoriaux.
- Ajouter tableau multi-écoles.
- Ajouter export structuré pour interopérabilité SIGE.
- Ajouter dossier de sécurité et exploitation.

## 8.4 En 60 à 90 jours

- Pilote avec un petit groupe d'écoles.
- Mesure des indicateurs d'usage.
- Rapport d'impact.
- Référentiel de déploiement régional.

## 9. Démonstration idéale le jour du rendez-vous

Scénario recommandé de 8 à 10 minutes:

1. Création / fiche d'un établissement ivoirien.
2. Vue effectifs par cycle, sexe, nationalité, capacité.
3. Gestion des sections et affectation d'enseignants.
4. Présences / pointage / alertes d'assiduité.
5. Relation école-famille: messages, notifications, consentements.
6. Santé / données sensibles protégées.
7. Tableau de bord de complétude des données.
8. Export `STATMEN`.
9. Conclusion: "interopérable avec la gouvernance nationale, et non concurrent du SIGE".

## 10. Recommandation finale

### Si l'objectif est un premier échange politique

Vous pouvez y aller, à condition de présenter Doniso comme:
- un `socle opérationnel déjà fonctionnel`
- un `outil de pilotage local et de collecte de qualité`
- une `brique complémentaire de la stratégie nationale`
- un `candidat sérieux à un pilote`

### Si l'objectif est de demander une généralisation immédiate

Il faut d'abord:
- corriger la conformité
- sortir la démo institutionnelle
- exposer les briques gouvernance
- cadrer l'interopérabilité SIGE
- formaliser le dossier sécurité et exploitation

## 11. Synthèse courte pour prise de parole

Formulation recommandée:

> Doniso est déjà une plateforme opérationnelle de gestion d'établissement scolaire, adaptée au contexte ivoirien. Notre proposition n'est pas de remplacer les dispositifs nationaux existants, mais d'apporter une brique de terrain immédiatement utile pour la gestion locale, la relation école-famille, la qualité des données et la remontée structurée d'informations, dans un cadre aligné avec la SNDECI 2024-2028 et interopérable avec le SIGE.

## 12. Sources institutionnelles utilisées

### Sources officielles MENA / Gouvernement

- Mission du ministère, site officiel MENA:
  - https://www.education.gouv.ci/index.php/Ministere/mission
- SNDECI 2024-2028, document officiel PDF:
  - https://www.education.gouv.ci/assets/pdf/Document/Orientation/document_220.pdf
- Lancement officiel de la stratégie nationale de digitalisation, 24 octobre 2024:
  - https://www.gouv.ci/index.php/actualite/education-nationale-la-ministre-mariatou-kone-lance-la-strategie-de-transformation-digitale-2024-2028-dun-cout-de-2207-milliards-fcfa-2384
- SIGE remis officiellement le 10 juillet 2025:
  - https://www.education.gouv.ci/index.php/Activite/details/372
- Plateforme "Mon école à la maison":
  - https://www.education.gouv.ci/index.php/Activite/details/382

### Sources officielles ARTCI / conformité

- Lois de référence ARTCI:
  - https://www.artci.ci/index.php/textes-de-reference/lois.html
- Sensibilisation ARTCI à la loi 2013-450:
  - https://www.artci.ci/index.php?Itemid=101&catid=92&id=1066%3Aprotection-des-donnees-personnelles-l-artci-sensibilise-les-entreprises-du-secteur-prive-et-des-startups&option=com_content&view=article
- Exemples de décisions ARTCI sur transfert / transparence:
  - https://www.artci.ci/index.php/33-lois-et-ordonnances.html
  - https://www.artci.ci/index.php?Itemid=129&id=48&layout=blog&option=com_content&view=category

## 13. Notes importantes de datation

- Le document SNDECI 2024-2028 et plusieurs actualités de 2024-2025 citent `Prof. Mariatou Koné`.
- Le site officiel du ministère consulté le `17 mai 2026` affiche `Monsieur N'Guessan KOFFI` comme ministre.
- Votre dossier et votre présentation doivent donc utiliser le `titulaire actuel` au moment du rendez-vous.
