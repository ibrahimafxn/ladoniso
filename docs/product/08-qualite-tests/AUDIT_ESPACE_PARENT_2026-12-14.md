---
id: AUDIT-PARENT-2026-12-14
titre: Espace parent et préparation de la mise en production
date: 2026-12-14
---

# Espace parent — 14 décembre 2026

## Corrections et points de contrôle

| Parcours | Comportement attendu après correction |
|---|---|
| Accueil et navigation | Le bouton Accueil ouvre le tableau de bord de l’école. La bannière de bienvenue reste sur cette page. Le carnet du secondaire est accessible depuis l’espace parent. |
| Famille avec plusieurs enfants | Un lien ne sélectionne un enfant que si l’API le renvoie pour ce compte. Les lectures de l’ancien enfant sont annulées. Les résumés, le choix mémorisé et les guides sont supprimés du stockage local à la déconnexion. |
| Absence et santé | Une réponse tardive ne doit pas écraser un nouveau brouillon. Une fiche indisponible est signalée, les autres restent accessibles. Une fiche vierge renvoyée par l’école reste éditable selon les droits. |
| Paiement | La production attend la tarification du serveur. Aucun arrondi supplémentaire sans commission à la charge de la famille. Le choix de l’enfant et des frais est bloqué pendant la confirmation. Le retour distingue une référence absente, une vérification indisponible et un paiement en attente. |
| Journal, bulletins et bilan | L’année scolaire active remplace la valeur figée. Les publications d’une même classe sont partagées entre enfants. Les rubriques disponibles restent lisibles si une autre échoue. |
| Cantine et activités | La liste de cantine affiche 15 entrées à la fois. Les activités suspendues et les listes d’attente restent consultables et sont exclues du planning. |

## Consommation et compromis

- L’accueil charge le résumé du seul enfant sélectionné. Les badges des autres enfants se remplissent à la consultation. Le menu classique ne relance plus les lectures des élèves et des classes.
- L’aperçu de la galerie prépare les liens de quatre médias au maximum. Le comptage hebdomadaire utilise directement la base. Pour conserver le nombre de notifications non lues, le serveur lit encore les identifiants de tous les médias concernés.
- Le journal affiche 20 entrées par série. Cela limite le rendu. Le volume initial des historiques renvoyés par les API reste à mesurer sur les grandes familles.
- La présentation Aurore évite les appels propres à la vue classique. Le bilan hebdomadaire et l’assistant se chargent à l’approche de la zone visible.
- Le build de production représente 805,22 ko initiaux, soit 187,12 ko de transfert estimé par Angular. Deux avertissements demeurent sur le budget initial de 700 ko et les styles de la page Dossiers de 32,25 ko pour un budget de 32 ko. Les seuils restent inchangés.

## Résultats locaux

| Contrôle | Résultat |
|---|---|
| Frontend complet | 886 tests réussis dans 104 suites |
| Backend ciblé | 444 tests réussis dans 18 suites |
| E2E backend avec MongoDB temporaire | 290 tests réussis dans 5 suites |
| Compilation de production et typage backend | Réussis, avec les deux avertissements de taille indiqués plus haut |

Les contrôles Chromium utilisent une famille fictive de deux enfants et des réponses HTTP simulées. Les vérifications couvrent notamment le passage du premier au second enfant, la conservation du choix sur Paiements, le retour à l’accueil et la fiche familiale Aurore. Les mesures de largeur portent sur 390, 768 et 1 280 pixels. La tablette et l’ordinateur ont servi au contrôle de l’accueil et des paiements.

## Vérifications reproductibles

Dans le dossier frontend, exécuter `npm test -- --runInBand` puis `npm run build -- --configuration production`.

Dans le dossier backend, les tests nécessitent que MongoDB temporaire puisse ouvrir un port local.

```bash
npm test -- --runInBand 'parent|galerie|famille|cinetpay|paiements-mobile|portail-famille|dossiers.service|sante.service|tenant-accounts.int'
npm run test:e2e -- --runInBand --forceExit
```

Le test d’édition d’école distingue un courriel déjà utilisé par un parent dans la même école d’un compte indépendant dans une autre école, conformément à [la décision sur les comptes par école](../06-conception/adr/ADR-034-comptes-par-ecole.md). La règle métier du serveur n’a pas changé.

## Recette à réaliser en préproduction

1. Utiliser deux comptes de test et deux écoles, dont une famille avec des enfants de cycles différents. Tester également une famille sans enfant inscrit et un dossier refusé.
2. Depuis un téléphone Android et un iPhone, vérifier les liens de notification, le changement de compte, la reconnexion, les pièces jointes, le téléchargement des PDF et la fermeture du profil.
3. Couper la connexion pendant une lecture de santé et de frais. Restaurer le réseau et réessayer. Vérifier le nom de l’enfant, le montant et l’absence de données de l’autre compte.
4. Avec le prestataire en environnement de test, vérifier une transaction acceptée, un abandon et une confirmation différée. Rapprocher le reçu, le solde de l’école et le montant affiché au parent.
5. Contrôler les notifications sur appareil, les médias signés et le cache après mise à jour de la PWA. Mesurer les temps de chargement et la mémoire sur un téléphone peu puissant avec un historique volumineux.
