---
id: ADR-018
titre: Modèle de données du dossier de scolarité (inscription & réinscription)
date: 2026-08-15
statut: Accepted
décideurs: [CdP/PO Doniso]
consultés: [Direction Ladonisô (documents source), DPO (à confirmer sur les durées de conservation)]
informés: [Équipe dev backend, équipe dev frontend]
---

# ADR-018 — Modèle de données du dossier de scolarité

## Contexte

La directrice de Ladonisô a transmis six documents (`docs/Bintou/`, MAJ juin 2026) : dossiers d'inscription et de réinscription pour la crèche et pour la maternelle-élémentaire, règlement intérieur et grille tarifaire. Leur analyse a révélé onze écarts avec le module `inscriptions` existant, dont trois pertes de données déjà en production.

Trois forces s'exercent sur la décision :

1. **Fonctionnelle** — le module ne connaît que la réinscription, alors que la première inscription a d'autres pièces et d'autres tarifs (+20 000 FCFA de droits d'entrée à tous les niveaux).
2. **Réglementaire** — le dossier papier porte trois signatures séparées (fiche médicale, autorisations diverses, engagement financier), c'est-à-dire trois consentements de nature juridique différente, révocables indépendamment. C'est la granularité qu'attend l'ARTCI ; le modèle actuel les écrase en un seul booléen.
3. **Technique** — le dossier est stocké dans un champ unique chiffré (`donneesChiffrees`). La protection est réelle, mais elle interdit toute recherche, tout comptage, toute correction partielle et tout effacement ciblé, et elle a laissé se creuser une perte de 24 champs collectés mais jamais persistés.

Trois questions de conception devaient être tranchées.

---

## Question 1 — Où vit la donnée du dossier ?

### Options envisagées

#### Option 1 : Conserver le blob chiffré unique et l'enrichir
- ✅ Aucune migration ; protection maximale par défaut ; simple à écrire.
- ❌ Aucune recherche, aucune statistique, aucun effacement ciblé possible.
- ❌ La déconnexion entre ce qui est collecté et ce qui est exploité se reproduira à chaque évolution du formulaire — c'est exactement la cause des 24 champs perdus.
- ❌ Exposition maximale à la lecture : `detailReinscription()` déchiffre tout, pour tout profil ADMIN ou DIRECTEUR.

#### Option 2 : Tout en clair, protection par le seul contrôle d'accès
- ✅ Requêtable, simple, performant.
- ❌ Inacceptable sur les données de santé, incompatible avec le positionnement ARTCI du produit.

#### Option 3 (retenue) : Blocs structurés, chiffrement au champ
- ✅ Les données catégorielles (niveau, formule, statut, indicateurs) restent en clair et redeviennent requêtables.
- ✅ Les données sensibles (santé nominative, situation familiale, coordonnées de tiers) sont chiffrées individuellement.
- ✅ Effacement ciblé possible : on peut purger la santé sans détruire la preuve administrative.
- ✅ Le projet applique déjà ce pattern dans `SanteSubdoc` et le documente dans `VulnerabiliteSubdoc`.
- ❌ Migration nécessaire des dossiers existants (déchiffrement puis reventilation).

### Décision

**Option 3.** Le chiffrement descend du document au champ. La règle de classement : est chiffré ce qui identifie une personne dans sa vie privée ou sa santé ; reste en clair ce qui sert à instruire, filtrer et compter.

---

## Question 2 — Le dossier et la fiche élève sont-ils le même objet ?

Aujourd'hui ils sont confondus : la validation d'un dossier **écrase** la fiche élève, et ce qui n'est pas écrasé est perdu.

### Options envisagées

#### Option 1 : Le dossier alimente la fiche puis disparaît fonctionnellement
- ✅ Modèle simple, une seule source à consulter.
- ❌ Perd la valeur probante de l'acte : on ne sait plus ce qui a été déclaré, ni quand, ni par qui.
- ❌ Une correction de fiche efface l'historique de la demande.

#### Option 2 (retenue) : Séparer l'acte administratif des objets vivants
- ✅ Le **dossier** est daté, instruit, opposable, rattaché à une année : il ne change plus après décision.
- ✅ Les **fiches vivantes** (élève, médicale, habitudes) traversent les années et sont mises à jour par l'équipe au fil de l'eau.
- ✅ Résout le cas de la fiche d'habitudes crèche : un enfant qui portait des couches en septembre n'en porte plus en mars ; figer l'information dans le dossier la rend fausse dès le premier trimestre.
- ❌ Deux objets à tenir cohérents ; le dossier alimente la fiche à la validation, sans la remplacer.

### Décision

**Option 2.** Un dossier n'est pas une fiche élève, et une fiche élève n'est pas un dossier.

**Acte administratif** : `dossiers_scolarite`, `pieces_justificatives`, `engagements_financiers`, `consentements`.
**Objets vivants** : `Eleve`, `fiches_medicales`, `fiches_habitudes`, `foyers`, `periodes_adaptation`.
**Référentiels versionnés** : `campagnes_inscription`, `grilles_tarifaires`, `documents_ecole`.

Conséquence directe : un consentement référence la **version** du document acceptée. Une mise à jour du règlement intérieur ne modifie jamais rétroactivement ce qu'un parent a signé.

---

## Question 3 — Les montants sont-ils calculés ou stockés ?

La grille tarifaire propose trois modes de paiement pour six couples catégorie × formule. La tentation naturelle est de dériver le trimestriel et l'annuel du tarif mensuel via un taux de remise.

**La vérification arithmétique l'interdit.** Totaux recalculés à partir de la grille :

| Catégorie · formule | Total mensuel | Total trimestriel | Remise trim. | Annuel | Remise ann. |
|---------------------|--------------:|------------------:|-------------:|-------:|------------:|
| Crèche −12 mois sans cantine | 700 000 | 685 000 | 15 000 | 670 000 | 30 000 |
| Crèche +6 mois avec cantine | 850 000 | 835 000 | 15 000 | 820 000 | 30 000 |
| Maternelle demi-journée | 700 000 | 685 000 | 15 000 | 670 000 | 30 000 |
| Maternelle journée complète | 850 000 | 835 000 | 15 000 | 820 000 | 30 000 |
| Élémentaire demi-journée | 800 000 | 790 000 | 10 000 | 770 000 | 30 000 |
| Élémentaire journée complète | 1 048 000 | 1 035 000 | 13 000 | 1 020 000 | 28 000 |

Les remises trimestrielles varient de 10 000 à 15 000 FCFA, les annuelles de 28 000 à 30 000 FCFA. **Aucune formule uniforme ne les produit.** L'abattement sur le mois de juin (−1 000 à −5 000 selon la formule) fait par ailleurs tomber quatre totaux mensuels sur six sur des nombres ronds : la grille est construite ainsi volontairement.

Deux structures de calendrier coexistent en outre : la crèche couvre septembre → juin (10 mois, premier trimestre de 4 mois), la maternelle et l'élémentaire couvrent octobre → juin (9 mois, trois trimestres de 3 mois).

### Décision

**Les montants sont posés par l'école, jamais calculés par le système.**

`grilles_tarifaires` stocke, pour chaque couple (catégorie, formule, mode de paiement), un tableau d'échéances explicites :

```
echeances: [{ code, libelle, montant, dateLimite }]
```

Corollaire : l'**échéancier est figé au moment de la signature** de l'engagement financier. Une grille republiée en cours d'année ne réécrit jamais un engagement déjà signé.

---

## Conséquences

### Positives

- Les 24 champs aujourd'hui perdus deviennent exploitables, et la classe entière de défaut disparaît : ce qui est collecté est structuré, donc visible.
- La première inscription devient possible, avec ses pièces et ses tarifs propres.
- La directrice obtient une vue de complétude des dossiers — son besoin opérationnel n°1.
- Un dossier validé génère son échéancier : plus de ressaisie manuelle des montants.
- Chaque consentement devient traçable, versionné et révocable indépendamment (dossier ARTCI).
- `Frais` et `Paiement` conservent leur mécanique de recouvrement, de numérotation de reçus et de verrouillage : on leur ajoute une origine (`dossierId`), pas une refonte.
- `inscrire()`, `changerSection()` et `clotureAnnee()` restent inchangés — le protocole de clôture est correct et défensif.

### Négatives et risques

- **Migration** de `reinscriptions` vers `dossiers_scolarite` : déchiffrement et reventilation, à jouer avec sauvegarde préalable et mode dry-run.
- **Cinq nouvelles collections multi-tenant**, et des routes indexées par identifiant de ressource. Le `TenantGuard` ne voit que le `ecoleId` explicite : toute route en `:id` doit passer par une primitive d'assertion fail-closed.
- **Volume** : le modèle passe de 1 à 11 collections. Justifié par le fait que chacune a une durée de vie et un régime d'accès distincts, mais le coût de maintenance augmente.
- **Dépendance à des arbitrages métier** : sept contradictions internes aux documents transmis bloquent le lot tarifaire. Elles sont recensées dans [EPIC-INS](../../04-backlog/epics/EPIC-INS-inscription-reinscription.md).

### Non traité ici

- Durée de conservation des pièces d'identité et des données de santé — à statuer avec le DPO.
- Signature électronique à valeur probante : la version 1 se limite à une trace horodatée attribuée à un responsable identifié.

## Références

- Documents source : `docs/Bintou/` — 6 PDF, MAJ juin 2026
- Backlog : [EPIC-INS](../../04-backlog/epics/EPIC-INS-inscription-reinscription.md) — 14 user stories, 113 points
- ADR liées : [ADR-001](ADR-001-mongodb-multitenant.md) (cloisonnement multi-tenant), [ADR-004](ADR-004-stockage-minio-r2.md) (stockage des pièces), [ADR-009](ADR-009-vault-kms.md) (gestion des clés de chiffrement)
