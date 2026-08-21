---
id: US-SEC-07
titre: Acceptation des politiques à la première connexion
epic: EPIC-SEC
priorité: Critique
points: 8
statut: En cours
sprint: Sx
persona: PERSONA-01
created: 2026-07-10
updated: 2026-07-10
---

# [US-SEC-07] Acceptation des politiques à la première connexion

## Story

**En tant qu'** utilisateur Doniso
**Je veux** lire et valider les politiques de confidentialité, sécurité et droits avant d'utiliser l'application
**Afin de** comprendre mes obligations et mes droits, et de fournir une preuve d'acceptation conforme ARTCI/RGPD.

## Critères d'acceptation

```gherkin
Given un utilisateur authentifié pour la première fois
When il tente d'accéder à son espace
Then l'application affiche un parcours obligatoire de lecture des politiques actives
And l'utilisateur ne peut accéder à son espace qu'après validation explicite
```

```gherkin
Given une politique active change de version ou d'empreinte
When un utilisateur ayant accepté l'ancienne version se reconnecte
Then une nouvelle acceptation est exigée pour la version active
```

```gherkin
Given une acceptation validée
When le DPO ou le RSSI audite le compte
Then l'acceptation contient userId, ecoleId, rôles, version, checksum, date, IP et user-agent
```

## Notes techniques

- Backend : module `policies` avec `policy_documents` et `policy_acceptances`.
- Frontend : guard `policiesGuard` sur les racines protégées et page `/politiques/validation`.
- Les politiques sont versionnées, signées par checksum SHA-256 et applicables par rôle.
- Les routes de validation restent accessibles sans `policiesGuard` pour éviter toute boucle.

## Exigences non fonctionnelles

| NFR           | Cible                                                 |
| ------------- | ----------------------------------------------------- |
| Sécurité      | Acceptation auditée, non modifiable par l'utilisateur |
| Conformité    | Traçabilité ARTCI/RGPD des versions acceptées         |
| Mobile        | Parcours mobile-first, CTA accessible au pouce        |
| Accessibilité | Texte clair, lecture progressive, contraste AA        |
