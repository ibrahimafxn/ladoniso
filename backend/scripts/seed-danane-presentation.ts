/**
 * Seed de presentation pour l'ecole de Danane.
 *
 * Enchaine:
 * - seed-school-demo.ts : structure complete de l'etablissement
 * - seed-demo-extras.cjs : galerie, notifications in-app, appreciations
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/seed-danane-presentation.ts <ecoleId>
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import { spawnSync } from 'child_process';
import path from 'path';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const ecoleIdArg = process.argv[2];
if (!ecoleIdArg) {
  console.error('Usage: npx ts-node -r tsconfig-paths/register scripts/seed-danane-presentation.ts <ecoleId>');
  process.exit(1);
}

const schoolSeed = path.resolve(__dirname, 'seed-school-demo.ts');
const extrasSeed = path.resolve(__dirname, 'seed-demo-extras.cjs');

function runStep(label: string, command: string, args: string[]): void {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(command, args, { stdio: 'inherit', env: process.env });
  if (result.status !== 0) {
    const code = result.status ?? 1;
    console.error(`Echec de ${label} (code ${code}).`);
    process.exit(code);
  }
}

runStep('Seed socle Danane', process.execPath, [
  '-r', 'ts-node/register',
  '-r', 'tsconfig-paths/register',
  schoolSeed,
  ecoleIdArg,
]);

runStep('Seed extras de presentation', process.execPath, [
  extrasSeed,
  ecoleIdArg,
]);

console.log('\nSeed de presentation Danane termine.');
