# Distribution mobile et multi-supports

Doniso est livré avec quatre canaux complémentaires :

- Web responsive : ordinateur, tablette et mobile via navigateur.
- PWA : installation depuis Chrome/Edge/Android et raccourci depuis iOS Safari.
- Android : APK de test et AAB/APK release via Capacitor.
- iOS : app native via Capacitor, build et signature dans Xcode.

Les quatre canaux partagent le même code Angular (`src/`) : Capacitor embarque le build web (`dist/frontend/browser`) dans une WebView native, sans réécriture par plateforme.

## Web et PWA

Build production :

```bash
npm run build:pwa
```

Sortie :

```text
dist/frontend/browser
```

La PWA utilise :

- `public/manifest.webmanifest` pour les métadonnées d'installation.
- `ngsw-config.json` pour le cache Angular.
- `app-pwa-install-prompt` pour proposer l'installation quand le navigateur le permet.

Sur iPhone/iPad, Safari ne déclenche pas `beforeinstallprompt`. L'installation se fait depuis le menu de partage, option "Sur l'écran d'accueil".

## Android debug APK

APK de test, non destiné au Play Store :

```bash
npm run android:apk:debug
```

Sortie :

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Installation avec ADB :

```bash
adb install android/app/build/outputs/apk/debug/app-debug.apk
```

## Android debug avec backend local

Pour tester l'APK sur un téléphone avec le backend lancé sur le PC :

1. Le téléphone et le PC doivent être sur le même Wi-Fi.
2. Le backend doit écouter sur `0.0.0.0:3000`.
3. L'URL locale est définie dans `src/environments/environment.android-local.ts`.

Build :

```bash
npm run android:apk:debug:local
```

Ce script active `DONISO_ANDROID_LOCAL=true` pendant `cap sync`, ce qui autorise le cleartext HTTP et le mixed content uniquement pour l'APK local de debug.

Installation :

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Si l'adresse IP du PC change, mettre à jour `environment.android-local.ts`, puis relancer le build.

## Android release

Avant un build release, créer `android/keystore.properties` localement :

```properties
storeFile=/chemin/vers/doniso-release.jks
storePassword=********
keyAlias=doniso
keyPassword=********
```

APK release :

```bash
npm run android:apk:release
```

AAB Play Store :

```bash
npm run android:aab:release
```

Sorties :

```text
android/app/build/outputs/apk/release/app-release.apk
android/app/build/outputs/bundle/release/app-release.aab
```

## Android Studio

Ouvrir le projet Android après synchronisation :

```bash
npm run android:open
```

Utiliser Android Studio pour :

- tester sur émulateur ou téléphone réel ;
- inspecter les logs Android ;
- générer un build signé ;
- publier un AAB.

Le design de l'interface reste dans Angular et SCSS. Android Studio sert au test, au packaging et aux réglages natifs.

## iOS

Le projet natif est dans `ios/App`. Contrairement à Android, la compilation, la signature et la publication nécessitent un Mac avec Xcode (et un compte Apple Developer pour un build signé) — impossible depuis Linux/Windows.

Les plugins Capacitor sont intégrés via Swift Package Manager (`ios/App/CapApp-SPM`), pas CocoaPods : Xcode télécharge les dépendances tout seul à l'ouverture du projet.

### Prérequis (une fois, sur le Mac)

1. Installer Xcode (dernière version stable).
2. Ouvrir `ios/App/App.xcodeproj` et configurer une équipe de signature dans *Signing & Capabilities*.
3. Toujours dans *Signing & Capabilities*, ajouter les capacités **Push Notifications** et **Background Modes → Remote notifications** (déjà déclaré côté `Info.plist`) pour que `PushNotificationsService` fonctionne nativement.

### Synchronisation et simulateur

```bash
npm run ios:sync
```

Copie le build web dans `ios/App/App/public` et met à jour la liste des plugins Capacitor pour Xcode. Ouvrir ensuite le projet :

```bash
npm run ios:open
```

Puis lancer l'app depuis Xcode sur un simulateur ou un appareil connecté (bouton ▶).

### iOS avec backend local

Pour tester sur un iPhone physique avec le backend lancé sur le Mac :

1. L'iPhone et le Mac doivent être sur le même Wi-Fi.
2. Le backend doit écouter sur `0.0.0.0:3000`.
3. L'URL locale est définie dans `src/environments/environment.ios-local.ts` (mettre à jour l'IP si besoin).

```bash
npm run ios:sync:local
```

Le simulateur iOS peut atteindre `http://localhost:3000` directement (il tourne sur la même machine que le backend), sans configuration supplémentaire. Un appareil physique, en revanche, appelle l'IP du Mac : par défaut iOS bloque le HTTP en clair (App Transport Security). Pour un test local sur appareil réel, ajouter temporairement une exception ATS dans `ios/App/App/Info.plist` (`NSAppTransportSecurity` / `NSExceptionDomains` pour l'IP du Mac), à retirer avant tout build de release.

### Release et App Store

Depuis Xcode : *Product → Archive*, puis distribution via *App Store Connect*. Il n'y a pas d'équivalent CLI aux scripts Gradle Android (`assembleRelease`/`bundleRelease`) : la signature et l'archivage iOS passent par Xcode (ou `xcodebuild` avec un profil de provisioning déjà configuré).

### Icônes et écran de lancement

`npx cap add ios` a généré une icône et un splash Capacitor par défaut (`ios/App/App/Assets.xcassets`). Ils ne reprennent pas encore l'identité Doniso (teal `#0d9488`) utilisée côté Android — à régénérer avec les visuels de la marque (ex. via `@capacitor/assets`) avant une publication sur l'App Store.
