---
id: ADR-005
titre: Wrapper mobile natif via Capacitor (à partir de R1.5/R2.0) plutôt que React Native ou Flutter
date: 2026-04-26
statut: Accepted
décideurs: [CdP, Lead Front, UX Lead]
consultés: [Lead Dev, OPS]
informés: [Équipe]
---

# ADR-005 — Wrapper mobile natif via Capacitor

## Contexte

Donisô est livré en R1.0 en **PWA (Angular)** : installable, offline-first, mobile-first. C'est suffisant pour le pilote.

À partir de R1.5/R2.0, pour des fonctions natives :
- Notifications push fiables (FCM/APNs natif vs Web Push limité iOS)
- Scan QR rapide (caméra native)
- Permissions fines (caméra, micro, stockage)
- Présence visible sur les stores Android/iOS
- Performance et accès aux APIs hardware

Trois options ont été évaluées.

## Options envisagées

### Option 1 : Capacitor (wrapper Ionic) — Angular réutilisé
- ✅ Réutilise 100% du code Angular existant (PWA → app).
- ✅ Plugins natifs (FCM, APNs, caméra, scanner, biométrie, secure storage).
- ✅ Stores Android & iOS supportés.
- ✅ Pas d'équipe mobile native à recruter.
- ✅ Maintenance unifiée web + mobile.
- ❌ Performance native ≠ Flutter / RN sur cas extrêmes (acceptable pour notre usage).
- ❌ Dépendance Ionic/Capacitor (limité au cycle Ionic).

### Option 2 : React Native
- ✅ Performance native.
- ✅ Communauté énorme.
- ❌ ⚠️ Refonte UI complète (Angular → React).
- ❌ Pas de mutualisation avec le code Angular existant.
- ❌ Équipe à reformer.

### Option 3 : Flutter
- ✅ Performance native + UI consistante.
- ❌ Refonte UI complète (Angular → Dart).
- ❌ Équipe Dart à former.
- ❌ Pas de mutualisation web/mobile.

### Option 4 : Apps natives (Kotlin / Swift) séparées
- ✅ Performance et UX idéales.
- ❌ Coût × 2 (Android + iOS) + recrutement spécialisé.
- ❌ Hors budget pré-pilote.

## Décision

> **Option 1 retenue** : **Capacitor** pour livrer une app Android + iOS à partir de R1.5/R2.0, en réutilisant la PWA Angular.

## Justification

- La **PWA R1.0** suffit pour le pilote (école Yamoussoukro) et démontre déjà la valeur.
- Capacitor est l'option qui maximise la **réutilisation du code Angular** (équipe maîtrise) et minimise le coût d'entrée mobile native.
- Les fonctionnalités natives critiques (push fiable iOS, scan QR, biométrie) sont disponibles via plugins Capacitor maintenus.
- Performance suffisante pour nos cas d'usage (pas de calculs lourds côté mobile, principalement formulaires + lecture + synchronisation).
- Évite de fragmenter l'équipe.

## Conséquences

### Positives
- Mise sur les stores Android/iOS sans refonte.
- Maintenance unifiée (1 codebase web + mobile).
- Notifications push fiables iOS (vs Web Push limité).
- Stack TS/Angular conservée.

### Négatives / Trade-offs acceptés
- Lock-in partiel à Capacitor/Ionic.
- Performance limite pour cas extrêmes (acceptable).
- Cycle de release Capacitor à suivre.
- Plugins natifs à maintenir (FCM, APNs en particulier).

## Plan de mitigation

- **Wrapper Capacitor optionnel** : la PWA reste la base et continue de fonctionner si Capacitor pose problème.
- **Plugins testés** : prioriser plugins officiels Capacitor team.
- **Tests sur devices réels** : panel Android low-end (Tecno, Itel) + iPhone milieu de gamme.
- **CI/CD mobile** : pipeline dédié (build IPA / AAB) à mettre en place R1.5.
- **Procédure stores** : compte développeur Apple + Google Play à anticiper (validation peut prendre semaines).

## Métriques de succès

- Crash-free sessions ≥ 99,5%
- Cold start mobile < 3s
- Note Play Store / App Store ≥ 4,3 / 5
- Adoption app native vs PWA ≥ 50% à R2.0
- Tickets support "app mobile" < 5% du total

## Évolution prévisible

- R1.5 : MVP Capacitor (Android d'abord, le plus utilisé CI).
- R2.0 : Capacitor iOS + plugins natifs avancés (biométrie, géolocalisation cantine).
- R3.0+ : évaluation alternative si Capacitor montre des limites (Flutter, RN).

## Liens

- [ADR-002 — Stack Angular](ADR-002-nestjs-angular-stack.md)
- [ADR-006 — Stratégie offline-first](ADR-006-strategie-offline-first.md)
- [US-MOB-01 / 02 / 03](../../04-backlog/user-stories/)
- [EPIC-MOB](../../04-backlog/epics/EPIC-MOB-mobile.md)
- [ROADMAP_2026](../../05-roadmap/ROADMAP_2026.md)

## Historique

| Date | Action | Auteur |
|------|--------|--------|
| 2026-04-26 | Création + Accepted | CdP + Lead Front + UX |
