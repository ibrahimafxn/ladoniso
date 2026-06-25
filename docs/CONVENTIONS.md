# Conventions de code — LadoniSô

Référence unique pour les règles de style, nommage et architecture du projet.

---

## Formatage

### Prettier (appliqué à tous les fichiers)

| Règle | Backend | Frontend |
|-------|---------|----------|
| Guillemets simples | ✅ `singleQuote: true` | ✅ `singleQuote: true` |
| Virgule finale | ✅ `trailingComma: "all"` | — |
| Largeur de ligne | 80 (défaut) | 100 |
| Parser HTML | — | `angular` |

```bash
# Formater le backend
cd backend && npm run format

# Formater le frontend
cd frontend && npx prettier --write "src/**/*.{ts,html,scss}"
```

### ESLint
```bash
cd backend && npm run lint
```

---

## Backend (NestJS)

### Structure des modules

Chaque fonctionnalité métier suit ce patron :

```
src/<feature>/
├── <feature>.module.ts       # Enregistrement du module
├── <feature>.controller.ts   # Routes HTTP, décorateurs @Roles
├── <feature>.service.ts      # Logique métier
├── <feature>.schema.ts       # Schéma Mongoose + document type
├── dto/
│   ├── create-<feature>.dto.ts
│   └── update-<feature>.dto.ts
└── <feature>.service.spec.ts # Tests unitaires
```

### Nommage

| Élément | Convention | Exemple |
|---------|-----------|---------|
| Fichiers | `kebab-case` | `eleve-detail.component.ts` |
| Classes | `PascalCase` | `ElevesService` |
| Méthodes | `camelCase` | `findByEcole()` |
| Variables | `camelCase` | `eleveId` |
| Constantes | `SCREAMING_SNAKE_CASE` | `PARTAGE_TTL_SECONDS` |
| Schémas Mongoose | `PascalCase` + `.schema.ts` | `Eleve` dans `eleve.schema.ts` |
| DTOs | `PascalCase` + `Dto` | `CreateEleveDto` |

### RBAC — règle systématique

**Toujours** ajouter `Role.ADMIN` à tous les `@Roles()` guards. Un ADMIN a accès à tout.

```typescript
// ✅ Correct
@Roles(Role.ADMIN, Role.DIRECTEUR, Role.ENSEIGNANT)

// ❌ Interdit — l'admin serait bloqué
@Roles(Role.DIRECTEUR, Role.ENSEIGNANT)
```

### Routes publiques

Créer un **contrôleur séparé** sans `@UseGuards` plutôt que d'exclure une route d'un contrôleur existant.

```typescript
// ✅ Correct — contrôleur dédié public
@Controller('api/v1/galerie-partage')
export class GaleriePartagePublicController { ... }

// ❌ Éviter — mélange auth/non-auth dans le même contrôleur
```

### Gestion des erreurs

- Lever `NotFoundException` pour les ressources introuvables
- Lever `BadRequestException` pour les données invalides
- Ne jamais exposer les détails d'erreur internes en production

### Chiffrement

- Toutes les données médicales et sensibles passent par `CryptoService` (AES-256-GCM)
- Ne jamais stocker de données sensibles en clair dans MongoDB
- Utiliser `crypto.decryptIfPresent()` — retourne `null` si le champ est absent

### JWT et tokens temporaires

- Auth utilisateur : secret `JWT_SECRET`, durée `7d`
- Tokens de partage : même secret, `type: 'galerie-partage'` dans le payload pour distinguer
- Toujours vérifier le champ `type` avant d'utiliser un token de partage

---

## Frontend (Angular)

### Structure des composants

```
src/app/features/<feature>/
├── <feature>.component.ts    # Logique + signals
├── <feature>.component.html  # Template
└── (pas de .css séparé — styles globaux dans styles.scss)
```

### Signals — règles d'usage

Utiliser systématiquement les **signals Angular 17+** (pas de BehaviorSubject/Subject pour l'état local) :

```typescript
// ✅ État local avec signal
loading = signal(false);
items   = signal<Item[]>([]);

// ✅ Dérivé avec computed
count = computed(() => this.items().length);

// ✅ Effets de bord avec effect()
constructor() {
  effect(() => { console.log(this.items()); });
}

// ❌ Éviter pour l'état local des composants
items$ = new BehaviorSubject<Item[]>([]);
```

### Patterns RxJS autorisés

- `forkJoin` — requêtes parallèles au `ngOnInit`
- `finalize()` — toujours pour remettre le flag `loading` à `false`
- `catchError(() => of([]))` — fallback silencieux sur les requêtes secondaires
- `switchMap` — enchaînement de requêtes dépendantes

```typescript
// ✅ Pattern standard ngOnInit
forkJoin({ a: this.apiA.get(), b: this.apiB.get() })
  .pipe(finalize(() => this.loading.set(false)))
  .subscribe({ next: ..., error: ... });
```

### Services API

Un service par domaine dans `src/app/core/services/` :

```typescript
// Convention de nommage
eleves-api.service.ts      → ElevesApiService
acquis-api.service.ts      → AcquisApiService
galerie-api.service.ts     → GalerieApiService
```

Toujours injecter avec `inject()` (pas de constructeur) :

```typescript
// ✅
private elevesApi = inject(ElevesApiService);

// ❌
constructor(private elevesApi: ElevesApiService) {}
```

### Internationalisation (i18n)

**Règle absolue** : toute nouvelle clé de traduction doit être ajoutée dans les **3 fichiers** simultanément.

```
frontend/src/assets/i18n/
├── fr.json   ← source principale
├── en.json   ← traduction anglaise
└── ar.json   ← traduction arabe (RTL)
```

Hiérarchie des clés : `domaine.action` ou `domaine.sousdomaine.action`

```json
{
  "eleves": {
    "inscrireCantine": "Inscrire à la cantine",
    "desinscrireCantine": "Désinscrire de la cantine"
  }
}
```

### Templates HTML

- Utiliser `@if` / `@for` / `@empty` (syntaxe Angular 17+, pas `*ngIf` / `*ngFor`)
- Toujours ajouter `track` dans les `@for` : `@for (item of items; track item._id)`
- Classes CSS en `kebab-case`, préfixées par le composant : `.ed-tile`, `.ac-stat-card`

```html
<!-- ✅ Angular 17+ -->
@if (loading()) { <p>Chargement...</p> }
@for (item of items(); track item._id) { ... }

<!-- ❌ Ancienne syntaxe -->
<p *ngIf="loading()">Chargement...</p>
<div *ngFor="let item of items()">...</div>
```

### Confirmations avant mutation

Toute action destructive ou irréversible passe par `ConfirmService` :

```typescript
const ok = await this.confirmSvc.confirm({
  title: 'Supprimer',
  message: `Supprimer ${item.nom} ?`,
  confirmLabel: 'Supprimer',
  type: 'danger',     // 'danger' | 'warning' | 'info'
});
if (!ok) return;
```

### Lazy loading

Tous les composants sont chargés en lazy loading via `loadComponent` dans `app.routes.ts`. Ne jamais importer un composant directement dans les routes.

---

## CSS / SCSS

- Styles globaux dans `frontend/src/styles.scss` (pas de fichiers `.css` par composant)
- Nommage BEM allégé : `.bloc-element`, `.bloc-element--modificateur`
- Préfixe par page/composant pour éviter les collisions :
  - `ed-` → eleve-detail
  - `ac-` → annee-en-chiffres
  - `pd-` → parent-dashboard
  - `gp-` → galerie-partage
- Variables CSS dans `:root` pour les couleurs et espacements partagés
- Responsive : breakpoint principal à `768px`

---

## Git

### Branches

| Type | Pattern | Exemple |
|------|---------|---------|
| Feature | `feat/<description>` | `feat/export-pdf-acquis` |
| Fix | `fix/<description>` | `fix/rbac-admin-guard` |
| Setup / docs | `chore/<description>` | `chore/setup-docs-backlog` |
| Hotfix prod | `hotfix/<description>` | `hotfix/jwt-expiry` |

### Messages de commit

Format : `type(scope): description courte`

```
feat(acquis): export PDF des acquis par période
fix(rbac): ajouter Role.ADMIN à tous les guards
chore(i18n): sync clés FR/EN/AR pour le sprint 11
docs: rédiger README et conventions de code
```

Types valides : `feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `style`

### Pull Requests

- Une PR par fonctionnalité ou sprint
- Titre court (< 70 caractères), détails dans le corps
- Ne jamais force-push sur `main`
- Squash merge recommandé pour garder un historique propre

---

## Sécurité — règles non négociables

1. **Ne jamais committer** de fichier `.env` ou de secrets (JWT_SECRET, clés MinIO, CRYPTO_KEY)
2. **Variables d'environnement** uniquement via `ConfigService`, jamais hardcodées
3. **Validation** : tous les DTOs utilisent `class-validator` (`@IsString`, `@IsEmail`, etc.)
4. **Injection SQL/NoSQL** : utiliser les méthodes Mongoose (jamais de requêtes brutes avec des données utilisateur)
5. **XSS** : Angular échappe automatiquement — ne jamais utiliser `innerHTML` ou `bypassSecurityTrust*` sans raison validée
