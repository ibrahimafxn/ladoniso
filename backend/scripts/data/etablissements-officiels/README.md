# Referentiel des etablissements secondaires MENA

Source officielle : <https://www.education.gouv.ci/index.php/Reseaux/etablissement>

La page publie trois PDF :

- `colleges-publics.pdf` : liste des colleges publics.
- `lycees-publics.pdf` : liste des lycees publics.
- `etablissements-prives.pdf` : liste des etablissements prives.

## Regeneration

Depuis `backend/` :

```bash
npm run data:etablissements-officiels
```

Pour retélécharger les PDF avant extraction :

```bash
npm run data:etablissements-officiels -- --download
```

Le script utilise `pdftotext` et ne depend pas d'un nettoyage manuel.

## Sorties

Les fichiers generes sont dans `generated/` :

- `etablissements-officiels.json` : base structuree pour Doniso.
- `etablissements-officiels.csv` : export tableur.
- `rapport-etablissements-officiels.json` : volumes, repartitions et alertes de qualite.

## Modelisation

Chaque etablissement garde :

- son `codeDsps` ministeriel ;
- sa categorie de source (`college_public`, `lycee_public`, `secondaire_prive`) ;
- son type Doniso infere (`college`, `lycee`, `mixte`) ;
- son statut public/prive, regime, milieu urbain/rural ;
- sa DRENA normalisee quand elle est reconnue ;
- la localisation brute extraite du PDF ;
- une cle de dedoublonnage et des alertes de qualite.

La localisation brute est volontairement conservee : les PDF contiennent des cellules longues et des retours a la ligne issus d'Excel. Les champs incertains doivent donc rester auditables avant un import definitif en base MongoDB.
