---
id: US-JV-01
titre: Publication d'activités
epic: EPIC-JV
priorité: Moyenne
points: 5
statut: À démarrer
persona: PERSONA-02
created: 2026-05-27
---

# [US-JV-01] Publication d'activités

## 📝 Story

**En tant qu'**enseignant,
**Je veux** publier des activités (photos, descriptions, compétences associées),
**Afin de** valoriser le travail de la classe auprès des parents.

## ✅ Critères d'acceptation

### Scénario 1 : Création d'une publication
```gherkin
Given je suis enseignant connecté
When j'ouvre `/journal-de-vie/nouvelle-publication`
Then je peux saisir : titre, description, photos (≤ 10), compétences associées, élèves concernés
And la publication est créée en statut "EN_ATTENTE_VALIDATION"
```

### Scénario 2 : Contrôle de consentement image
```gherkin
Given un élève figure sur une photo
When je tente de publier
Then le système vérifie le consentement image (Niveau ≥ Classe)
And si non consenti, l'élève est automatiquement floutté
Or la publication est bloquée si je refuse le floutage
```

### Scénario 3 : Brouillon
```gherkin
Given je suis en cours de saisie
When je clique sur "Enregistrer comme brouillon"
Then la publication est sauvegardée mais non soumise à validation
And je la retrouve dans "Mes brouillons"
```

### Scénario 4 : Notification direction
```gherkin
Given je soumets une publication
When je clique sur "Soumettre"
Then la direction reçoit une notification + email pour validation (US-JV-02)
```

## 🔗 Dépendances

- Module Galerie + MinIO (existant)
- US-SEC-01 (consentement image fonctionnel)
- US-JV-02 (workflow validation)

## 🛠️ Notes techniques

- Schema `JournalEntry` : `{ enseignantId, classeId, titre, description, photos[], competences[], statut, validePar?, dateValidation? }`
- Statuts : `BROUILLON / EN_ATTENTE / VALIDE / REJETE`
- Upload photos via MinIO signed URLs
- Mise à jour `competences[]` cohérente avec module Acquis

## 📊 NFR

| NFR | Cible |
|-----|-------|
| Upload | ≤ 10 photos x 5 MB par publication |
| Mobile | Saisie possible sur smartphone (caméra) |
| Sécu | RBAC enseignant uniquement |

## 🧪 Plan de tests

- [ ] Unit : flux validation
- [ ] Intégration : upload photos + creation entry
- [ ] E2E : enseignant école A ne publie pas pour école B
