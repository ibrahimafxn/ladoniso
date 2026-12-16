# Présentation DONISO — Clair de Lune

- [Présentation PDF, 8 pages](../../DONISO-Clair-de-Lune-Demonstration.pdf)
- [Présentation HTML responsive](presentation.html)
- [Archive des 19 captures](../../DONISO-Clair-de-Lune-Captures.zip)

## Démo de la direction pour 2026–2027

Dans **Dossiers d’inscription**, vérifier que les premières inscriptions sont ouvertes pour 2026–2027. La campagne 2027–2028 reste en préparation. Ouvrir les dépôts pour une autre année ferme immédiatement la campagne précédente et conserve les dossiers déposés. L’année scolaire active se règle séparément dans les paramètres de l’école. Elle détermine les classes et l’inscription définitive.

1. Filtrer les dossiers sur 2026–2027 et ouvrir un dossier `DEMO-CDL-2026`. Montrer les pièces et le justificatif de versement fictif.
2. Ouvrir **TPS Démo** puis la fiche d’un enfant. Montrer les coordonnées du responsable, les deux champs e-mail, les autorisations et la fiche santé.
3. Parcourir les présences, le suivi des repas, les acquis et le portfolio de la classe.
4. Filtrer les frais sur cette classe. Les lignes DÉMO et les reçus `DEMO-CDL-2026` sont inclus dans les totaux de l’école. Les données initiales représentent 7 760 000 FCFA dus, 3 935 000 FCFA réglés fictivement et 3 825 000 FCFA restant dus. Aucune transaction bancaire n’a eu lieu.
5. Dans **Agenda**, ouvrir la fête de Noël du 18 décembre 2026 à 9 h, heure d’Abidjan. Huit événements sont visibles par les familles de TPS Démo. La réunion de préparation du 16 décembre est réservée à l’équipe.
6. Dans **Messages**, retrouver la préparation du coin calme, la tenue de Noël et la lecture à deux voix du 14 janvier. Le compte de direction contient dix messages reçus et sept réponses ou initiatives dans les envois. Ces échanges simulés sont marqués DÉMO et déjà lus.
7. Dans **Présences**, ouvrir les deux mots de famille en attente des 1er et 2 décembre. Les PDF sont des spécimens. Accepter ou refuser une demande change son état et la retire de cette liste. Huit autres justificatifs couvrent quatre journées, à raison d’un par demi-journée.
8. Dans **Extra-scolaire**, afficher **DÉMO · Initiation à l’islam** le mercredi de 15 h 30 à 16 h. Trois enfants fictifs sur huit participent à cet atelier gratuit. Leur accord familial simulé de novembre est postérieur au dossier initial de septembre. Le suivi couvre les séances des 25 novembre, 2 et 9 décembre.

### Script dédié

Depuis `backend/`, lancer `npm run seed:clair-de-lune -- --dry-run` pour simuler la préparation ou vérifier la classe existante. Le [script de classe](../../../backend/scripts/seed-clair-de-lune-classe.cjs) vérifie l’école, la campagne et la grille publiée. L’option `--apply` crée les huit profils si la classe est absente. Une nouvelle exécution conserve les données existantes. Le marqueur `sourceDemo` vaut `clair-de-lune-tps-demo-2026-2027`. Les fichiers sont des spécimens ou des illustrations. Les comptes de démonstration utilisent des adresses fictives et des mots de passe aléatoires non communiqués.

Le [complément de vie scolaire](../../../backend/scripts/lib/clair-de-lune-vie.cjs) s’applique à la classe déjà créée, avec les appels de décembre 2026. Lancer `npm run seed:clair-de-lune -- --vie-scolaire --dry-run` depuis `backend/` pour contrôler les données. Remplacer `--dry-run` par `--apply` pour installer le scénario une seule fois. Cette option ajoute les échanges à la messagerie du compte administrateur de l’école, sans envoi externe ni notification. Une nouvelle exécution vérifie les données et conserve les décisions prises pendant la démo.

**Ne pas lancer le script général `seed:demo` sur cette école.** Il efface des données de l’établissement. Les profils fictifs et leurs frais doivent être distingués des données réelles lors des bilans et avant toute mise en production.

## Galerie ajoutée dans l’école

Cinq albums de deux photos : **anniversaire à l’école**, lecture et découverte,
ateliers créatifs, sport et motricité, jardin pédagogique. Les dix images
représentent des personnes fictives. Six ont été créées avec l’outil intégré
imagegen ; quatre proviennent de la bibliothèque IA Doniso.
Les [visuels, leur manifeste et les prompts](../../../backend/assets/clair-de-lune-gallery/README.md)
sont conservés dans le projet.

Accès local avec le compte direction de Clair de Lune :
<http://localhost:4200/groupe-scolaire-clair-de-lune/logiciel/galerie>.
Les objets et miniatures restent dans le stockage privé de cette école.

## Captures

| Capture | Parcours illustré |
| --- | --- |
| [01](01-galerie-albums-desktop.png) | Galerie des cinq albums, anniversaire à la une |
| [02](02-album-anniversaire-desktop.png) | Album d’anniversaire ouvert |
| [03](03-diaporama-desktop.png) | Diaporama plein écran |
| [04](04-galerie-albums-mobile.png) | Albums sur smartphone |
| [05](05-galerie-parent-mobile.png) | Galerie parent en vue Polaroïd |
| [06](06-presences-matin-desktop.png) | Appel du matin sur ordinateur |
| [07](07-presences-apres-midi-desktop.png) | Appel de l’après-midi sur ordinateur |
| [08](08-presences-matin-mobile.png) | Appel du matin sur smartphone |
| [09](09-presences-apres-midi-mobile.png) | Appel de l’après-midi sur smartphone |
| [10](10-agenda-sorties-desktop.png) | Agenda des sorties côté direction |
| [11](11-agenda-sorties-parent-mobile.png) | Agenda des sorties côté parent |
| [12](12-sante-parent-mobile.png) | Dossier santé parent avec informations fictives |
| [13](13-cantine-parent-mobile.png) | Repas et retours de cantine |
| [14](14-messagerie-parent-mobile.png) | Messagerie école–famille |
| [15](15-espace-parent-mobile.png) | Espace parent sur smartphone |
| [16](16-espace-parent-desktop.png) | Espace parent sur ordinateur |
| [17](17-paiements-parent-mobile.png) | Frais, reste à payer et transactions fictives |
| [18](18-paiements-suivi-direction.png) | Tableau de suivi des paiements direction |
| [19](19-paiements-detail-direction.png) | Liste des frais et statuts de règlement |

## Ce qui est réel et ce qui est simulé

Les dix photos de démonstration sont réellement ajoutées dans la galerie de
Clair de Lune, avec un marquage explicite dans les albums et légendes.
Aucun enfant, aucune classe et aucun autre établissement n’ont été modifiés.
Aucune notification aux familles n’a été envoyée.

Les captures montrent la vraie interface Angular, dans un profil Chromium
isolé. Les API ont été remplacées dans cet aperçu par des données fictives :
élèves, présences, santé, repas, messages, sorties, indicateurs, frais et
transactions. Ces informations ne sont pas insérées dans les dossiers réels.
Aucune transaction financière ni annonce de sortie n’a été déclenchée.

Les montants des exemples sont cohérents : **107 000 FCFA dus**, **80 000 FCFA
encaissés** et **27 000 FCFA restants**. Ce sont des chiffres de démonstration,
pas les comptes de Clair de Lune. Les paramètres et frais de paiement réels
restent ceux du fournisseur et de l’école.

La compilation de production a réussi. Les parcours existants vérifiés
comptent 53 tests frontend et 45 tests de galerie backend réussis. Les captures
ont aussi été contrôlées à 390 et 1440 pixels, sans débordement horizontal.

## Déroulé conseillé, 5 minutes

1. Ouvrir le tableau de bord parent : les informations principales sont regroupées.
2. Montrer l’album anniversaire et le diaporama.
3. Parcourir la messagerie, la cantine et le dossier santé.
4. Ouvrir l’agenda des sorties et le suivi des paiements parent.
5. Terminer côté direction par les deux appels et le suivi des règlements.
