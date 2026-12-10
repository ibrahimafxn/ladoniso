---
id: ADR-031
titre: Modification explicite du lien du portail école
statut: Accepted
date: 2026-12-10
---

# Modification explicite du lien du portail école

## Décision

Le formulaire de modification expose `slug` séparément du nom, avec un aperçu du lien `/login/:slug`. Modifier uniquement le nom conserve le lien existant. Une modification explicite du slug est réservée au SUPER_ADMIN via le DTO de supervision et reste soumise à une session complète et récente. Le DTO directeur ne l'expose pas.

Le serveur exige 3 à 80 caractères, lettres minuscules, chiffres et tirets simples. Les segments réservés de l'application sont refusés. Une vérification préalable détecte les doublons, puis l'index unique MongoDB protège les écritures concurrentes ; une collision produit un conflit HTTP 409. Le champ vide du formulaire conserve le lien existant. Le récapitulatif précise que changer le lien rend l'ancien portail indisponible : aucune redirection historique n'est introduite.

Cette décision précise [ADR-027](ADR-027-modification-ecoles-supervision.md) : le slug reste stable par défaut mais peut être modifié volontairement. Les autorisations métier continuent de dépendre de l'identifiant d'école signé, jamais du seul nom ni du slug fourni par le navigateur.

## Validation

Tests de format, segments réservés, préremplissage, conservation au renommage et payload explicite. Le scénario réel sur MongoDB temporaire vérifie le nouveau portail, le refus de l'ancien lien, les doublons, une course entre deux écoles et le refus de modifier le slug via les paramètres directeur.
