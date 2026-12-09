---
id: ADR-025
statut: Accepted
date: 2026-12-09
---

# Supervision SaaS : préparation, couverture et preuves

## Décision

Conserver le statut d'accès historique pour compatibilité et ajouter un motif de suspension explicite : manuel/sécurité ou facturation. Une opération commerciale ne peut lever qu'un blocage de facturation. La couverture est déterminée par les dates et le statut des abonnements, indépendamment de leur ordre de création. Le revenu normalisé sur 30 jours est distinct du revenu récurrent contractualisé.

La création d'école applique un profil pays versionné et conserve un état de provisionnement. Une clé de création unique permet la reprise ; les tâches ne remplacent pas une personnalisation existante. Les invitations sont enregistrées avant envoi et peuvent être réessayées. Les relations territoriales reposent sur des identifiants stables, les libellés historiques sont conservés sans rapprochement approximatif.

La MFA est obligatoire pour SUPER_ADMIN. Les preuves déclarées manuellement sont identifiées comme telles et ne valent jamais une exécution automatique vérifiée. Les KPI indiquent date, période, méthode et limites ; une agrégation ne certifie pas l'intégrité cryptographique d'un journal.

## Conséquences

Les suspensions historiques sans motif ne sont jamais levées automatiquement. Les calendriers initiaux sont des modèles à valider. Les données de démonstration sont identifiées explicitement. Les recettes doivent tester les échecs et les reprises, pas seulement les parcours nominaux.
