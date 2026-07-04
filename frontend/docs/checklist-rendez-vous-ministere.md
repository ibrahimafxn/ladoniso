# Checklist rendez-vous ministère - Doniso

Date de référence : 2026-05-20

Objectif : préparer Doniso pour un échange institutionnel avec le Ministère de l'Education Nationale et de l'Alphabétisation de Côte d'Ivoire, avec un positionnement de pilote terrain complémentaire au SIGE.

## 1. Positionnement à verrouiller

- [ ] Ne pas présenter Doniso comme un remplacement du SIGE.
- [ ] Présenter Doniso comme une brique terrain : gestion établissement, qualité des données, remontées structurées, relation école-famille.
- [ ] Demander un pilote encadré, pas une généralisation nationale immédiate.
- [ ] Utiliser la formulation : "Doniso fiabilise la donnée produite dans les établissements pour mieux alimenter le pilotage local, territorial et national."
- [ ] Préparer une phrase claire sur la complémentarité SIGE / STATMEN.
- [ ] Éviter le vocabulaire commercial visible : abonnement, trial, premium, paiement SaaS.

## 2. Go / No-Go technique

Critères minimum avant démonstration :

- [x] Backend TypeScript : `npx tsc --noEmit` passe.
- [x] Backend tests unitaires : `npm test -- --runInBand` passe.
- [x] Frontend TypeScript : `npx tsc --noEmit` passe.
- [x] Frontend tests unitaires : `npm test -- --runInBand` passe.
- [x] Build production frontend : `npm run build` passe.
- [x] Build production backend : `npm run build` passe.
- [ ] Démo connectée à un jeu de données ivoirien propre.
- [ ] Aucun écran cassé dans le parcours de démonstration.
- [ ] Aucun secret réel exposé dans les captures, logs ou jeux de données.

Derniers résultats vérifiés :

- Backend : 39 suites passées, 300 tests passés.
- Frontend : 20 suites passées, 100 tests passés.
- Build frontend : passe avec un warning de budget initial dépassé de 73.49 kB.
- Build backend : passe.

## 3. Démo ministère

Parcours cible de 8 à 10 minutes :

1. Connexion avec un profil institutionnel.
2. Vue nationale : écoles, élèves, enseignants, répartition par cycle, parité, DRENA.
3. Vue territoriale : filtre IEPP / DRENA, établissements suivis, ratios, signaux d'alerte.
4. Fiche établissement : agrément, code IEPP, région DRENA, type de gestion, effectifs.
5. Données école : sections, élèves, enseignants, locaux, présence.
6. Qualité des données : champs manquants, taux de complétude, établissements à corriger.
7. Export STATMEN ou aperçu SIGE.
8. Relation école-famille : SMS, messages, consentements, santé uniquement en exemple court.
9. Conclusion : pilote mesurable, réversible, complémentaire au SIGE.

Écrans à vérifier avant rendez-vous :

- [ ] `pilotage-national`
- [ ] `pilotage-territorial`
- [ ] `connecteur-sige`
- [ ] `config-ecole`
- [ ] `parametres-ecole`
- [ ] `sections`
- [ ] `eleves`
- [ ] `presences`
- [ ] `statmen` ou équivalent UI si exposé
- [ ] `confidentialite`

## 4. Données de démonstration

Le jeu de données doit être crédible pour la Côte d'Ivoire :

- [ ] Écoles avec villes ivoiriennes réelles.
- [ ] DRENA et IEPP renseignées.
- [ ] Types de gestion : public, privé laïc, privé confessionnel, communautaire.
- [ ] Cycles : préscolaire, primaire, collège, lycée, mixte.
- [ ] Élèves avec parité filles / garçons.
- [ ] Enseignants rattachés aux écoles.
- [ ] Sections et niveaux cohérents avec les cycles.
- [ ] Présences sur plusieurs dates.
- [ ] Locaux renseignés pour au moins 3 établissements.
- [ ] Données financières limitées ou masquées si le rendez-vous est ministériel.
- [ ] Données santé anonymisées et minimales.

Interdits :

- [ ] Aucun vrai enfant.
- [ ] Aucun vrai parent.
- [ ] Aucun numéro personnel réel.
- [ ] Aucun email personnel réel.
- [ ] Aucun document médical réel.

## 5. Conformité ARTCI et données enfants

Documents à produire ou mettre à jour :

- [ ] Politique de confidentialité alignée avec l'architecture réelle.
- [ ] Registre des traitements.
- [ ] Cartographie des données : élèves, parents, enseignants, santé, paiement, logs.
- [ ] Base légale par traitement.
- [ ] Durée de conservation par type de donnée.
- [ ] Procédure droit d'accès.
- [ ] Procédure rectification.
- [ ] Procédure suppression / anonymisation.
- [ ] Procédure opposition.
- [ ] Gestion du consentement image.
- [ ] Note sur les transferts hors Côte d'Ivoire, si applicable.
- [ ] Note sur l'hébergement cible : souverain, privé, cloud local ou hybride.
- [ ] Plan de sauvegarde et restauration.
- [ ] Plan de réponse incident.

Points sensibles à clarifier avant ministère :

- [ ] Où sont hébergées les données en production ?
- [ ] Qui est responsable de traitement ?
- [ ] Qui est sous-traitant ?
- [ ] Qui accède aux données santé ?
- [ ] Comment les accès sont audités ?
- [ ] Comment les données sont supprimées à la fin d'un pilote ?

## 6. Interopérabilité SIGE / STATMEN

À préparer :

- [ ] Mapping Doniso vers SIGE : école, élèves agrégés, enseignants, sections, locaux, présence.
- [ ] Mapping Doniso vers STATMEN.
- [ ] Export non nominatif pour le niveau ministère.
- [ ] Export école complet pour direction d'établissement.
- [ ] Journalisation des exports.
- [ ] Versionnement du format d'export.
- [ ] Mention claire : mapping provisoire à valider avec DTSI / DESPS.

À éviter :

- [ ] Promettre une compatibilité officielle sans validation technique MENA.
- [ ] Exporter des données nominatives au niveau national sans cadre écrit.
- [ ] Créer un silo concurrent du SIGE.

## 7. Pilote proposé

Proposition recommandée :

- [ ] Périmètre : 5 à 20 établissements.
- [ ] Zone : 1 IEPP ou 1 DRENA.
- [ ] Durée : 3 à 6 mois.
- [ ] Utilisateurs : directeurs, enseignants, supervision territoriale, point focal technique.
- [ ] Données : gestion établissement, présence, effectifs, locaux, exports.
- [ ] Canaux parents : SMS prioritaire, application en complément.
- [ ] Gouvernance : comité de suivi mensuel.
- [ ] Réversibilité : export des données et suppression à la fin du pilote si demandé.

Indicateurs de succès :

- [ ] Taux de complétude des fiches établissement.
- [ ] Taux de complétude des dossiers élèves.
- [ ] Délai moyen de remontée des effectifs.
- [ ] Taux d'utilisation par les enseignants.
- [ ] Nombre d'exports générés.
- [ ] Nombre d'anomalies de données détectées.
- [ ] Satisfaction directions.
- [ ] Satisfaction parents, si les parents sont inclus.
- [ ] Disponibilité technique.
- [ ] Temps moyen de résolution support.

## 8. Support et exploitation

À documenter avant pilote :

- [ ] Procédure création école.
- [ ] Procédure création comptes.
- [ ] Guide directeur.
- [ ] Guide enseignant.
- [ ] Guide superviseur IEPP / DRENA.
- [ ] Guide support niveau 1.
- [ ] Procédure incident sécurité.
- [ ] Procédure restauration sauvegarde.
- [ ] Fréquence des sauvegardes.
- [ ] Monitoring : health checks, métriques, alertes.
- [ ] SLA cible pour pilote.
- [ ] Canal support : téléphone, WhatsApp, email ou ticket.

## 9. Risques et réponses

Risque : "Le ministère a déjà le SIGE."
Réponse : Doniso ne remplace pas le SIGE. Doniso améliore la donnée de terrain avant remontée.

Risque : "Les écoles publiques ont peu de connectivité."
Réponse : prioriser PWA, Android, SMS et offline sur présence / pointage / collecte de base.

Risque : "Données enfants et santé sensibles."
Réponse : chiffrement, RBAC, audit, minimisation, registre de traitements, conformité ARTCI.

Risque : "Déploiement national trop ambitieux."
Réponse : proposer un pilote limité, mesurable et réversible.

Risque : "Solution privée perçue comme commerciale."
Réponse : activer un mode institutionnel sans abonnement visible et cadrer un pilote public.

## 10. Plan d'action court

Sous 7 jours :

- [ ] Exécuter build frontend et backend.
- [ ] Préparer jeu de données démo ivoirien.
- [ ] Masquer les écrans commerciaux dans le parcours ministère.
- [ ] Vérifier tout le scénario de démo.
- [ ] Corriger la politique de confidentialité.
- [ ] Rédiger la note institutionnelle de 2 pages.

Sous 15 jours :

- [ ] Finaliser UI d'export STATMEN / SIGE.
- [ ] Finaliser tableau qualité des données.
- [ ] Finaliser guide pilote.
- [ ] Finaliser dossier conformité ARTCI.
- [ ] Créer un support de présentation de 10 minutes.

Sous 30 jours :

- [ ] Tester pilote avec 1 à 3 écoles privées ou partenaires.
- [ ] Collecter retours utilisateurs.
- [ ] Mesurer les indicateurs d'usage.
- [ ] Ajuster le produit avant approche institutionnelle plus large.
