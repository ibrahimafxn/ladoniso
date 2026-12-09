/** Déclinaisons techniques du logo source, sans redessiner son contenu. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readdir, writeFile } from 'node:fs/promises';
const root = fileURLToPath(new URL('../', import.meta.url));
const requireBackend = createRequire(new URL('../../backend/package.json', import.meta.url));
const sharp = requireBackend('sharp');
const source = join(root, 'src/assets/icons/doniso-logo.jpg');
const resize = (width, height = width) =>
  sharp(source).resize(width, height, { fit: 'contain', background: '#f5f9fc' }).png();
for (const size of [180, 192, 512])
  await resize(size).toFile(join(root, `src/assets/icons/doniso-icon-${size}.png`));
const favicon = await resize(32).toBuffer();
await writeFile(join(root, 'public/favicon.png'), favicon);
// ICO contenant le PNG 32 px : compatibilité des anciens favoris et liens.
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header[6] = 32;
header[7] = 32;
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(favicon.length, 14);
header.writeUInt32LE(22, 18);
await writeFile(join(root, 'public/favicon.ico'), Buffer.concat([header, favicon]));
for (const [density, size, foreground] of [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
]) {
  const dir = join(root, `android/app/src/main/res/mipmap-${density}`);
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png'])
    await resize(size).toFile(join(dir, name));
  await resize(foreground).toFile(join(dir, 'ic_launcher_foreground.png'));
}
const res = join(root, 'android/app/src/main/res');
for (const dir of await readdir(res, { withFileTypes: true })) {
  if (!dir.isDirectory() || !dir.name.startsWith('drawable')) continue;
  const path = join(res, dir.name, 'splash.png');
  try {
    const { width, height } = await sharp(path).metadata();
    if (width && height) await resize(width, height).toFile(path);
  } catch (error) {
    if (!String(error.message).includes('Input file is missing')) throw error;
  }
}
await resize(1024).toFile(
  join(root, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'),
);
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await resize(2732).toFile(join(root, 'ios/App/App/Assets.xcassets/Splash.imageset', name));
}
console.log('Icônes web, PWA, Android et iOS synchronisées depuis le logo DONISO.');
