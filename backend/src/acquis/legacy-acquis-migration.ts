import { Model, Types } from 'mongoose';
import { assertAcquisPeriode } from './acquis-periode';
import { Acquis } from './acquis.schema';

export interface LegacyAcquisRow {
  _id: string;
  ecoleId: string;
  eleveId: string;
  competence: string;
  periode: string;
}
export interface AcquisMigrationEntry extends LegacyAcquisRow {
  target: string;
}
export function planLegacyAcquis(
  rows: LegacyAcquisRow[],
  verified: Record<string, string> = {},
) {
  const ready: AcquisMigrationEntry[] = [],
    blocked: { id: string; reason: string }[] = [];
  const targets = new Set(
    rows
      .filter((row) => /^\d{4}-\d{4}-T[123]$/.test(row.periode))
      .map((row) =>
        JSON.stringify([row.ecoleId, row.eleveId, row.competence, row.periode]),
      ),
  );
  for (const row of rows) {
    if (/^\d{4}-\d{4}-T[123]$/.test(row.periode)) continue;
    const legacy = /^(\d{4})-S([12])$/.exec(row.periode);
    const target =
      verified[row._id] ??
      (legacy?.[2] === '2' ? `${legacy[1]}-${+legacy[1] + 1}-T2` : undefined);
    if (!legacy || !target) {
      blocked.push({
        id: row._id,
        reason: 'Année et trimestre à vérifier sur la source originale.',
      });
      continue;
    }
    assertAcquisPeriode(target);
    const [start, end, trimestre] = target.split('-');
    const expected =
      trimestre === 'T3'
        ? `${end}-S1`
        : `${start}-S${trimestre === 'T2' ? '2' : '1'}`;
    if (expected !== row.periode)
      throw new Error(`Correspondance incompatible pour ${row._id}`);
    const key = JSON.stringify([
      row.ecoleId,
      row.eleveId,
      row.competence,
      target,
    ]);
    if (targets.has(key))
      throw new Error(
        `Deux anciennes saisies visent la même évaluation : ${row._id}`,
      );
    targets.add(key);
    ready.push({ ...row, target });
  }
  return { ready, blocked };
}

/** Explicit plan only, all-or-nothing; never overwrites an existing evaluation. */
export async function applyAcquisMigration(
  model: Model<Acquis>,
  entries: AcquisMigrationEntry[],
): Promise<number> {
  for (const entry of entries) {
    if (
      !Types.ObjectId.isValid(entry._id) ||
      !Types.ObjectId.isValid(entry.ecoleId) ||
      !Types.ObjectId.isValid(entry.eleveId)
    )
      throw new Error('Identifiant de plan invalide');
    const plan = planLegacyAcquis([entry], { [entry._id]: entry.target });
    if (plan.ready.length !== 1) throw new Error('Plan non applicable');
  }
  const session = await model.db.startSession();
  try {
    return await session.withTransaction(async () => {
      let updated = 0;
      for (const entry of entries) {
        const scope = {
          _id: new Types.ObjectId(entry._id),
          ecoleId: new Types.ObjectId(entry.ecoleId),
          eleveId: new Types.ObjectId(entry.eleveId),
          competence: entry.competence,
        };
        const tenant = {
          ecoleId: { $in: [scope.ecoleId, entry.ecoleId] },
          eleveId: { $in: [scope.eleveId, entry.eleveId] },
        };
        const existing = await model.collection.findOne(
          { ...tenant, competence: entry.competence, periode: entry.target },
          { session },
        );
        if (existing)
          throw new Error(
            `Évaluation cible déjà présente : ${entry._id}. Aucune fusion automatique.`,
          );
        const result = await model.collection.updateOne(
          { ...scope, ...tenant, periode: entry.periode },
          {
            $set: {
              periode: entry.target,
              ecoleId: scope.ecoleId,
              eleveId: scope.eleveId,
            },
          },
          { session },
        );
        if (result.modifiedCount !== 1)
          throw new Error(`Source modifiée ou introuvable : ${entry._id}`);
        updated++;
      }
      return updated;
    });
  } finally {
    await session.endSession();
  }
}
