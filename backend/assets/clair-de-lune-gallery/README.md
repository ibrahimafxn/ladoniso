# Galerie de démonstration — Clair de Lune

Dix photos illustratives, organisées en cinq albums de deux photos.
Les personnes et lieux représentés sont fictifs : ces images ne sont pas
des photographies d’élèves ou d’événements réels de Clair de Lune.

Six visuels ont été créés avec l’outil intégré OpenAI imagegen ; quatre
proviennent de la bibliothèque IA Doniso, sans marque d’un autre établissement.
Les fichiers WebP conservent les compositions des images générées. Les albums
et légendes indiquent explicitement leur statut de démonstration.

Le [manifeste](manifest.json) décrit les albums et leur provenance.
Les [prompts](PROMPTS.md) documentent la création des nouveaux visuels.

Depuis la racine du projet :

```bash
node backend/scripts/seed-clair-de-lune-gallery.cjs --dry-run
node backend/scripts/seed-clair-de-lune-gallery.cjs --apply
```

Le script cible exclusivement l’identifiant de Clair de Lune indiqué dans le
manifeste. Il ne supprime aucun média, ne crée aucun élève et ne rattache aucune
photo à un enfant ou à une classe. Les originaux et miniatures restent dans le
stockage privé, sous un préfixe propre à l’école. Les identifiants déterministes
et l’upsert rendent l’ajout rejouable. Aucune notification n’est envoyée.
Les secrets sont lus depuis le `.env` unique et ne sont jamais affichés.
