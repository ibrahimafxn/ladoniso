import { Test, TestingModule } from '@nestjs/testing';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DevicesService } from './devices.service';
import {
  PushToken,
  PushTokenDocument,
  PushTokenSchema,
} from './push-token.schema';

describe('DevicesService — propriété FCM (intégration MongoDB)', () => {
  let mongo: MongoMemoryServer;
  let moduleRef: TestingModule;
  let service: DevicesService;
  let model: Model<PushTokenDocument>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      instance: { launchTimeout: 60_000 },
    });
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongo.getUri()),
        MongooseModule.forFeature([
          { name: PushToken.name, schema: PushTokenSchema },
        ]),
      ],
      providers: [DevicesService],
    }).compile();
    await moduleRef.init();
    service = moduleRef.get(DevicesService);
    model = moduleRef.get<Model<PushTokenDocument>>(
      getModelToken(PushToken.name),
    );
    await model.syncIndexes();
  }, 120_000);

  beforeEach(async () => {
    await model.deleteMany({});
  });

  afterAll(async () => {
    await moduleRef?.close();
    await mongo?.stop();
  });

  it('transfère un même appareil du compte A au compte B sans doublon', async () => {
    const userA = new Types.ObjectId();
    const userB = new Types.ObjectId();
    const ecoleId = new Types.ObjectId().toHexString();

    await service.registerToken(
      userA.toHexString(),
      ecoleId,
      'device-shared',
      'android',
    );
    await service.registerToken(
      userB.toHexString(),
      ecoleId,
      'device-shared',
      'android',
    );

    const docs = await model.find({ fcmToken: 'device-shared' }).lean();
    expect(docs).toHaveLength(1);
    expect(docs[0].userId.toString()).toBe(userB.toHexString());
  });

  it('absorbe les doublons historiques lors de la prochaine revendication du device', async () => {
    const oldA = new Types.ObjectId();
    const oldB = new Types.ObjectId();
    const current = new Types.ObjectId();
    const ecoleId = new Types.ObjectId().toHexString();

    await model.create([
      { userId: oldA, fcmToken: 'legacy-shared', platform: 'android' },
      { userId: oldB, fcmToken: 'legacy-shared', platform: 'android' },
    ]);
    expect(await model.countDocuments({ fcmToken: 'legacy-shared' })).toBe(2);

    await service.registerToken(
      current.toHexString(),
      ecoleId,
      'legacy-shared',
      'android',
    );

    const docs = await model.find({ fcmToken: 'legacy-shared' }).lean();
    expect(docs).toHaveLength(1);
    expect(docs[0].userId.toString()).toBe(current.toHexString());
  });

  it('reste mono-propriétaire sous des revendications concurrentes', async () => {
    const userA = new Types.ObjectId().toHexString();
    const userB = new Types.ObjectId().toHexString();
    const ecoleId = new Types.ObjectId().toHexString();

    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        service.registerToken(
          index % 2 === 0 ? userA : userB,
          ecoleId,
          'concurrent-device',
          'android',
        ),
      ),
    );

    const docs = await model.find({ fcmToken: 'concurrent-device' }).lean();
    expect(docs).toHaveLength(1);
    expect([userA, userB]).toContain(docs[0].userId.toString());
  });
});
