---
id: ADR-033
titre: Disponibilité du serveur indépendante du relais SMTP
statut: Accepted
date: 2026-12-11
---

# Disponibilité du serveur indépendante du relais SMTP

## Problème

Une erreur de vérification SMTP en production arrêtait Nest avant l'ouverture du port Render. Les écoles perdaient l'accès au logiciel pour une panne ou un refus d'authentification du fournisseur de courriel.

## Décision

La vérification SMTP de démarrage reste exécutée en production, avec les délais bornés existants. Un échec est enregistré et journalisé avec une catégorie non sensible, mais ne bloque pas le serveur. Le contrôle strict reste possible uniquement par choix explicite `SMTP_REQUIRE_ON_STARTUP=true`, dans le fichier `.env` unique. La validation structurelle de production continue d'exiger la configuration SMTP : la tolérance porte sur la disponibilité du fournisseur, pas sur l'absence de secrets.

Toutes les méthodes d'envoi passent par une méthode commune. Un échec produit une exception explicite et met à jour l'état de disponibilité. Un envoi ultérieur réussi rétablit l'état sans redémarrage. Le fournisseur est sollicité normalement lors d'un envoi autorisé : aucune relance automatique de messages n'est ajoutée, ce qui évite les doublons en cas de réponse ambiguë. Le panneau de campagne affiche une indisponibilité connue et les échecs restent visibles sur les dossiers et dans l'audit existant.

Les catégories publiques sont connexion indisponible, authentification refusée et IP Brevo non autorisée (525). Les réponses brutes du fournisseur et les identifiants SMTP ne sont pas exposés. Le diagnostic peut utiliser `transporter.verify()` sans envoyer de message. Le déblocage d'une IP reste une action dans le compte Brevo de l'opérateur.

## Validation

Tests de démarrage tolérant, option stricte explicite, refus d'envoi et rétablissement après succès. La configuration et le secret restent dans le `.env` racine, selon [ADR-029](ADR-029-source-unique-env.md).
