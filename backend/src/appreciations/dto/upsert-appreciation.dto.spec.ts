import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpsertAppreciationDto } from './upsert-appreciation.dto';

// Non-régression : le body était typé en objet littéral TS, ignoré par le
// ValidationPipe global. `periode` était injectée telle quelle dans un
// filtre Mongo (`findOneAndUpdate({ eleveId, periode }, ...)`) — un objet
// `{"$ne": null}` matchait n'importe quelle période existante de l'élève et
// l'écrasait. Cf. rapport d'audit API.
describe('UpsertAppreciationDto', () => {
  const eleveId = '64f1a7e8f2a6b1c3d4e5f601';

  it('accepte un body valide', async () => {
    const dto = plainToInstance(UpsertAppreciationDto, {
      eleveId,
      periode: '2026-T1',
      texte: 'Bons progrès ce trimestre.',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('refuse une periode qui est un objet (injection d’opérateur Mongo)', async () => {
    const dto = plainToInstance(UpsertAppreciationDto, {
      eleveId,
      periode: { $ne: null },
      texte: 'x',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'periode')).toBe(true);
  });

  it('refuse une periode vide', async () => {
    const dto = plainToInstance(UpsertAppreciationDto, {
      eleveId,
      periode: '',
      texte: 'x',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'periode')).toBe(true);
  });

  it('refuse un eleveId qui n’est pas un ObjectId valide', async () => {
    const dto = plainToInstance(UpsertAppreciationDto, {
      eleveId: 'pas-un-id',
      periode: '2026-T1',
      texte: 'x',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'eleveId')).toBe(true);
  });

  it('refuse un texte qui est un objet', async () => {
    const dto = plainToInstance(UpsertAppreciationDto, {
      eleveId,
      periode: '2026-T1',
      texte: { $ne: null },
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'texte')).toBe(true);
  });
});
