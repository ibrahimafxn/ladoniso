---
id: US-GAL-04
titre: Téléchargement photo / album
epic: EPIC-GAL
priorité: Basse
points: 5
statut: Fait
sprint: —
persona: PERSONA-01
created: 2026-07-28
updated: 2026-07-28
---

# [US-GAL-04] Téléchargement photo / album

## 📝 Story

**En tant que** parent
**Je veux** télécharger une photo, ou tout un album en une fois
**Afin de** garder un souvenir hors-ligne, sans dépendre d'une capture d'écran

## ✅ Critères d'acceptation

### Scénario 1 : téléchargement d'une photo
```gherkin
Given je consulte une photo dans mon périmètre d'accès
When je clique sur « Télécharger »
Then le fichier original est téléchargé avec son nom de fichier explicite
```

### Scénario 2 : téléchargement d'un album
```gherkin
Given je consulte un album dans mon périmètre d'accès
When je clique sur « Télécharger l'album »
Then j'obtiens un fichier .zip contenant uniquement les photos de cet album que je suis autorisé à voir
```

### Scénario 3 : hors périmètre
```gherkin
Given une photo appartient à une autre école, ou (pour un enseignant) à une section qui n'est pas la sienne
When je force l'id de cette photo dans l'URL de téléchargement
Then l'accès est refusé (403)
```

## 🛠️ Notes techniques

- Endpoints concernés : `GET /api/v1/galerie/:id/download`, `GET /api/v1/galerie/albums/:album/download`
- Réutilise le même contrôle d'accès que `remove()` (ecole + périmètre section ENSEIGNANT/ATSEM) — cf. [[tenantguard-angle-mort-id]]
- Dépendance technique ajoutée : `archiver` (zip en streaming)
- `UploadService.getObjectStream` (nouveau) pour lire un objet MinIO en flux

## 📊 Exigences non-fonctionnelles

| NFR | Cible |
|-----|-------|
| Sécurité | Contrôle d'accès explicite par ressource, jamais uniquement `TenantGuard` |
| Performance | Zip streamé, pas de buffer complet en mémoire |

## 🧪 Plan de tests

- [x] Tests unitaires backend : refus hors périmètre école / section
- [ ] Recette manuelle : téléchargement zip d'un album de 20+ photos sur mobile

## 📌 Notes
