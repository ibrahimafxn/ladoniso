---
id: PERF-CHARGEMENT-2026-12-13
titre: Analyse et optimisation du chargement initial
date: 2026-12-13
---

# Chargement initial et stabilité du thème — 13 décembre 2026

## Constats et corrections

| Cause observée | Correction |
|---|---|
| Branding initial `null`, puis remplacement par un contexte Standard avant réponse HTTP | Restaurer le branding public exact de l'école dès la création de session ; revalider en arrière-plan |
| Absence de cache lors d'une première visite | Afficher immédiatement une palette neutre ; ne pas enregistrer le provisoire comme identité confirmée |
| Lecture des anciennes préférences globales dans `index.html` | Utiliser la clé école/compte dès le script précédant Angular |
| Progression globale basée sur le nombre de requêtes, avec temporisations d'affichage | Retirer le composant et l'interceptor global actifs ; conserver les états locaux réels |
| Synthèse du tableau attend la configuration d'année | Lancer les deux appels ensemble ; laisser l'API déterminer l'année active quand aucune période n'est précisée |
| Alertes attendent la liste des élèves | Charger les deux sources en parallèle puis associer les noms |
| Requêtes identiques simultanées de branding/profil/configuration | Partager seulement les lectures encore en cours, avec clé incluant l'autorisation et l'URL complète |
| Une navigation ou une sélection d'année laisse vivre l'ancien chargement | Annuler l'ancienne synthèse et les abonnements de la vue détruite |
| Fiche familiale Aurore chargée alors qu'elle est fermée | Charger son code à la première ouverture |
| Favicon téléchargé sans cache toutes les 30 secondes pour estimer le débit | Utiliser uniquement les événements et les informations de connexion du navigateur |
| Précache du service worker pendant l'affichage initial | Enregistrer après stabilisation, avec borne de 30 secondes |
| Nettoyage WebView attendu avant le bootstrap | Effectuer le nettoyage non critique en parallèle |

Le cache d'année est indexé par compte **et** école. Les réponses métier ne sont
pas conservées par le partage HTTP. Le cache de présentation ne contient que le
branding public ; il ne remplace aucun contrôle de session, de rôle ou de tenant.
La décision et les garanties sont précisées dans
[ADR-036](../06-conception/adr/ADR-036-demarrage-theme-et-chargement-progressif.md).

## Mesures navigateur

Scénario : route canonique du tableau directeur, session et données entièrement
fictives, branding connu et préférence personnelle Clair de lune. Chromium isolé,
profil neuf à chaque essai, API interceptée avec 250 ms de délai par réponse.
Les connexions externes sont bloquées et le service worker désactivé pour isoler
le chargement applicatif. Trois essais avant et trois après, puis un essai par
scénario complémentaire. Aucun appel n'est effectué sur les données de l'école.

| Observation | Avant | Après |
|---|---|---|
| Premier thème observé avec branding mémorisé | Standard vert dans 3 essais sur 3 | Clair de lune dans 3 essais sur 3 |
| Transition visuelle intermédiaire | Standard → Clair de lune | Aucune |
| Requête synthèse par rapport au lancement de la configuration d'année | +269, +261, +500 ms | −1, −4, −1 ms : appels parallèles |
| Composant de progression global | Présent | Absent |
| Erreurs JavaScript non interceptées | 0 | 0 |

Le délai minimal imposé par la dépendance à la configuration est supprimé.
L'apparition des compteurs est mesurée à 3 759 / 1 488 / 3 258 ms avant, et
1 210 / 1 067 / 2 154 ms après. Ces temps totaux restent exploratoires : la machine
partagée a une charge variable. Ils ne constituent ni un SLA ni une mesure du
serveur distant. Le lancement parallèle et la disparition du flash sont les
résultats directement vérifiés indépendamment de cette variabilité.

Scénarios complémentaires, sans erreur JavaScript :

- premier accès sans cache : neutre `#475569` → Clair de lune `#075f89`, sans Standard vert ;
- API de branding indisponible : le thème Clair de lune connu reste visible et les compteurs arrivent ;
- mobile 390 × 844 : Clair de lune dès le premier affichage observé et compteurs disponibles.

## Poids des ressources de production

Build Angular de production avec statistiques ; tailles brutes en ko décimaux.

| Ressource initiale | Avant | Après |
|---|---:|---:|
| JavaScript, imports statiques compris | 509,21 ko | 499,58 ko |
| CSS global | 283,63 ko | 305,24 ko |
| Ensemble initial | 792,84 ko | 804,82 ko |
| Transfert estimé par Angular | 188,45 ko | 186,68 ko |

Le JavaScript initial diminue de 9,63 ko, soit environ 1,9 %. Des évolutions CSS
concomitantes dans l'arbre de travail augmentent la feuille globale : ce lot
n'annonce donc pas une baisse du poids brut total. Le budget d'avertissement de
700 ko était déjà dépassé avant intervention ; le budget bloquant de 1 Mo reste
respecté. Un avertissement de taille concerne aussi le style du module Dossiers.
Les améliorations principales portent sur le chemin critique réseau et sur la
stabilité visuelle, pas sur une refonte du CSS global.

## Validation et reproduction

- 87 tests ciblés réussis : session, branding, préférences avant Angular,
  isolation des lectures, navigation, annulation et chargement du tableau,
  cache d'année et connexion passive du pied de page.
- Build de production réussi avec statistiques, sans modification des budgets.
- Contrôle documentaire et vérification des espaces du diff à exécuter avant commit.

Le [script de benchmark](../../../frontend/scripts/benchmark-startup.cjs) utilise
uniquement Node ≥ 22 et Chromium. Il lit deux builds, crée des profils temporaires,
intercepte les API et imprime les résultats détaillés en JSON.

```bash
# Conserver un build de référence avant de modifier le code.
cd frontend
NG_BUILD_MAX_WORKERS=2 npm run build -- --configuration production --stats-json --output-path /tmp/doniso-avant
# Après application des optimisations :
NG_BUILD_MAX_WORKERS=2 npm run build -- --configuration production --stats-json --output-path /tmp/doniso-apres
CHROME_BIN=/chemin/vers/chrome node scripts/benchmark-startup.cjs /tmp/doniso-avant/browser /tmp/doniso-apres/browser
```
