# Clair de Lune · Démonstration à la direction

**TPS Démo · 8 enfants fictifs · 1er septembre au 16 décembre 2026**

[Présentation illustrée hors ligne](../frontend/src/assets/demo-tps.html) · [Fiche des indicateurs](Clair-de-Lune-KPI.pdf) · [Exemple de bulletin TPS](Clair-de-Lune-Bulletin-TPS.pdf)

Pour projeter la démo, ouvrir le fichier HTML dans un navigateur. Les onglets **Direction**, **Enseignant** et **Parent** montrent les mêmes situations sous trois angles. Les indicateurs sont figés au dernier contrôle. Les dialogues sont reconstitués. Le fichier est un support public anonyme en lecture seule et fonctionne sans connexion. Le lien **Présenter TPS Démo** dans le tableau de bord de Clair de Lune, le nouveau bulletin et le contrôle manuel des frais nécessitent la version mise à jour de DONISO.

> « Prenons une absence signalée par une famille. Où la retrouve-t-on dans l’appel, le déjeuner et le tableau de bord ? »

Choisir l’année 2026-2027 et **TPS Démo** dès que le filtre est disponible. L’école contient aussi deux profils sans marqueur de démo. Les écrans d’établissement peuvent inclure d’autres classes ou années. Éviter de projeter les listes non filtrées. Les exemples ci-dessous montrent comment vérifier les calculs sur des données fictives. Ils ne mesurent ni la fréquentation réelle de l’école ni la qualité des saisies sur le terrain.

## Parcours en huit minutes

| Durée | Écran et action | Ce que la direction peut vérifier |
|---|---|---|
| 1 min 30 | Dans **Messages**, ouvrir « Absence du vendredi 11 décembre ». Passer à **Présences**, matin puis après-midi, le 11/12. | Mahan Coulibaly (Démo) est absent toute la journée. Les deux demi-journées sont justifiées. Le tableau de bord compte 14 présences sur 16 et affiche 88 % après arrondi. |
| 1 min | Dans **Cantine**, sélectionner les menus archivés, puis l’historique. Dans **Repas**, retrouver le 11/12. | Un seul menu par jour pour l’école. Mahan est marqué absent. Aucun repas consommé, pointage ou compte rendu de journée ne lui est attribué ce jour-là. Le score nutritionnel à zéro est une valeur par défaut sans évaluation. |
| 1 min | Dans **Pointage**, ouvrir l’historique des 1er et 2 décembre. Comparer avec **Vie quotidienne** et **Gestion des sorties**. | Sahi Dago arrive à 11 h 45 le 1er et déjeune à l’école. Mariam Sangaré repart à 12 h 40 le 2, après le repas et sans sieste. La liste des adultes autorisés est distincte de l’heure de départ. |
| 1 min | Dans **Agenda**, montrer le potager du 24/09, la bibliothèque du 15/10, le jardin des senteurs du 19/11 et la fête prévue le 18/12. | Les trois sorties ont eu lieu dans le scénario. La fête reste au programme. Rechercher la question sur l’arrosoir dans le fil du potager depuis le compte enseignant ou parent concerné. |
| 1 min | Dans **Extra-scolaire**, ouvrir « Éveil musical et percussions », puis la séance du jeudi 10/12. | Cinq places prises et une demande en attente. Souleymane Glah, absent en classe, est également absent à l’atelier. Les deux ateliers réunissent huit inscriptions pour treize places, soit 62 %. Un enfant peut avoir plusieurs inscriptions. |
| 1 min | Dans **Évaluations**, sélectionner T1 et comparer les 18/09, 22/10 et 04/12. Ouvrir **Acquis** et le carnet. | Deux gestes observés à trois reprises chez huit enfants donnent 48 évaluations. Les niveaux 3 et 4 sur 4 indiquent un geste autonome dans cet exercice. On passe de 0 à 6 puis 11 sur 16. Le bilan de compétences porte sur huit compétences par enfant. Ouvrir **Bulletin de progression** et choisir Sahi Dago en T1. Le PDF montre quatre acquis et quatre compétences en cours, sans moyenne ni classement. |
| 1 min 30 | Dans **Frais**, ouvrir la mensualité de décembre de Kouakou Yapi. Montrer les deux versements de 42 500 FCFA et le reçu fictif `DEMO-CDL-2026-COMP-12`. | Les deux versements soldent 85 000 FCFA. Sahi a aussi soldé novembre le 7 décembre. Le contrôle réconcilie chaque ligne de frais avec ses reçus. Dans le tableau de bord, cliquer sur **Vérifier maintenant**. Montrer l’heure UTC, le nombre d’écarts et la distinction entre échéances dues et total annuel. |

**Agenda illustré** — Les 21 événements du scénario, y compris les rendez-vous programmés jusqu’en mars 2027, ont une couverture. Dans le compte enseignant, montrer la conteuse du 7 octobre, le marché du 6 novembre et la répétition du 14 décembre. Le parent voit 20 événements. La préparation du 16 décembre est réservée à l’équipe. Ces [illustrations fictives](../backend/assets/clair-de-lune-gallery/agenda/README.md) ne documentent aucune sortie réelle.

Les 49 messages comprennent les 17 échanges initiaux avec la direction et 32 nouveaux messages entre l’enseignante et les parents fictifs. Chaque boîte affiche ses propres échanges. Le complément conserve les accès existants et ne déclenche aucun envoi de notification, SMS ou courriel.

## Refaire les calculs devant la direction

| Mesure | Calcul sur TPS Démo |
|---|---|
| Assiduité | 72 jours × 8 enfants × 2 appels = 1 152 demi-journées. 1 114 présences, 30 absences non justifiées à ce stade et 8 justifiées. Le taux arrondi est de 97 %. Les 25 retards comptent parmi les présences. |
| Cantine | 576 saisies individuelles = 450 repas complets + 98 partiels + 10 non consommés + 18 absences. Pour les 558 journées de présence individuelle, on retrouve autant de suivis et de pointages. Les 144 actions de menu couvrent 72 créations et 72 archivages. |
| Acquis | 38 acquis et 26 en cours sur 64 appréciations de compétences, soit 59 % acquis. |
| Recouvrement annuel | 48 reçus confirmés pour 4 020 000 FCFA sur 7 760 000 FCFA engagés, soit 52 % sur le tableau de bord. |
| Recouvrement à date | 3 595 000 FCFA affectés aux 4 360 000 FCFA échus, soit 82 %. Le reste échu est de 765 000 FCFA. Les 425 000 FCFA d’avance concernent des échéances futures. |

Pour terminer, demander quelle décision la direction souhaite prendre. Pour une relance, retenir les 765 000 FCFA échus et vérifier les familles concernées. Le solde annuel comprend aussi les mois à venir.

## Scripts de reproduction et de contrôle

Depuis la racine du projet, avec l’environnement de développement DONISO configuré et MongoDB compatible avec les transactions.

```bash
cd backend
npm run check:clair-de-lune
npm run check:clair-de-lune -- --fiche
npm run seed:clair-de-lune:historique
npm run seed:clair-de-lune:historique -- --apply
npm run seed:clair-de-lune:images
npm run seed:clair-de-lune:images -- --apply
```

- **Contrôle** en lecture seule sur la dernière journée installée. Il vérifie le contenu du complément, recalcule les KPI et interroge les services du tableau de bord, de la cantine, des activités et des frais. L’option `--fiche` régénère la fiche des indicateurs et le fichier HTML avec quatre illustrations intégrées après succès. Le bulletin individuel s’exporte depuis DONISO. La console distingue les agrégats de classe et ceux de l’école.
- **Simulation** par défaut pour le remplissage. Le calendrier du scénario exclut les week-ends, les fermetures configurées et une pause fictive du 26 au 30 octobre. Aucune fermeture n’a été ajoutée au calendrier de l’école. Les journées complètes sont prises en compte après 16 h 30 à Abidjan, jusqu’au 17 décembre inclus. La fête du 18 a un horaire particulier. Les chiffres ci-dessus correspondent au contrôle du 16 au soir.
- **Écriture** uniquement avec `--apply`. Le script complète le scénario de décembre déjà installé par les étapes classe et vie scolaire. Il exige l’école, la classe, les huit profils, les autorisations et les volumes initiaux attendus. Il pose le marqueur `historique-tps-t1-v1` sur les ajouts. Les deux mises à jour de frais sont conditionnées aux soldes initiaux fictifs. Aucun service d’envoi ou de règlement externe n’est appelé. Une collision annule la transaction. Un contenu modifié est signalé, sans écrasement.
- **Images** après installation du trimestre, avec le stockage MinIO configuré. Le script conserve les cinq couvertures initiales et complète les 16 autres. Il relit les objets avant de rattacher les fichiers en une transaction MongoDB. Si le transfert est interrompu, une relance peut reprendre les fichiers identiques. Une fois la galerie complète, la commande sans option contrôle aussi les accès enseignant et parent.
- **Test isolé** avec `node scripts/clair-de-lune-historique.test.cjs` depuis `backend`. Un replica set temporaire reproduit une collision, l’annulation des écritures, une relance et une altération volontaire. Ne jamais utiliser un nettoyage général sur cette école.
