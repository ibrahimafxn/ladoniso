---
id: US-INS-08
titre: Numéro de dossier, idempotence et suivi parent
epic: EPIC-INS
priorité: Haute
points: 8
statut: Fait partiel
sprint: —
persona: PERSONA-01
created: 2026-08-15
updated: 2026-08-15
---

# [US-INS-08] Numéro de dossier, idempotence et suivi parent

## 📝 Story

**En tant que** parent
**Je veux** recevoir un numéro de dossier et suivre son avancement
**Afin de** savoir où en est ma demande sans téléphoner à l'école

## 🎯 Contexte & valeur

Le dépôt public souffre de quatre manques cumulés :

- **pas de campagne** : la route accepte un dossier en permanence, sans notion de période d'inscription ouverte ni de niveaux ouverts ;
- **pas d'idempotence** : un double clic ou une reprise de connexion crée deux dossiers, sur un réseau mobile où c'est fréquent ;
- **pas de numéro de dossier** : le parent repart sans référence ;
- **pas de suivi ni de notification** : il n'apprend la décision que si l'école l'appelle.

Le module `frais` possède déjà le mécanisme de numérotation adapté : un compteur scopé par `ecoleId`, avec index unique `(ecoleId, numero)` — retenu après l'incident d'unicité globale sur `numeroRecu`.

## ✅ Critères d'acceptation

### Scénario 1 : Campagne fermée

```gherkin
Given une école dont la campagne d'inscription n'est pas ouverte
When un parent tente de déposer un dossier
Then le dépôt est refusé avec les dates d'ouverture prévues
And aucun dossier n'est créé
```

### Scénario 2 : Numéro de dossier remis au parent

```gherkin
Given une campagne ouverte
When un parent soumet son dossier
Then il reçoit un numéro au format INS-2026-00042 ou REI-2026-00042
And ce numéro est unique au sein de l'école
```

### Scénario 3 : Double soumission

```gherkin
Given un parent qui soumet deux fois le même formulaire
When la seconde requête porte la même clé d'idempotence
Then un seul dossier existe
And le même numéro de dossier est retourné
```

### Scénario 4 : Suivi de l'avancement

```gherkin
Given un dossier déposé
When le parent consulte le suivi avec son numéro de dossier
Then il voit l'état d'avancement et, le cas échéant, la liste des pièces manquantes
And il ne voit aucune donnée d'un autre dossier
```

### Scénario 5 : Notification de décision

```gherkin
Given un dossier instruit
When la directrice l'accepte ou le refuse
Then le parent est notifié avec le motif en cas de refus
```

### Scénario 6 : Limitation de débit

```gherkin
Given la route publique de dépôt
When un même client dépasse le quota de soumissions
Then les requêtes suivantes sont refusées
And les dépôts légitimes ne sont pas affectés
```

### Scénario 7 : Niveaux ouverts

```gherkin
Given une campagne n'ouvrant que la crèche
When un parent tente de déposer un dossier CM1
Then le dépôt est refusé
```

## 🔗 Dépendances

- [x] US-INS-04 (année scolaire dynamique)
- [x] US-INS-05 (machine à états)
- [ ] Module `notifications` / `sms` pour l'information des familles

## 🛠️ Notes techniques

- Nouvelle collection `campagnes_inscription` : `ecoleId`, `anneeScol`, dates d'ouverture et de fermeture, niveaux et types d'entrée ouverts, référentiel de pièces requises, places ouvertes par niveau.
- Numérotation : réutiliser le pattern `Counter` de `frais`, index unique `(ecoleId, numeroDossier)` — **jamais** unique global (cf. `migrate-numerorecu-index.ts`).
- Idempotence : clé fournie par le client, index unique partiel `(ecoleId, idempotencyKey)`.
- Suivi parent : consultation par numéro de dossier + date de naissance de l'enfant, sans création de compte.
- Le référentiel de pièces vit dans la campagne, pas dans le code : la directrice fait évoluer sa liste sans livraison.

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Limitation de débit sur route publique ; aucune énumération de dossiers possible |
| Résilience | Idempotence effective sur réseau mobile instable |
| Mobile | Écran de suivi responsive ≥ 360 px (cf. [[mobile-first-modules-utilisateurs]]) |
| Performance | Dépôt p95 < 800 ms |

## 🧪 Plan de tests

- [ ] Tests unitaires : campagne fermée, niveau non ouvert, double soumission, quota dépassé
- [ ] Test d'unicité : deux écoles émettent chacune leur INS-2026-00001
- [ ] Test d'énumération : impossible de lister les dossiers d'autrui

## 📌 Notes

L'unicité du numéro doit être **par école**. Un index unique global reproduirait l'incident déjà rencontré sur `numeroRecu`.

### Livré le 2026-08-15

- Collection `campagnes_inscription` : ouverture, fenêtre de dates, types d'entrée et niveaux ouverts, référentiel de pièces (consommé plus tard par US-INS-09).
- Numérotation `INS-2026-00042` / `REI-2026-00042` via le `Counter` atomique de `frais`, index unique **par école**.
- Idempotence : index unique partiel `(ecoleId, idempotencyKey)`, avec rattrapage sur collision concurrente — la seconde requête renvoie le dossier gagnant plutôt qu'une erreur.
- Suivi parent : `GET /dossiers-public/:slug/suivi` exigeant le couple numéro + date de naissance, réponse limitée à l'avancement.

### Complété le 2026-08-15

- **Limitation de débit** (scénario 6) : le throttler global vise une SPA authentifiée (600 req/min/IP) — bien trop permissif pour une route anonyme qui crée des documents. Limites dédiées : **5/min** au dépôt, **20/min** au suivi (ce qui rend le balayage de dates de naissance impraticable), **60/min** sur la campagne. Figées par `dossiers.throttle.spec.ts`, sur le modèle de `auth.throttle.spec.ts`.
- **Écran de suivi** (scénario 4) : `/suivi-dossier/:slug`, sans compte. Les codes internes sont traduits en langage famille — `ACCEPTE_SOUS_RESERVE_PAIEMENT` devient « Dossier accepté : la place est réservée, elle sera définitive après règlement ». Un statut inconnu reste affiché proprement plutôt que de produire une page vide. Route inscrite aux deux registres de gardes du frontend.

### Reste ouvert

- **Notification de décision** (scénario 5) : le parent doit encore venir consulter ; branchement `notifications` / `sms` à faire.
