#!/usr/bin/env node
/**
 * Construit un APK Android dédié à une école (slug embarqué au build).
 *
 * Usage :
 *   node scripts/build-android-apk.mjs --slug ladoniso
 *   node scripts/build-android-apk.mjs --slug collinettes --name "Les Collinettes"
 *   node scripts/build-android-apk.mjs --slug ladoniso --debug
 *
 * Étapes : ng build (slug injecté via --define) → cap sync → gradle → copie
 * de l'APK nommé dans dist/apk/ avec son empreinte SHA-256.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID_DIR = join(ROOT, 'android');

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { debug: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--slug') args.slug = argv[++i];
    else if (arg === '--name') args.name = argv[++i];
    else if (arg === '--debug') args.debug = true;
    else fail(`Argument inconnu : ${arg}`);
  }
  return args;
}

function run(command, commandArgs, cwd = ROOT) {
  console.log(`\n▶ ${command} ${commandArgs.join(' ')}`);
  const result = spawnSync(command, commandArgs, { cwd, stdio: 'inherit' });
  if (result.error) fail(`${command} introuvable : ${result.error.message}`);
  if (result.status !== 0) fail(`Échec de « ${command} ${commandArgs[0]} » (code ${result.status}).`);
}

const { slug, name, debug } = parseArgs(process.argv.slice(2));

if (!slug) fail('Slug requis. Exemple : node scripts/build-android-apk.mjs --slug ladoniso');
if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) {
  fail(`Slug invalide « ${slug} » : minuscules, chiffres et tirets uniquement.`);
}

const appName = name ?? (slug === 'ladoniso' ? 'Ladonisô' : 'Doniso');
const buildType = debug ? 'debug' : 'release';

// Garde-fous avant de lancer 5 minutes de build.
if (!debug && !existsSync(join(ANDROID_DIR, 'keystore.properties')) && !process.env.KEYSTORE_PATH) {
  fail(
    'Aucune signature release configurée : créer android/keystore.properties ' +
      '(voir MOBILE_DISTRIBUTION.md, section « Android release »). ' +
      'Un APK release non signé est ininstallable sur téléphone.',
  );
}
if (!existsSync(join(ANDROID_DIR, 'app', 'google-services.json'))) {
  console.warn(
    '\n⚠ android/app/google-services.json absent : les notifications push natives (FCM) ' +
      "seront inactives dans cet APK. L'application fonctionne normalement par ailleurs.",
  );
}

console.log(`\n=== APK ${buildType} — école « ${slug} », nom affiché « ${appName} » ===`);

run('npx', [
  'ng',
  'build',
  '--configuration',
  'production',
  '--define',
  `__DONISO_NATIVE_SCHOOL_SLUG__='${slug}'`,
]);
run('npx', ['cap', 'sync', 'android']);
run('./gradlew', [debug ? 'assembleDebug' : 'assembleRelease', `-PdonisoAppName=${appName}`], ANDROID_DIR);

const sourceApk = join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', buildType, `app-${buildType}.apk`);
if (!existsSync(sourceApk)) {
  const unsigned = join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk');
  if (existsSync(unsigned)) {
    fail('Gradle a produit un APK non signé : vérifier android/keystore.properties (chemin et mots de passe).');
  }
  fail(`APK attendu introuvable : ${sourceApk}`);
}

const versionName = /versionName\s+"([^"]+)"/.exec(
  readFileSync(join(ANDROID_DIR, 'app', 'build.gradle'), 'utf8'),
)?.[1] ?? '0.0.0';

const outputDir = join(ROOT, 'dist', 'apk');
mkdirSync(outputDir, { recursive: true });
const outputApk = join(outputDir, `doniso-${slug}-v${versionName}-${buildType}.apk`);
copyFileSync(sourceApk, outputApk);

const bytes = readFileSync(outputApk);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const sizeMo = (statSync(outputApk).size / 1024 / 1024).toFixed(1);

console.log(`\n✓ APK prêt : ${outputApk}`);
console.log(`  Taille  : ${sizeMo} Mo`);
console.log(`  SHA-256 : ${sha256}`);
console.log(
  `\nInstallation : envoyer le fichier au directeur (WhatsApp/Drive), ` +
    `ouvrir sur le téléphone et autoriser « sources inconnues », ou : adb install -r "${outputApk}"`,
);
