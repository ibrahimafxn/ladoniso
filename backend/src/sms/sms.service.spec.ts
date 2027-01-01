import { Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { SmsService, SendSmsJobData } from './sms.service';

const ECOLE_ID = new Types.ObjectId().toHexString();
const DEST_ID = new Types.ObjectId().toHexString();

/** Config minimale : aucune credential AT → atSms reste null (pas de require réel). */
function makeConfig(values: Record<string, string> = {}): ConfigService {
  const defaults: Record<string, string> = {
    SMS_ENABLED: 'true',
    REDIS_ENABLED: 'true',
  };
  return {
    get: jest.fn(
      (key: string, def?: string) => values[key] ?? defaults[key] ?? def,
    ),
  } as unknown as ConfigService;
}

function makeLogModel() {
  return {
    create: jest.fn().mockResolvedValue({ _id: 'log-1' }),
    findByIdAndUpdate: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ _id: 'log-1' }]),
    }),
  };
}

function makeSettingsModel(settings: unknown = null) {
  return {
    findOne: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(settings),
    }),
    findOneAndUpdate: jest.fn().mockResolvedValue({ _id: 'set-1' }),
  };
}

function makeUserModel(user: unknown) {
  return {
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest
        .fn()
        .mockResolvedValue(
          user && typeof user === 'object' && 'telephone' in user
            ? { contactOptInPhone: user.telephone, ...user }
            : user,
        ),
    }),
  };
}

function makeQueue() {
  return { add: jest.fn().mockResolvedValue(undefined) };
}

interface Deps {
  config?: ConfigService;
  logModel?: ReturnType<typeof makeLogModel>;
  settingsModel?: ReturnType<typeof makeSettingsModel>;
  userModel?: ReturnType<typeof makeUserModel>;
  pays?: string;
  queue?: ReturnType<typeof makeQueue>;
}

function build(deps: Deps = {}) {
  const config = deps.config ?? makeConfig();
  const logModel = deps.logModel ?? makeLogModel();
  const settingsModel =
    deps.settingsModel ??
    makeSettingsModel({
      absenceEnabled: true,
      messageEnabled: true,
      paiementRetardEnabled: true,
      bulletinEnabled: true,
    });
  const userModel =
    deps.userModel ??
    makeUserModel({
      telephone: '+2250700000000',
      smsOptIn: true,
      smsOptInAt: new Date(),
    });
  const queue = deps.queue ?? makeQueue();
  const service = new SmsService(
    config,
    logModel as never,
    settingsModel as never,
    userModel as never,
    makeUserModel({ pays: deps.pays ?? 'CI' }) as never,
    queue as never,
  );
  return { service, config, logModel, settingsModel, userModel, queue };
}

describe('SmsService', () => {
  // ── Déclencheurs (enqueueIfEnabled) ───────────────────────────────────────
  it("n'enfile pas si SMS_ENABLED est absent", async () => {
    const config = {
      get: jest.fn((_key: string, def?: string) => def),
    } as unknown as ConfigService;
    const { service, queue } = build({ config });

    const sent = await service.triggerAbsence(
      ECOLE_ID,
      DEST_ID,
      'Awa',
      'Koné',
      '2026-01-10',
    );

    expect(sent).toBe(false);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("n'enfile pas si Redis n'est pas activé", async () => {
    const config = makeConfig({ SMS_ENABLED: 'true', REDIS_ENABLED: 'false' });
    const { service, queue } = build({ config });

    const sent = await service.triggerMessage(ECOLE_ID, DEST_ID, 'Mme Traoré');

    expect(sent).toBe(false);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('refuse un destinataire absent de l’école du rappel', async () => {
    const { service, userModel, queue } = build({
      userModel: makeUserModel(null),
    });
    await expect(
      service.triggerPaiementRetard(ECOLE_ID, DEST_ID, 'Awa', 100),
    ).resolves.toBe(false);
    expect(userModel.findOne).toHaveBeenCalledWith({
      _id: DEST_ID,
      ecoleId: ECOLE_ID,
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('triggerAbsence enfile un job quand le destinataire est joignable', async () => {
    const { service, queue } = build();
    await service.triggerAbsence(
      ECOLE_ID,
      DEST_ID,
      'Awa',
      'Koné',
      '2026-01-10',
    );
    expect(queue.add).toHaveBeenCalledTimes(1);
    const [data, opts] = queue.add.mock.calls[0];
    expect(data).toMatchObject({
      trigger: 'ABSENCE',
      telephone: '+2250700000000',
    });
    expect(data.message).toContain('Awa Koné');
    expect(opts).toMatchObject({ attempts: 3, removeOnComplete: true });
  });

  it("n'enfile pas si le flag du déclencheur est désactivé dans les réglages", async () => {
    const settingsModel = makeSettingsModel({ absenceEnabled: false });
    const { service, queue } = build({ settingsModel });
    await service.triggerAbsence(
      ECOLE_ID,
      DEST_ID,
      'Awa',
      'Koné',
      '2026-01-10',
    );
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("n'enfile pas si le destinataire n'a pas de téléphone", async () => {
    const userModel = makeUserModel({ telephone: null, smsOptIn: true });
    const { service, queue } = build({ userModel });
    await service.triggerMessage(ECOLE_ID, DEST_ID, 'Mme Traoré');
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("n'enfile pas si le destinataire a refusé les SMS (optIn=false)", async () => {
    const userModel = makeUserModel({ telephone: '+225070', smsOptIn: false });
    const { service, queue } = build({ userModel });
    await service.triggerBulletin(ECOLE_ID, DEST_ID, 'Awa', 'T1');
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('triggerPaiementRetard formate le montant en FCFA', async () => {
    const { service, queue } = build();
    await service.triggerPaiementRetard(ECOLE_ID, DEST_ID, 'Koné', 25000);
    expect(queue.add.mock.calls[0][0].message).toContain('FCFA');
  });

  // ── triggerCompteCreé (chemin dédié) ──────────────────────────────────────
  it('triggerCompteCreé ne fait rien si la fonctionnalité est désactivée', async () => {
    const settingsModel = makeSettingsModel({ compteCreéEnabled: false });
    const { service, queue } = build({ settingsModel });
    await service.triggerCompteCreé(ECOLE_ID, DEST_ID);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('triggerCompteCreé enfile une notification sans identifiants quand activé', async () => {
    const settingsModel = makeSettingsModel({ compteCreéEnabled: true });
    const { service, queue } = build({ settingsModel });
    await service.triggerCompteCreé(ECOLE_ID, DEST_ID);
    expect(queue.add).toHaveBeenCalledTimes(1);
    expect(queue.add.mock.calls[0][0].message).not.toMatch(/mot de passe|@/i);
  });

  // ── sendNow ───────────────────────────────────────────────────────────────
  const jobData: SendSmsJobData = {
    ecoleId: ECOLE_ID,
    destinataireId: DEST_ID,
    telephone: '+225 07.00.00.00.00',
    message: 'Bonjour',
    trigger: 'ABSENCE',
  };

  it.each(['76 12 34 56', '+22376123456', '00223 76-12-34-56'])(
    'normalise %s pour le Mali',
    async (telephone) => {
      const { service, queue } = build({
        pays: 'ML',
        userModel: makeUserModel({
          telephone,
          smsOptIn: true,
          smsOptInAt: new Date(),
        }),
      });
      await expect(
        service.triggerMessage(ECOLE_ID, DEST_ID, 'École'),
      ).resolves.toBe(true);
      expect(queue.add.mock.calls[0][0].telephone).toBe('+22376123456');
    },
  );

  it.each(['+2250700000000', '123', '+22376AB3456'])(
    'refuse %s pour un profil ML',
    async (telephone) => {
      const { service, queue } = build({
        pays: 'ML',
        userModel: makeUserModel({
          telephone,
          smsOptIn: true,
          smsOptInAt: new Date(),
        }),
      });
      await expect(
        service.triggerMessage(ECOLE_ID, DEST_ID, 'École'),
      ).resolves.toBe(false);
      expect(queue.add).not.toHaveBeenCalled();
    },
  );

  it('ne met rien en file sans réglages école', async () => {
    const { service, queue } = build({
      settingsModel: makeSettingsModel(null),
    });
    await service.triggerMessage(ECOLE_ID, DEST_ID, 'École');
    expect(queue.add).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { telephone: '+2250700000000', smsOptIn: true },
    { telephone: '+2250700000000', smsOptIn: false, smsOptInAt: new Date() },
    { telephone: '+2250700000001', smsOptIn: true, smsOptInAt: new Date() },
  ])('bloque un job obsolète ou sans accord daté (%#)', async (user) => {
    const { service, logModel } = build({ userModel: makeUserModel(user) });
    const send = jest.fn();
    Object.assign(service, { atSms: { send } });
    await service.sendNow(jobData);
    expect(send).not.toHaveBeenCalled();
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('neutralise les anciens identifiants avant journalisation et remise au prestataire', async () => {
    const { service, logModel } = build({
      settingsModel: makeSettingsModel({ compteCreéEnabled: true }),
    });
    const send = jest.fn().mockResolvedValue({});
    Object.assign(service, { atSms: { send } });
    await service.sendNow({
      ...jobData,
      trigger: 'COMPTE_CREE',
      message: 'ancien-secret',
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      JSON.stringify([send.mock.calls, logModel.create.mock.calls]),
    ).not.toContain('ancien-secret');
  });

  it('sendNow marque le log en échec quand les SMS sont désactivés', async () => {
    const config = makeConfig({ SMS_ENABLED: 'false' });
    const { service, logModel } = build({ config });
    await service.sendNow(jobData);
    expect(logModel.create).toHaveBeenCalled();
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('sendNow marque le log en échec quand le provider est absent', async () => {
    const { service, logModel } = build();
    await service.sendNow(jobData);
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({ errorMessage: 'Provider non configuré' }),
    );
  });

  it('sendNow envoie via le provider et marque le log « sent » en cas de succès', async () => {
    const { service, logModel } = build();
    const send = jest.fn().mockResolvedValue({
      SMSMessageData: { Recipients: [{ status: 'Success', messageId: 'm-1' }] },
    });
    (service as unknown as { atSms: unknown }).atSms = { send };
    await service.sendNow(jobData);
    // Le téléphone est normalisé (espaces/points/tirets retirés)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: ['+2250700000000'] }),
    );
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({ status: 'sent', providerMessageId: 'm-1' }),
    );
  });

  it('sendNow marque « failed » si le destinataire est rejeté par le provider', async () => {
    const { service, logModel } = build();
    (service as unknown as { atSms: unknown }).atSms = {
      send: jest.fn().mockResolvedValue({
        SMSMessageData: { Recipients: [{ status: 'UserInBlacklist' }] },
      }),
    };
    await service.sendNow(jobData);
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({
        status: 'failed',
        errorMessage: 'UserInBlacklist',
      }),
    );
  });

  it('sendNow traite une erreur 401 comme un échec auth non rejeté', async () => {
    const { service, logModel } = build();
    (service as unknown as { atSms: unknown }).atSms = {
      send: jest.fn().mockRejectedValue({ response: { status: 401 } }),
    };
    await expect(service.sendNow(jobData)).resolves.toBeUndefined();
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({
        status: 'failed',
        errorMessage: expect.stringContaining('Authentification SMS refusée'),
      }),
    );
  });

  it('sendNow relance les erreurs réseau génériques (pour retry Bull)', async () => {
    const { service, logModel } = build();
    (service as unknown as { atSms: unknown }).atSms = {
      send: jest.fn().mockRejectedValue(new Error('ETIMEDOUT')),
    };
    await expect(service.sendNow(jobData)).rejects.toThrow(
      'Erreur de communication',
    );
    expect(logModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'log-1',
      expect.objectContaining({
        status: 'failed',
        errorMessage: expect.stringContaining('Erreur de communication'),
      }),
    );
  });

  // ── Accesseurs ──────────────────────────────────────────────────────────--
  it('getLogs applique le filtre école, le tri et la limite', async () => {
    const logModel = makeLogModel();
    const { service } = build({ logModel });
    const res = await service.getLogs(ECOLE_ID, 50);
    expect(logModel.find).toHaveBeenCalled();
    expect(logModel.find().sort).toHaveBeenCalledWith({ sentAt: -1 });
    expect(logModel.find().limit).toHaveBeenCalledWith(50);
    expect(res).toEqual([{ _id: 'log-1' }]);
  });

  it('getLogs borne la limite pour éviter les requêtes lourdes', async () => {
    const logModel = makeLogModel();
    const { service } = build({ logModel });
    await service.getLogs(ECOLE_ID, 50_000);
    expect(logModel.find().limit).toHaveBeenCalledWith(100);
  });

  it('upsertSettings effectue un upsert sur les réglages école', async () => {
    const settingsModel = makeSettingsModel();
    const { service } = build({ settingsModel });
    await service.upsertSettings(ECOLE_ID, {
      absenceEnabled: false,
      senderId: 'DONISO-LONG-SENDER',
      ecoleId: new Types.ObjectId() as never,
      messageEnabled: 'non' as never,
    });
    const [filter, update, opts] = settingsModel.findOneAndUpdate.mock.calls[0];
    expect(filter).toHaveProperty('ecoleId');
    expect(update).toEqual({
      $set: { absenceEnabled: false, senderId: 'DONISO-LONG' },
    });
    expect(opts).toMatchObject({ upsert: true, returnDocument: 'after' });
  });
});
