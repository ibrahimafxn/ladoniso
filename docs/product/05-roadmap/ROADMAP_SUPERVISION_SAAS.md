# Roadmap supervision SaaS DONISO

Date : 9 décembre 2026. Référence : [EPIC-ADM](../04-backlog/epics/EPIC-ADM-console-administration-plateforme.md).
Décision : [ADR-025](../06-conception/adr/ADR-025-supervision-saas.md).

| Lot | Livrable | Critères de sortie |
|---|---|---|
| 1 — Intégrité commerciale | Couverture effective, motifs de suspension, renouvellements, relances exactes | Un abonnement ancien ne coupe pas un renouvellement ; un paiement ne lève jamais une suspension de sécurité ; une seule relance par palier |
| 2 — Création multi-pays | Assistant mobile, profil pays versionné (CI/ML), année, invitation, reprise | Les paramètres pays sont appliqués côté serveur ; une création rejouée ne duplique rien ; une erreur est visible et reprenable ; aucun calendrier/référentiel officiel n’est inventé |
| 3 — Pilotage fiable | Territoires stables, KPI définis et horodatés, données de démonstration identifiées | Même périmètre et période ; aucune donnée absente transformée silencieusement en zéro |
| 4 — Exploitation et sécurité | MFA superadmin, opérations déclarées distinctes des preuves automatiques, suivi du provisionnement | Protection serveur ; erreur visible ; tâche relançable ; déclaration manuelle jamais présentée comme test automatique réussi |
| 5 — Recette | Tests métier, isolation multi-tenant, builds, cohérence documentaire | Renouvellement concurrent, invitation en erreur, année historique, territoire renommé, MFA non vérifiée testés |

## Parcours cible

Console : vue d'ensemble, écoles, abonnements, exploitation, sécurité/assistance, référentiels.
Création : identité → organisation territoriale → année et cycles → direction → récapitulatif.
Fiche école : préparation, accès et raison de suspension, données, abonnement, historique et actions de reprise.

## Invariants

- Les statuts commercial, préparation et accès sont indépendants. Les données historiques restent compatibles ; une ancienne suspension sans motif est considérée manuelle.
- Profil CI : français, XOF, Africa/Abidjan, DONISO par défaut ; catalogue pédagogique interne versionné. Dates proposées modifiables, non certifiées comme calendrier ministériel.
- Profil ML : français du Mali, XOF, Africa/Bamako, WhatsApp école obligatoire normalisé au format +223 suivi de 8 chiffres. Ce profil s’applique à toute école dont le pays est ML, pas à un nom d’école particulier. Les niveaux maliens et leurs référentiels restent à valider/configurer; aucune règle DRENA/IEPP n’est appliquée au Mali.
- Les classes, tarifs, capacités et références officielles exigent une saisie/validation ; pas de données de démonstration dans les statistiques commerciales par défaut.
- Les opérations doivent être idempotentes, traçables, protégées côté serveur et résistantes aux redémarrages.
- Les sauvegardes/restaurations sont réalisées par les services d'exploitation existants ; le navigateur ne peut pas fabriquer une preuve technique.

La roadmap école spécifique [DONISO × DS Dabo](../../mali/ROADMAP_DS_DABO.md) détaille les besoins publics de l’établissement et les lots d’un pilote au Mali. Le dossier [docs/mali](../../mali/README.md) contient aussi le support et l’inventaire fonctionnel.

## Recette et déploiement

Exécuter les tests ciblés puis les suites complètes et les tests d'isolation ; compiler les deux applications. Tester l'assistant à 360 px et sur desktop. Vérifier les scripts documentaires. Avant activation en production : examiner les abonnements historiques en chevauchement, les suspensions sans motif et les territoires historiques non résolus ; ne jamais corriger ces derniers par rapprochement approximatif.

## Livraison locale du 9 décembre 2026

Les lots applicatifs sont implémentés : assistant CI, reprise et invitations, couverture commerciale, archivage, garde-fous MFA et authentification récente, assistance lecture seule, annuaire paginé et indicateurs documentés. Vérification : 2 339 tests backend, 776 tests frontend et 125 tests d'isolation réussis ; compilation des deux applications et contrôle documentaire réussis. L'assistant est contrôlé à 360 et 1 440 pixels avec API simulée.

La mise en service cloud reste distincte : importer les valeurs privées, conserver la clé de données existante dans Render, vérifier les quotas des services gratuits, la persistance des révocations et la conservation des sauvegardes hors du service. Le PING Redis et l'accès au bucket R2 ont été vérifiés en lecture seule ; aucun envoi SMTP réel n'est réalisé par cette recette.
