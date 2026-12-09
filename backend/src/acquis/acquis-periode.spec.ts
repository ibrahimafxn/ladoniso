import { assertAcquisPeriode, acquisPeriodesAnnee } from './acquis-periode';
import { AcquisService } from './acquis.service';
import { NiveauMaitrise } from './acquis.schema';
import { Types } from 'mongoose';

describe('Périodes des acquis', () => {
  it('ne partage aucune période entre deux années scolaires successives', () => {
    const previous = acquisPeriodesAnnee('2025-2026');
    const next = acquisPeriodesAnnee('2026-2027');
    expect(previous.filter((periode) => next.includes(periode))).toEqual([]);
    previous
      .concat(next)
      .forEach((periode) =>
        expect(() => assertAcquisPeriode(periode)).not.toThrow(),
      );
  });

  it.each([
    '2026-S1',
    '2026-T1',
    '2026-2026-T1',
    '2026-2028-T1',
    '2026-2027-T4',
  ])('refuse une écriture sur la clé ambiguë ou invalide %s', (periode) => {
    expect(() => assertAcquisPeriode(periode)).toThrow('période');
  });

  it('conserve deux évaluations distinctes à la rentrée et laisse les anciennes données lisibles', async () => {
    const ecoleId = new Types.ObjectId().toString();
    const eleveId = new Types.ObjectId().toString();
    const documents = new Map<string, unknown>();
    documents.set('2026-S1', {
      periode: '2026-S1',
      niveau: NiveauMaitrise.ACQUIS,
    });
    const model = {
      findOneAndUpdate: jest.fn((filter, update) => {
        documents.set(filter.periode, update.$set);
        return { lean: () => ({ exec: async () => update.$set }) };
      }),
      find: jest.fn((filter) => ({
        sort: () => ({
          lean: () => ({ exec: async () => [documents.get(filter.periode)] }),
        }),
      })),
    };
    const eleves = {
      findById: () => ({
        select: () => ({
          lean: () => ({ exec: async () => ({ ecoleId, parentIds: [] }) }),
        }),
      }),
    };
    const service = new AcquisService(
      model as never,
      eleves as never,
      {} as never,
      { getSectionIdsForUser: async () => null } as never,
    );
    const user = { userId: 'direction', roles: ['DIRECTEUR'] };
    for (const periode of ['2025-2026-T3', '2026-2027-T1']) {
      await service.upsert(
        {
          ecoleId,
          eleveId,
          competence: 'Lecture',
          niveau: NiveauMaitrise.EN_COURS,
          periode,
        },
        user,
      );
    }
    expect(documents.size).toBe(3);
    expect(
      await service.findByEleve(eleveId, ecoleId, user, '2026-S1'),
    ).toEqual([{ periode: '2026-S1', niveau: NiveauMaitrise.ACQUIS }]);
    await expect(
      service.upsert(
        {
          ecoleId,
          eleveId,
          competence: 'Lecture',
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2026-S1',
        },
        user,
      ),
    ).rejects.toThrow('anciennes périodes');
    expect(documents.size).toBe(3);
  });
});
