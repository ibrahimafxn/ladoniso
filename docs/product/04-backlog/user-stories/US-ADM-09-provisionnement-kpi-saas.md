---
id: US-ADM-09
titre: Provisionnement ivoirien et intégrité du pilotage SaaS
epic: EPIC-ADM
priorité: Critique
points: 13
statut: Fait
persona: PERSONA-08
---

# Provisionnement et pilotage du SaaS

Référence : [roadmap supervision](../../05-roadmap/ROADMAP_SUPERVISION_SAAS.md), [ADR-025](../../06-conception/adr/ADR-025-supervision-saas.md).

## Critères d'acceptation

- Assistant mobile en cinq étapes ; profil CI, année persistée, programmes des cycles choisis et classes facultatives.
- Clé de création unique ; pas de doublon après rejeu ; échec de préparation visible et reprenable.
- Invitation persistée, suivie et réessayée après échec SMTP ; pas de mot de passe provisoire conservé.
- Rattachements territoriaux par identifiants ; retrait du référentiel sans destruction des références historiques.
- Un ancien abonnement expiré ne coupe jamais une couverture valide ; un paiement ne lève qu'une suspension de facturation.
- Renouvellement sérialisé par école, relances aux seuls paliers exacts et protection contre les envois concurrents.
- Revenu normalisé sur 30 jours explicitement distingué du MRR ; démonstrations exclues des statistiques commerciales.
- Effectifs historiques issus des admissions ; résultats pondérés par élève ; sources et limites affichées.
- MFA superadmin obligatoire, authentification récente pour actions sensibles, assistance en lecture seule par défaut.
- Archivage réversible conservant les données ; aucune réactivation automatique d'une archive.
- Déclarations d'exploitation séparées des preuves automatiques ; sonde de disponibilité réelle.

## Validation

Tests de persistance sur base éphémère, tests des gardes serveur, tests de l'assistant, tests d'isolation, builds et contrôles documentaires. Recette de déploiement distincte : Redis et S3 privés doivent être réellement configurés ; aucune valeur fictive ne doit permettre une ouverture en production.

Recette locale : 2 339 tests backend, 776 frontend, 125 tests d’isolation réussis. La mise en service sur Render et ses contrôles d’exploitation sont suivis séparément dans le guide de déploiement.
