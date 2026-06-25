---
id: ADR-006
titre: Stratégie offline-first via IndexedDB + Service Worker custom plutôt que PouchDB
date: 2026-05-03
statut: Accepted
décideurs: [CdP, Lead Front, Lead Dev]
consultés: [UX Lead, OPS]
informés: [Équipe]
---

# ADR-006 — Offline-first : IndexedDB + Service Worker custom

## Contexte

Le contexte CI impose un mode hors-ligne robuste :
- Coupures électricité / réseau fréquentes (cf. C-CI-01, C-CI-07)
- Enseignant doit pouvoir faire l'appel matinal même sans réseau (US-MOB-03)
- Parent doit pouvoir consulter le carnet en cas de panne
- Mobile-first : 3G dégradée

Approche choisie : **PWA + Service Worker + stockage local**, sans dépendance à un backend joignable à 100% du temps.

Trois options ont été évaluées pour la couche de données offline.

## Options envisagées

### Option 1 : IndexedDB + Service Worker custom (workbox)
- ✅ Standard W3C, tous navigateurs modernes.
- ✅ Stockage volume important (50 MB+).
- ✅ API riche (queries, transactions, indexes).
- ✅ Workbox pour orchestration cache HTTP + précache assets.
- ✅ Contrôle total de la stratégie de sync.
- ❌ À développer (queue, retry, conflict resolution).
- ❌ Sync engine custom.

### Option 2 : PouchDB + CouchDB / sync gateway
- ✅ Sync automatique bidirectionnelle out-of-the-box.
- ✅ Conflict resolution intégré.
- ❌ Couplage à CouchDB (incompatible avec notre MongoDB — cf. ADR-001).
- ❌ Adapter MongoDB existant mais non maintenu officiellement.
- ❌ Stack supplémentaire à opérer.

### Option 3 : RxDB
- ✅ Wrapper sur IndexedDB avec sync engine pluggable.
- ✅ Compatible avec n'importe quel backend (REST, GraphQL).
- ✅ TypeScript natif.
- ✅ Conflict resolution configurable.
- ❌ Adoption industrielle plus limitée.
- ❌ Licence à vérifier (premium pour certaines features).
- ❌ Encore une dépendance.

### Option 4 : LocalStorage / SessionStorage uniquement
- ✅ Simple.
- ❌ Limite 5-10 MB, sync stop string-only.
- ❌ Pas de queries, pas d'indexes.
- ❌ Inutilisable pour notre cas (volume + complexité données).

## Décision

> **Option 1 retenue** : **IndexedDB + Service Worker (workbox) + sync engine custom NestJS-compatible**.

## Justification

- Notre backend est **MongoDB / NestJS** (cf. ADR-001, ADR-002) — Pouch/Couch incompatible.
- Le **scope offline réel** est limité à quelques modules critiques (présences, lecture carnet, lecture journal de vie, queue messages). On n'a pas besoin d'un sync engine universel.
- Contrôle total sur la **stratégie de conflit** (last-write-wins par horodatage pour présences — cf. RG-PRES-08).
- Pas de stack supplémentaire à opérer (vs PouchDB/CouchDB).
- Workbox est le standard de facto pour Service Worker (Google-maintenu).

## Conséquences

### Positives
- Stack maîtrisée, pas de dépendance lourde.
- Stratégie sync adaptée à chaque module (pas de "one size fits all").
- Performance prévisible.
- Pas de licence commerciale à gérer.

### Négatives / Trade-offs acceptés
- Sync engine à développer et maintenir (estimation : 3 semaines × 2 devs).
- Pas de conflict resolution magique.
- Tests offline plus exigeants.

## Plan d'implémentation

### Modules avec offline (priorité)
1. **Présences** : queue write-only + sync au retour réseau (last-write-wins par timestamp + enseignantId).
2. **Carnet / Journal de vie** : cache read-only, expirant 24h.
3. **Messagerie** : queue messages + sync au retour réseau, accusé de lecture différé.
4. **Bulletin PDF** : cache local de la dernière version.

### Modules SANS offline (online required)
- Authentification / login
- Validation publications (workflow direction)
- Dashboard direction / IEPP / ministère
- Saisie sensible (compte, droits)

### Architecture

```
┌─────────────────────────────────────────────────────┐
│  Angular App                                        │
│  ├─ UI Layer                                        │
│  ├─ Repository Layer (abstraction)                  │
│  │  ├─ Online Strategy → API NestJS                 │
│  │  └─ Offline Strategy → IndexedDB + queue         │
│  └─ Sync Engine                                     │
│     ├─ Detect online/offline (navigator.onLine)     │
│     ├─ Queue write ops if offline                   │
│     └─ Background sync when online (BackgroundSync) │
└─────────────────────────────────────────────────────┘
              ↓ (Service Worker)
┌─────────────────────────────────────────────────────┐
│  Workbox SW                                         │
│  ├─ Precache assets (app shell)                     │
│  ├─ Cache API responses (Cache First / Network First)│
│  └─ Background Sync API (offline POST replay)       │
└─────────────────────────────────────────────────────┘
```

## Plan de mitigation

- **Tests offline obligatoires** dans tous les cas critiques.
- **Indicateur UI clair** "mode hors-ligne" (cf. UJ-02 enseignant).
- **Quota IndexedDB monitoré** (alerte à 80%).
- **Stratégie de purge** ancienne data (> 90j) auto.
- **Conflict resolution documentée** par module.

## Métriques de succès

- % sessions offline avec sync réussie : ≥ 95%
- Délai sync au retour réseau : < 30s pour < 100 entités
- Perte de données offline : 0
- Quota IndexedDB dépassement : < 1% utilisateurs
- Satisfaction enseignants en zone à faible réseau : ≥ 4/5

## Évolution prévisible

- **R1.5** : extension offline à modules secondaires (agenda, cantine).
- **R2.0** : envisager RxDB si volume offline devient critique.
- **R3.0+** : CRDTs pour collaboration temps réel (très futur).

## Liens

- [ADR-001 — MongoDB](ADR-001-mongodb-multitenant.md)
- [ADR-002 — NestJS + Angular](ADR-002-nestjs-angular-stack.md)
- [ADR-005 — Capacitor](ADR-005-mobile-wrapper-capacitor.md)
- [US-MOB-03 — Mode hors-ligne](../../04-backlog/user-stories/US-MOB-03-mode-hors-ligne.md)
- [UJ-02 — Appel matinal offline](../../03-personas-parcours/parcours/UJ-02-enseignant-appel-matinal.md)
- [REGLES_DE_GESTION §RG-PRES-08](../../02-expression-besoin/REGLES_DE_GESTION.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-05-03 | Création + Accepted | CdP + Front + Dev |
