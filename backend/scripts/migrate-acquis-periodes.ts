/** Explicit input files and URI only: never loads .env or connects by default. */
import { readFileSync } from 'node:fs';
import { createConnection } from 'mongoose';
import { Acquis, AcquisSchema } from '../src/acquis/acquis.schema';
import {
  applyAcquisMigration,
  planLegacyAcquis,
  LegacyAcquisRow,
} from '../src/acquis/legacy-acquis-migration';

async function main() {
  const args = process.argv.slice(2);
  const value = (name: string) => args[args.indexOf(name) + 1];
  if (!args.includes('--input'))
    throw new Error('--input requis : export JSON des anciens acquis');
  const rows = JSON.parse(
    readFileSync(value('--input'), 'utf8'),
  ) as LegacyAcquisRow[];
  const verified = args.includes('--verified')
    ? JSON.parse(readFileSync(value('--verified'), 'utf8'))
    : {};
  const plan = planLegacyAcquis(rows, verified);
  if (!args.includes('--apply')) {
    process.stdout.write(JSON.stringify(plan, null, 2) + '\n');
    return;
  }
  if (!args.includes('--uri') || !/^mongodb(\+srv)?:\/\//.test(value('--uri')))
    throw new Error('--uri explicite requis pour appliquer le plan');
  if (plan.blocked.length)
    throw new Error(
      'Des périodes restent ambiguës : fournissez les correspondances vérifiées ou un export limité aux lignes validées.',
    );
  const connection = await createConnection(value('--uri')).asPromise();
  try {
    const count = await applyAcquisMigration(
      connection.model(Acquis.name, AcquisSchema),
      plan.ready,
    );
    process.stdout.write(`${count} acquis migrés.\n`);
  } finally {
    await connection.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
