import { DevicesService } from './devices.service';
import { Types } from 'mongoose';

const USER_ID = new Types.ObjectId().toHexString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOneAndUpdate: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue([{ fcmToken: 'token-1' }]),
    }),
    deleteOne: jest.fn().mockResolvedValue(undefined),
    deleteMany: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  } as any;
}

describe('DevicesService', () => {
  it('enregistre ou met à jour un token FCM', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    await service.registerToken(USER_ID, 'token-1', 'android');
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: expect.any(Object), fcmToken: 'token-1' },
      { platform: 'android', lastSeenAt: expect.any(Date) },
      { upsert: true, returnDocument: 'after' },
    );
  });

  it('retourne les tokens d’un utilisateur', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ fcmToken: 'token-a' }]),
      }),
    });
    const service = new DevicesService(model);
    const result = await service.getTokensForUser(USER_ID);
    expect(result).toEqual(['token-a']);
  });

  it('retourne les tokens de plusieurs utilisateurs', async () => {
    const otherUserId = new Types.ObjectId().toHexString();
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest
          .fn()
          .mockResolvedValue([
            { fcmToken: 'token-a' },
            { fcmToken: 'token-b' },
          ]),
      }),
    });
    const service = new DevicesService(model);
    const result = await service.getTokensForUsers([USER_ID, otherUserId]);
    expect(result).toEqual(['token-a', 'token-b']);
    expect(model.find).toHaveBeenCalledWith({
      userId: { $in: expect.any(Array) },
    });
  });

  it('supprime un token FCM en le BORNANT au propriétaire (SEC)', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    await service.removeToken(USER_ID, 'token-1');
    // Sans le userId, un utilisateur authentifié désenregistrait le device
    // d'un autre (déni de notifications) en fournissant son fcmToken.
    expect(model.deleteOne).toHaveBeenCalledWith({
      userId: expect.any(Object),
      fcmToken: 'token-1',
    });
  });

  it('supprime tous les tokens d’un utilisateur', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    await service.removeAllForUser(USER_ID);
    expect(model.deleteMany).toHaveBeenCalledWith({
      userId: expect.any(Object),
    });
  });
});
