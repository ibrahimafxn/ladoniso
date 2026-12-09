import { DevicesService } from './devices.service';
import { Types } from 'mongoose';

const USER_ID = new Types.ObjectId().toHexString();
const ECOLE_ID = new Types.ObjectId().toHexString();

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
  it('revendique un token FCM par une clé appareil déterministe', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    await service.registerToken(USER_ID, ECOLE_ID, 'token-1', 'android');

    const tokenId = model.findOneAndUpdate.mock.calls[0][0]
      ._id as Types.ObjectId;
    expect(tokenId).toBeInstanceOf(Types.ObjectId);
    expect(model.deleteMany).toHaveBeenCalledWith({
      fcmToken: 'token-1',
      _id: { $ne: tokenId },
    });
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: tokenId },
      {
        $set: {
          userId: expect.any(Types.ObjectId),
          ecoleId: expect.any(Types.ObjectId),
          fcmToken: 'token-1',
          platform: 'android',
          lastSeenAt: expect.any(Date),
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
  });

  it('retente sans upsert si deux premières revendications entrent en collision Mongo', async () => {
    const findOneAndUpdate = jest
      .fn()
      .mockRejectedValueOnce({ code: 11000 })
      .mockResolvedValueOnce(undefined);
    const model = makeModel({ findOneAndUpdate });
    const service = new DevicesService(model);

    await expect(
      service.registerToken(USER_ID, ECOLE_ID, 'race-token', 'android'),
    ).resolves.toBeUndefined();

    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
    const firstId = (
      findOneAndUpdate.mock.calls[0][0] as { _id: Types.ObjectId }
    )._id;
    const secondId = (
      findOneAndUpdate.mock.calls[1][0] as { _id: Types.ObjectId }
    )._id;
    expect(firstId.toHexString()).toBe(secondId.toHexString());
    expect(findOneAndUpdate.mock.calls[0][2]).toEqual({
      upsert: true,
      returnDocument: 'after',
    });
    expect(findOneAndUpdate.mock.calls[1][2]).toEqual({
      upsert: false,
      returnDocument: 'after',
    });
  });

  it('propage une erreur Mongo qui n’est pas une collision de clé', async () => {
    const model = makeModel({
      findOneAndUpdate: jest.fn().mockRejectedValue(new Error('mongo down')),
    });
    const service = new DevicesService(model);

    await expect(
      service.registerToken(USER_ID, ECOLE_ID, 'token-error', 'android'),
    ).rejects.toThrow('mongo down');
  });

  it('transfère le même appareil entre comptes au lieu de créer deux propriétaires', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    const otherUserId = new Types.ObjectId().toHexString();

    await service.registerToken(
      USER_ID,
      ECOLE_ID,
      'shared-device-token',
      'android',
    );
    await service.registerToken(
      otherUserId,
      ECOLE_ID,
      'shared-device-token',
      'android',
    );

    const firstId = (
      model.findOneAndUpdate.mock.calls[0][0] as { _id: Types.ObjectId }
    )._id;
    const secondId = (
      model.findOneAndUpdate.mock.calls[1][0] as { _id: Types.ObjectId }
    )._id;
    expect(firstId.toHexString()).toBe(secondId.toHexString());

    const firstOwner = (
      model.findOneAndUpdate.mock.calls[0][1] as {
        $set: { userId: Types.ObjectId };
      }
    ).$set.userId;
    const secondOwner = (
      model.findOneAndUpdate.mock.calls[1][1] as {
        $set: { userId: Types.ObjectId };
      }
    ).$set.userId;
    expect(firstOwner.toHexString()).toBe(USER_ID);
    expect(secondOwner.toHexString()).toBe(otherUserId);
  });

  it('produit des clés appareil différentes pour deux tokens FCM différents', async () => {
    const model = makeModel();
    const service = new DevicesService(model);

    await service.registerToken(USER_ID, ECOLE_ID, 'token-a', 'android');
    await service.registerToken(USER_ID, ECOLE_ID, 'token-b', 'android');

    const firstId = (
      model.findOneAndUpdate.mock.calls[0][0] as { _id: Types.ObjectId }
    )._id;
    const secondId = (
      model.findOneAndUpdate.mock.calls[1][0] as { _id: Types.ObjectId }
    )._id;
    expect(firstId.toHexString()).not.toBe(secondId.toHexString());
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

  it('filtre les tokens par utilisateur et tenant quand ecoleId est fourni', async () => {
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ fcmToken: 'token-a' }]),
      }),
    });
    const service = new DevicesService(model);
    const result = await service.getTokensForUser(USER_ID, ECOLE_ID);
    expect(result).toEqual(['token-a']);
    expect(model.find).toHaveBeenCalledWith({
      userId: expect.any(Types.ObjectId),
      ecoleId: expect.any(Types.ObjectId),
    });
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

  it('filtre les tokens de plusieurs utilisateurs par tenant quand ecoleId est fourni', async () => {
    const otherUserId = new Types.ObjectId().toHexString();
    const model = makeModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ fcmToken: 'token-a' }]),
      }),
    });
    const service = new DevicesService(model);
    await service.getTokensForUsers([USER_ID, otherUserId], ECOLE_ID);
    expect(model.find).toHaveBeenCalledWith({
      userId: { $in: expect.any(Array) },
      ecoleId: expect.any(Types.ObjectId),
    });
  });

  it('supprime un token FCM en le BORNANT au propriétaire (SEC)', async () => {
    const model = makeModel();
    const service = new DevicesService(model);
    await service.removeToken(USER_ID, 'token-1');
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
