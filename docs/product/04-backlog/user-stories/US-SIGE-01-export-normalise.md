---
id: US-SIGE-01
titre: Export normalisé SIGE
epic: EPIC-SIGE
priorité: Critique
points: 13
statut: En recette
persona: PERSONA-07
created: 2026-05-27
note: À découper (> 8 pts)
---

# [US-SIGE-01] Export normalisé SIGE

## 📝 Story

**En tant que** DPS (Direction de la Planification Statistique),
**Je veux** recevoir des exports compatibles avec le schéma SIGE,
**Afin de** réduire la saisie manuelle et fiabiliser la remontée statistique.

## 🎯 Contexte & valeur

Le SIGE attend des fichiers normalisés (JSON / CSV) selon un schéma précis. Aujourd'hui, les écoles ressaisissent ces données. Une fois Doniso déployé, l'export direct supprime la double saisie.

## ✅ Critères d'acceptation

### Scénario 1 : Export établissements
```gherkin
Given je suis authentifié comme DPS / DISI
When j'appelle `GET /sige/export/etablissements?anneeScol=2026-2027&format=json`
Then je reçois un fichier JSON conforme au schéma SIGE v2.x
And le champ `code_etablissement_national` est présent pour chaque école
And le checksum SHA-256 est inclus dans la réponse pour intégrité
```

### Scénario 2 : Export effectifs
```gherkin
Given année scolaire 2026-2027
When j'exporte les effectifs au format CSV
Then chaque ligne contient (code_ecole, niveau, classe, effectif_garcons, effectif_filles, total)
And l'encodage est UTF-8 BOM (compatibilité Excel SIGE)
And la séparation est virgule, avec quoting RFC 4180
```

### Scénario 3 : Export incrémental
```gherkin
Given un export précédent daté de J-7
When j'appelle l'export avec `?depuis=2026-05-20`
Then je reçois uniquement les enregistrements créés/modifiés depuis cette date
```

### Scénario 4 : Logs & audit
```gherkin
Given un export est effectué
When je consulte les logs
Then l'export est journalisé (qui, quand, quoi, taille, statut)
And conservé 12 mois (TTL)
```

## 🔗 Dépendances

- [ ] Schéma officiel SIGE v2.x à récupérer auprès de la DISI
- [ ] Validation `code_etablissement_national` pour toutes les écoles Doniso

## 🛠️ Notes techniques

- Nouveau module backend `sige/`
- Endpoints : `GET /sige/export/etablissements`, `/sige/export/effectifs`, `/sige/export/personnels`
- Format : JSON, CSV, XML (à confirmer)
- Pagination cursor-based pour gros exports
- Stream HTTP pour exports > 10 MB
- Réconciliation 2026-06-25 : export normalisé présent dans `connecteur-sige` ; recette à terminer sur schéma DISI officiel, checksum et volumétrie.

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Performance | Export 100 000 lignes < 30s |
| Sécurité | Auth obligatoire, rôle DPS/DISI uniquement, audit complet |
| Intégrité | Checksum SHA-256, schéma validé contre JSON Schema |

## 🧪 Plan de tests

- [ ] Unit : sérialisation par type
- [ ] Intégration : validation schéma SIGE
- [ ] E2E : export complet sur jeu pilote
- [ ] Recette : import dans SIGE en environnement DISI

## 📌 Notes

À découper : (1) export établissements, (2) export effectifs, (3) export personnels, (4) export incrémental.
