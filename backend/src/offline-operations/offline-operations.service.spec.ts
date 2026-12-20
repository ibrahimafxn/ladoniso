import { OfflineOperationsService } from './offline-operations.service';
import { ConflictException } from '@nestjs/common';

it('ne rejoue pas une écriture et isole les identifiants par espace', async () => {
  const saved = new Map<string, Record<string, unknown>>();
  type Key = { scope: string; operationId: string };
  const key = (k: Key) => JSON.stringify([k.scope, k.operationId]);
  const model = {
    create: async (row: Key) => {
      if (saved.has(key(row))) throw Object.assign(new Error(), { code: 11000 });
      saved.set(key(row), { ...row });
    },
    findOne: (k: Key) => ({ lean: () => ({ exec: async () => saved.get(key(k)) }) }),
    updateOne: (k: Key, update: { $set: object }) => ({
      exec: async () => saved.set(key(k), { ...saved.get(key(k)), ...update.$set }),
    }),
  };
  const service = new OfflineOperationsService(model as never);
  const run = jest.fn().mockResolvedValue({ status: 201, body: { ok: true } });
  const result = await service.execute('A', 'op1', 'appel', run);
  expect(await service.execute('A', 'op1', 'appel', run)).toEqual(result);
  expect(run).toHaveBeenCalledTimes(1);
  await expect(service.execute('A', 'op1', 'autre', run)).rejects.toThrow(ConflictException);
  await service.execute('B', 'op1', 'appel', run);
  expect(run).toHaveBeenCalledTimes(2);
});
