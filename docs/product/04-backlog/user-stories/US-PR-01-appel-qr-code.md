---
id: US-PR-01
titre: Appel par QR Code
epic: EPIC-PR
priorité: Haute
points: 8
statut: À démarrer
persona: PERSONA-02
created: 2026-05-27
---

# [US-PR-01] Appel par QR Code

## 📝 Story

**En tant qu'**enseignant,
**Je veux** faire l'appel via QR code,
**Afin de** gagner du temps en classe (passer de 5 min → < 1 min).

## ✅ Critères d'acceptation

### Scénario 1 : Génération du QR par élève
```gherkin
Given je suis directeur et je gère les élèves
When je consulte la fiche d'un élève
Then je vois un QR code unique (token signé HMAC)
And je peux l'imprimer (planche A4 avec 12 QR par feuille)
```

### Scénario 2 : Scan en classe
```gherkin
Given je suis enseignant connecté à ma classe
When j'ouvre `/presences/qr-scan` et je scanne un QR élève
Then l'élève est marqué présent automatiquement
And le timestamp + l'horodatage sont enregistrés
And un retour visuel/sonore confirme le scan
```

### Scénario 3 : Validation tenant
```gherkin
Given un QR appartient à une école différente
When je tente de le scanner
Then le scan est refusé avec message "QR non valide pour cette école"
And une alerte sécurité est journalisée (TenantGuard)
```

### Scénario 4 : Synthèse fin d'appel
```gherkin
Given j'ai scanné 25 élèves sur 30
When je clique sur "Terminer l'appel"
Then les 5 élèves non scannés sont marqués absents par défaut
And je peux les corriger en manuel (cf. US-PR-02)
And l'appel est sauvegardé
```

## 🔗 Dépendances

- US-PR-02 (appel manuel — déjà fait) pour les corrections.
- Permissions caméra mobile.

## 🛠️ Notes techniques

- Génération QR via `qrcode` npm.
- Token HMAC SHA-256 signé avec `JWT_SECRET`, payload = `{eleveId, ecoleId, expiresAt}`.
- Scan : librairie Angular `ngx-scanner` ou native MediaDevices.
- Nouveau endpoint : `POST /presences/scan` (auth + tenant).
- Stockage QR : champ `tokenQR` (String) ou regénéré à la volée.

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Performance scan | < 500ms par scan |
| Sécurité | Token signé HMAC, expiration 365j, blocage cross-tenant |
| Mobile | Caméra arrière par défaut, fonctionnement en éclairage faible |

## 🧪 Plan de tests

- [ ] Unit : génération + vérification token
- [ ] Intégration : `POST /presences/scan` cross-tenant
- [ ] E2E : 1 enseignant scanne 30 élèves consécutivement
- [ ] Recette terrain : 1 classe pilote
