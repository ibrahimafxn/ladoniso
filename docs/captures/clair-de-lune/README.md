# Présentation DONISO — Clair de Lune

- [Présentation PDF, 8 pages](../../DONISO-Clair-de-Lune-Demonstration.pdf)
- [Présentation HTML responsive](presentation.html)
- [Archive des 19 captures](../../DONISO-Clair-de-Lune-Captures.zip)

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
