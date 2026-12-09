---
id: ADR-022
titre: Concurrence des transferts et reçus de synchronisation
statut: Accepted
date: 2026-12-04
---

# Concurrence et rejeu des saisies

## Décision

Les inscriptions manuelles et transferts utilisent une transaction MongoDB
sur un replica set. Une écriture de version sur la classe cible provoque un
conflit entre deux transactions concurrentes ; la nouvelle tentative recompte
l'effectif avant l'affectation. Le contrôle exclut l'élève lui-même.

La file IndexedDB v4 sépare les métadonnées des corps et fichiers. Le compteur
ne relit pas les pièces jointes. Les onglets partagent un Web Lock ou, en
repli, un bail IndexedDB renouvelé. Chaque opération possède un identifiant
persistant, conservé lors des nouvelles tentatives.

Le backend conserve un reçu unique par auteur, école, incarnation et opération.
Le reçu lie l'identifiant au contenu et à l'URL de la requête. Une répétition
terminée retourne la même réponse sans relancer le métier. Une opération en
cours ou incertaine exige une vérification ; elle n'est jamais réexécutée
silencieusement. Les reçus ne sont pas purgés automatiquement tant qu'une
politique de durée maximale des files et de réconciliation n'est pas définie.
Ils ne contiennent pas le corps de la requête ni les fichiers : seulement leur
empreinte, la portée, l'état et la réponse nécessaire au rejeu.

Le multipart est dédupliqué après sa lecture en mémoire par Multer et avant
l'appel métier, donc avant l'envoi des pièces dans le stockage objet. L'index
unique des reçus est créé et vérifié au démarrage.

Les pointages transmettent `occurredAt`. Le serveur conserve séparément la
saisie et la réception, accepte au plus cinq minutes d'avance d'horloge et
31 jours de retard, et vérifie le jour en UTC (heure de Côte d'Ivoire).
Les anciennes saisies hors ligne sans horodatage restent à vérifier.

## Reprise des anciennes périodes

Le script `backend/scripts/migrate-acquis-periodes.ts` produit un plan depuis
un export JSON, sans connexion ni chargement de `.env` par défaut. Les clés
`AAAA-S2` ont une correspondance unique ; les `S1` exigent une correspondance
vérifiée par identifiant de document. L'application du plan exige une URI
explicite et une transaction. Une cible déjà présente ou une source modifiée
annule tout le lot ; aucune évaluation n'est fusionnée ou écrasée.

Depuis `backend/` :

```bash
npx ts-node scripts/migrate-acquis-periodes.ts --input /chemin/export.json
npx ts-node scripts/migrate-acquis-periodes.ts --input /chemin/export.json --verified /chemin/correspondances.json
# Après sauvegarde et vérification du plan, ajouter --apply --uri URI_EXPLICITE.
```

L'export contient `_id`, `ecoleId`, `eleveId`, `competence`, `periode`.
Le fichier de correspondances est un objet JSON :
`{"identifiant-du-document": "2025-2026-T3"}`.
Aucune migration des données d'un environnement déployé n'est exécutée par
l'agent : le script et ses transactions sont validés sur bases temporaires.

## Vérification

Tests de transferts concurrents sur replica set temporaire, conservation du
même identifiant après perte de réponse, rejeu HTTP multipart sans nouvel appel
métier, migration Dexie v3 vers v4, exclusion mutuelle entre deux connexions
IndexedDB, et annulation d'une migration MongoDB en cas de collision.

## Liens

- [Périodes des acquis](ADR-021-periodes-acquis-et-file-hors-ligne.md)
- [Architecture](../ARCHITECTURE.md)
