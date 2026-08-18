import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { MessagesService } from './messages.service';
import { TypeMessage } from './message.schema';
import { CryptoService } from '../crypto/crypto.service';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const VALID_KEY = 'a'.repeat(64);
const ECOLE_ID = new Types.ObjectId();
const USER_A = new Types.ObjectId(); // expéditeur
const USER_B = new Types.ObjectId(); // destinataire
const OTHER = new Types.ObjectId(); // tiers

function makeCrypto(): CryptoService {
  const cfg = {
    getOrThrow: jest.fn().mockReturnValue(VALID_KEY),
  } as unknown as ConfigService;
  return new CryptoService(cfg);
}

function makeMsg(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    ecoleId: ECOLE_ID,
    expediteurId: USER_A,
    destinataireId: USER_B,
    sujet: 'Test',
    corps: makeCrypto().encrypt('Bonjour'),
    lu: false,
    expireAt: new Date(Date.now() + 86_400_000),
    ...overrides,
  };
}

function makeUserModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    find: jest
      .fn()
      .mockImplementation((query?: { _id?: { $in?: Types.ObjectId[] } }) => ({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(
          (query?._id?.$in ?? []).map((id) => ({
            _id: id,
            email: `${id.toString()}@test.ci`,
            roles: ['PARENT'],
          })),
        ),
      })),
    // Par défaut, considère tous les destinataires comme membres de l'école
    // (le nombre demandé == le nombre "trouvé") ; les tests de cloisonnement
    // écrasent ce mock pour simuler un destinataire hors périmètre.
    countDocuments: jest
      .fn()
      .mockImplementation((query: { _id?: { $in: unknown[] } }) =>
        Promise.resolve(query?._id?.$in?.length ?? 0),
      ),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    countDocuments: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

function makeSectionModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    ...overrides,
  };
}

function makeGateway() {
  return { notifyNewMessage: jest.fn(), notifyMessageRead: jest.fn() };
}

function makeNotifService() {
  return { create: jest.fn().mockResolvedValue(undefined) };
}

function makeUploadService() {
  return {
    uploadFile: jest.fn().mockImplementation(async (path: string) => path),
    getSignedUrl: jest
      .fn()
      .mockImplementation(async (path: string) => `https://cdn.test/${path}`),
  };
}

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const msg = makeMsg();
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    countDocuments: jest.fn().mockResolvedValue(0),
    create: jest.fn().mockResolvedValue({
      ...msg,
      toObject: () => msg,
    }),
    ...overrides,
  };
}

function makeService(
  model = makeModel(),
  crypto = makeCrypto(),
  deps: {
    userModel?: ReturnType<typeof makeUserModel>;
    eleveModel?: ReturnType<typeof makeEleveModel>;
    sectionModel?: ReturnType<typeof makeSectionModel>;
    gateway?: ReturnType<typeof makeGateway>;
    notifService?: ReturnType<typeof makeNotifService>;
    uploadService?: ReturnType<typeof makeUploadService>;
  } = {},
) {
  return new MessagesService(
    model as never,
    (deps.userModel ?? makeUserModel()) as never,
    (deps.eleveModel ?? makeEleveModel()) as never,
    (deps.sectionModel ?? makeSectionModel()) as never,
    crypto,
    (deps.gateway ?? makeGateway()) as never,
    (deps.notifService ?? makeNotifService()) as never,
    (deps.uploadService ?? makeUploadService()) as never,
  );
}

describe('MessagesService', () => {
  describe('findInbox', () => {
    it('retourne une page vide', async () => {
      const service = makeService();
      const result = await service.findInbox(
        ECOLE_ID.toHexString(),
        USER_B.toHexString(),
      );
      expect(result.items).toHaveLength(0);
      expect(result.total).toBe(0);
    });

    it('déchiffre le corps des messages', async () => {
      const crypto = makeCrypto();
      const msg = { ...makeMsg(), corps: crypto.encrypt('Contenu secret') };
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          skip: jest.fn().mockReturnThis(),
          limit: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([msg]),
        }),
        countDocuments: jest.fn().mockResolvedValue(1),
      });
      const service = makeService(model, crypto);
      const result = await service.findInbox(
        ECOLE_ID.toHexString(),
        USER_B.toHexString(),
      );
      expect(result.items[0].corps).toBe('Contenu secret');
    });
  });

  describe('findSent', () => {
    it('retourne les messages envoyés', async () => {
      const service = makeService();
      const result = await service.findSent(
        ECOLE_ID.toHexString(),
        USER_A.toHexString(),
      );
      expect(Array.isArray(result.items)).toBe(true);
    });
  });

  describe('findById', () => {
    it('lève NotFoundException si message inexistant', async () => {
      const service = makeService();
      await expect(
        service.findById(
          'nonexistent',
          USER_A.toHexString(),
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ni expéditeur ni destinataire', async () => {
      const msg = makeMsg();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(msg),
        }),
      });
      const service = makeService(model);
      await expect(
        service.findById(
          msg._id.toHexString(),
          OTHER.toHexString(),
          ECOLE_ID.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lève ForbiddenException si le message appartient à une autre école (cloisonnement)', async () => {
      // Un destinataire légitime du message, mais dont la requête porte
      // l'ecoleId d'une AUTRE école (ex. JWT désynchronisé, ou tentative
      // d'accès via un id de message deviné) — doit être refusé.
      const msg = makeMsg();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(msg),
        }),
      });
      const service = makeService(model);
      await expect(
        service.findById(
          msg._id.toHexString(),
          USER_B.toHexString(),
          new Types.ObjectId().toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('retourne le message déchiffré pour le destinataire', async () => {
      const crypto = makeCrypto();
      const msg = {
        ...makeMsg(),
        corps: crypto.encrypt('Message confidentiel'),
      };
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(msg),
        }),
      });
      const service = makeService(model, crypto);
      const result = await service.findById(
        msg._id.toHexString(),
        USER_B.toHexString(),
        ECOLE_ID.toHexString(),
      );
      expect(result.corps).toBe('Message confidentiel');
    });
  });

  describe('send', () => {
    it('chiffre le corps et crée le message', async () => {
      const model = makeModel();
      const crypto = makeCrypto();
      const service = makeService(model, crypto);
      const result = await service.send(
        {
          ecoleId: ECOLE_ID.toHexString(),
          destinataireId: USER_B.toHexString(),
          sujet: 'Réunion',
          corps: 'Bonjour, réunion vendredi.',
        },
        USER_A.toHexString(),
      );
      expect(model.create).toHaveBeenCalled();
      const createArg = model.create.mock.calls[0][0] as { corps: string };
      // Le corps persisté doit être chiffré (≠ plaintext)
      expect(createArg.corps).not.toBe('Bonjour, réunion vendredi.');
      // Le résultat renvoyé doit être déchiffré
      expect(result.corps).toBe('Bonjour');
    });

    it("refuse qu'un membre du personnel (non-parent) envoie à un destinataire d'une AUTRE école", async () => {
      // Bug de cloisonnement corrigé : seuls les parents étaient vérifiés
      // (assertParentCanSendTo). Un ENSEIGNANT/ATSEM/DIRECTEUR/ADMIN pouvait
      // envoyer un message — et déclencher la notification + le push temps
      // réel — vers n'importe quel destinataireId fourni par le client,
      // sans aucune vérification qu'il appartient à la même école.
      const userModel = makeUserModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([]), // destinataire introuvable dans cette école
        }),
      });
      const service = makeService(makeModel(), makeCrypto(), { userModel });

      await expect(
        service.send(
          {
            ecoleId: ECOLE_ID.toHexString(),
            destinataireId: OTHER.toHexString(), // utilisateur d'une autre école
            sujet: 'Test',
            corps: 'Bonjour',
          },
          {
            userId: USER_A.toHexString(),
            roles: ['ENSEIGNANT'],
            email: 'ens@test.ci',
            prenom: 'Aminata',
            nom: 'Kone',
            ecoleId: ECOLE_ID.toHexString(),
            mfaVerified: true,
          },
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(userModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ ecoleId: ECOLE_ID.toHexString() }),
      );
    });

    it("autorise un directeur à écrire à un parent lié par un élève actif de l'école", async () => {
      const userModel = makeUserModel({
        find: jest
          .fn()
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([]), // User.ecoleId absent ou différent
          })
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest
              .fn()
              .mockResolvedValue([{ _id: USER_B, roles: ['PARENT'] }]),
          }),
      });
      const eleveModel = makeEleveModel({
        countDocuments: jest.fn().mockResolvedValue(1),
      });
      const service = makeService(makeModel(), makeCrypto(), {
        userModel,
        eleveModel,
      });

      await expect(
        service.send(
          {
            ecoleId: ECOLE_ID.toHexString(),
            destinataireId: USER_B.toHexString(),
            sujet: 'Réunion',
            corps: 'Bonjour',
          },
          {
            userId: USER_A.toHexString(),
            roles: ['DIRECTEUR'],
            email: 'dir@test.ci',
            prenom: 'Fatoumata',
            nom: 'Kaba',
            ecoleId: ECOLE_ID.toHexString(),
            mfaVerified: true,
          },
        ),
      ).resolves.toMatchObject({ sujet: 'Test' });
      expect(eleveModel.countDocuments).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: expect.any(Types.ObjectId),
          parentIds: expect.any(Types.ObjectId),
          actif: true,
        }),
      );
    });

    it('refuse qu un parent envoie a un destinataire hors de son perimetre', async () => {
      const userModel = makeUserModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: USER_B,
              email: 'enseignant@test.ci',
              nom: 'Kone',
              prenom: 'Aminata',
              roles: ['ENSEIGNANT'],
            },
          ]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId(),
              prenom: 'Awa',
              nom: 'Diallo',
              sectionId: new Types.ObjectId('64a000000000000000000010'),
            },
          ]),
        }),
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId('64a000000000000000000010'),
              nom: '2nde A',
              enseignantId: USER_B,
            },
          ]),
        }),
      });
      const service = makeService(makeModel(), makeCrypto(), {
        userModel,
        eleveModel,
        sectionModel,
      });

      await expect(
        service.send(
          {
            ecoleId: ECOLE_ID.toHexString(),
            destinataireId: OTHER.toHexString(),
            sujet: 'Test',
            corps: 'Bonjour',
          },
          {
            userId: USER_A.toHexString(),
            roles: ['PARENT'],
            email: 'parent@test.ci',
            prenom: 'Parent',
            nom: 'Test',
            ecoleId: ECOLE_ID.toHexString(),
            mfaVerified: true,
          },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('stocke un message vocal avec url audio signée', async () => {
      const uploadService = makeUploadService();
      const model = makeModel({
        create: jest.fn().mockImplementation(async (payload) => ({
          _id: new Types.ObjectId(),
          ...payload,
          toObject: () => ({ _id: new Types.ObjectId(), ...payload }),
        })),
      });
      const service = makeService(model, makeCrypto(), { uploadService });

      const result = (await service.sendVoice(
        {
          ecoleId: ECOLE_ID.toHexString(),
          destinataireIds: [USER_B.toHexString()],
          sujet: 'Réunion demain',
          corps: 'Message vocal Doniso',
          audioDurationSeconds: 18,
        },
        {
          userId: USER_A.toHexString(),
          roles: ['ENSEIGNANT'],
          email: 'ens@test.ci',
          prenom: 'Aminata',
          nom: 'Kone',
          ecoleId: ECOLE_ID.toHexString(),
          mfaVerified: true,
        },
        {
          buffer: Buffer.from('audio'),
          mimetype: 'audio/webm',
          size: 5,
        } as Express.Multer.File,
      )) as Record<string, unknown>;

      expect(uploadService.uploadFile).toHaveBeenCalledWith(
        expect.stringContaining('messages-vocaux/'),
        expect.any(Buffer),
        'audio/webm',
      );
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'vocal',
          audioMimeType: 'audio/webm',
          audioDurationSeconds: 18,
          audioSizeBytes: 5,
        }),
      );
      expect(result.audioUrl).toContain('https://cdn.test/messages-vocaux/');
    });
  });

  describe('findAllowedRecipients', () => {
    it('limite les comptes parent a enseignant section, direction et vie scolaire', async () => {
      const teacherId = new Types.ObjectId();
      const directionId = new Types.ObjectId();
      const vieScolaireId = new Types.ObjectId();
      const userModel = makeUserModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: teacherId,
              email: 'ens@test.ci',
              nom: 'Kone',
              prenom: 'Aminata',
              roles: ['ENSEIGNANT'],
            },
            {
              _id: directionId,
              email: 'dir@test.ci',
              nom: 'Michel',
              prenom: 'Abou',
              roles: ['DIRECTEUR'],
            },
            {
              _id: vieScolaireId,
              email: 'vs@test.ci',
              nom: 'Ouattara',
              prenom: 'Rose',
              roles: ['ATSEM'],
            },
          ]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId(),
              prenom: 'Awa',
              nom: 'Diallo',
              sectionId: new Types.ObjectId('64a000000000000000000011'),
            },
          ]),
        }),
      });
      const sectionModel = makeSectionModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              _id: new Types.ObjectId('64a000000000000000000011'),
              nom: '2nde A',
              enseignantId: teacherId,
            },
          ]),
        }),
      });
      const service = makeService(makeModel(), makeCrypto(), {
        userModel,
        eleveModel,
        sectionModel,
      });

      const recipients = await service.findAllowedRecipients(
        ECOLE_ID.toHexString(),
        {
          userId: USER_A.toHexString(),
          roles: ['PARENT'],
          email: 'parent@test.ci',
          prenom: 'Parent',
          nom: 'Test',
          ecoleId: ECOLE_ID.toHexString(),
          mfaVerified: true,
        },
      );

      expect(recipients).toHaveLength(3);
      expect(recipients.map((recipient) => recipient.channel)).toEqual(
        expect.arrayContaining(['enseignant', 'direction', 'vie_scolaire']),
      );
      expect(
        recipients.find((recipient) => recipient.channel === 'enseignant')
          ?.reason,
      ).toContain('2nde A');
    });
  });

  describe('markAsRead', () => {
    it('lève NotFoundException si message inexistant', async () => {
      const service = makeService();
      await expect(
        service.markAsRead('nonexistent', USER_B.toHexString()),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si pas le destinataire', async () => {
      const msg = {
        ...makeMsg(),
        save: jest.fn(),
      };
      const model = makeModel({
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(msg) }),
      });
      const service = makeService(model);
      await expect(
        service.markAsRead(msg._id.toHexString(), OTHER.toHexString()),
      ).rejects.toThrow(ForbiddenException);
    });

    it('marque le message comme lu', async () => {
      const msg = {
        ...makeMsg(),
        lu: false,
        save: jest.fn().mockResolvedValue(undefined),
      };
      const model = makeModel({
        findById: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(msg) }),
      });
      const service = makeService(model);
      await service.markAsRead(msg._id.toHexString(), USER_B.toHexString());
      expect(msg.lu).toBe(true);
      expect(msg.save).toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('lève NotFoundException si message inexistant', async () => {
      const service = makeService();
      await expect(
        service.delete('nonexistent', USER_A.toHexString()),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si tiers', async () => {
      const msg = makeMsg();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(msg),
        }),
      });
      const service = makeService(model);
      await expect(
        service.delete(msg._id.toHexString(), OTHER.toHexString()),
      ).rejects.toThrow(ForbiddenException);
    });

    it("supprime le message pour l'expéditeur", async () => {
      const msg = makeMsg();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(msg),
        }),
        findByIdAndDelete: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(msg) }),
      });
      const service = makeService(model);
      const result = await service.delete(
        msg._id.toHexString(),
        USER_A.toHexString(),
      );
      expect(model.findByIdAndDelete).toHaveBeenCalled();
      expect(result.message).toBe('Message supprimé');
    });
  });

  describe('countUnread', () => {
    it('retourne le nombre de messages non lus', async () => {
      const model = makeModel({
        countDocuments: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(3) }),
      });
      const service = makeService(model);
      const result = await service.countUnread(
        ECOLE_ID.toHexString(),
        USER_B.toHexString(),
      );
      expect(result.nonLus).toBe(3);
    });

    it('distingue le compteur global du compteur des vocaux non lus', async () => {
      const countDocuments = jest
        .fn()
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(5) })
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(2) });
      const model = makeModel({ countDocuments });
      const service = makeService(model);
      const result = await service.countUnread(
        ECOLE_ID.toHexString(),
        USER_B.toHexString(),
      );
      expect(result.nonLus).toBe(5);
      expect(result.nonLusVocaux).toBe(2);
      expect(countDocuments).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ type: TypeMessage.VOCAL }),
      );
    });
  });
});
