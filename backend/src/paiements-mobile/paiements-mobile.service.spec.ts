import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { PaiementsMobileService } from './paiements-mobile.service';

const ECOLE_ID = new Types.ObjectId().toString();
const PARENT_ID = new Types.ObjectId().toString();
const ELEVE_ID = new Types.ObjectId().toString();

const CREDENTIALS = {
  provider: 'cinetpay' as const,
  mode: 'sandbox' as const,
  fraisSupportesParParents: true,
  tauxCommission: 2.5,
  cinetpay: {
    apiKey: 'key',
    siteId: 'site',
    secretKey: 'secret',
  },
};

const PAYDUNYA_CREDENTIALS = {
  provider: 'paydunya' as const,
  mode: 'sandbox' as const,
  fraisSupportesParParents: true,
  tauxCommission: 2,
  paydunya: {
    masterKey: 'mk',
    privateKey: 'pk',
    token: 'tok',
  },
};

function makeCpModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    // `initier()` appelle `create([{...}], { session })` — Mongoose renvoie
    // alors un TABLEAU de documents créés (pas un document unique).
    create: jest.fn().mockResolvedValue([
      {
        _id: new Types.ObjectId(),
        fraisIds: [] as Types.ObjectId[],
        save: jest.fn().mockResolvedValue(undefined),
      },
    ]),
    findOne: jest.fn(),
    countDocuments: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

function makeFraisModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const model = {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest
      .fn()
      .mockReturnValue({ session: jest.fn().mockResolvedValue(null) }),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    updateMany: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    aggregate: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
  if (!overrides.findOne) {
    model.findOne = jest.fn((query: { _id?: Types.ObjectId }) =>
      model.findById(query?._id),
    );
  }
  return model;
}

function makePaiementModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    create: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId() }]),
    countDocuments: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

function makeCounterModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ seq: 1 }),
    }),
    ...overrides,
  };
}

function makeSession() {
  return {
    withTransaction: jest.fn(async (fn: () => Promise<unknown>) => fn()),
    endSession: jest.fn().mockResolvedValue(undefined),
  };
}

function makeConnection(session: ReturnType<typeof makeSession>) {
  return { startSession: jest.fn().mockResolvedValue(session) };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    db: {
      model: jest.fn().mockReturnValue({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ pays: 'CI', nom: 'Doniso' }),
        }),
      }),
    },
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  };
}

function makeUserModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest
        .fn()
        .mockResolvedValue({ nom: 'Diallo', prenom: 'Awa', email: 'a@a.ml' }),
    }),
    ...overrides,
  };
}

function makeCinetpay(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    initierTransaction: jest.fn().mockResolvedValue({
      paymentToken: 'tok',
      paymentUrl: 'https://cinetpay/pay/tok',
    }),
    verifierTransaction: jest.fn(),
    verifierSignatureIpn: jest.fn().mockReturnValue(true),
    ...overrides,
  };
}

function makePaystack(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    initierTransaction: jest.fn(),
    verifierTransaction: jest.fn(),
    ...overrides,
  };
}

function makePaydunya(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    initierTransaction: jest.fn(),
    verifierTransaction: jest.fn(),
    verifierSignatureIpn: jest.fn().mockReturnValue(true),
    ...overrides,
  };
}

function makeSettings(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    getCredentialsForEcole: jest.fn().mockResolvedValue(CREDENTIALS),
    getCredentialsForVerification: jest.fn().mockResolvedValue(CREDENTIALS),
    getSettings: jest.fn().mockResolvedValue({
      fraisSupportesParParents: true,
      tauxCommission: 2.5,
    }),
    ...overrides,
  };
}

function makeConfig(configOverrides: Record<string, string> = {}) {
  return {
    get: jest.fn((key: string, fallback?: string) => {
      if (key in configOverrides) return configOverrides[key];
      if (key === 'CINETPAY_RETURN_BASE_URL') return 'https://app.doniso.ci';
      if (key === 'CINETPAY_NOTIFY_URL') return 'https://api.doniso.ci/ipn';
      if (key === 'APP_URL') return 'https://app.doniso.ci';
      if (key === 'APP_API_URL') return 'https://api.doniso.ci';
      if (key === 'MINIO_PUBLIC_URL') return 'https://cdn.doniso.ci/media/';
      if (key === 'PAYDUNYA_STORE_FALLBACK_LOGO_URL') {
        return 'https://ladoniso.vercel.app/assets/icons/ladoniso-logo.jpg';
      }
      return fallback;
    }),
    getOrThrow: jest.fn((key: string) => {
      if (key in configOverrides) return configOverrides[key];
      if (key === 'CINETPAY_RETURN_BASE_URL') return 'https://app.doniso.ci';
      if (key === 'CINETPAY_NOTIFY_URL') return 'https://api.doniso.ci/ipn';
      return 'x';
    }),
  };
}

function makeLifecycle() {
  return { verifierAvantPaiement: jest.fn().mockResolvedValue(undefined) };
}

function makeNotifications() {
  return { create: jest.fn().mockResolvedValue({}) };
}

function makeSms() {
  return { triggerPaiementConfirme: jest.fn().mockResolvedValue(true) };
}

function makeService(
  deps: {
    cp?: ReturnType<typeof makeCpModel>;
    frais?: ReturnType<typeof makeFraisModel>;
    paiement?: ReturnType<typeof makePaiementModel>;
    counter?: ReturnType<typeof makeCounterModel>;
    eleve?: ReturnType<typeof makeEleveModel>;
    user?: ReturnType<typeof makeUserModel>;
    cinetpay?: ReturnType<typeof makeCinetpay>;
    paystack?: ReturnType<typeof makePaystack>;
    paydunya?: ReturnType<typeof makePaydunya>;
    settings?: ReturnType<typeof makeSettings>;
    lifecycle?: ReturnType<typeof makeLifecycle>;
    session?: ReturnType<typeof makeSession>;
    configOverrides?: Record<string, string>;
    notifications?: ReturnType<typeof makeNotifications>;
    sms?: ReturnType<typeof makeSms>;
  } = {},
) {
  const session = deps.session ?? makeSession();
  return new PaiementsMobileService(
    (deps.cp ?? makeCpModel()) as never,
    (deps.frais ?? makeFraisModel()) as never,
    (deps.paiement ?? makePaiementModel()) as never,
    (deps.counter ?? makeCounterModel()) as never,
    (deps.eleve ?? makeEleveModel()) as never,
    (deps.user ?? makeUserModel()) as never,
    (deps.cinetpay ?? makeCinetpay()) as never,
    (deps.paystack ?? makePaystack()) as never,
    (deps.paydunya ?? makePaydunya()) as never,
    (deps.settings ?? makeSettings()) as never,
    (deps.lifecycle ?? makeLifecycle()) as never,
    makeConfig(deps.configOverrides) as never,
    makeConnection(session) as never,
    deps.notifications as never,
    deps.sms as never,
  );
}

describe('PaiementsMobileService', () => {
  describe('initier', () => {
    const dto = {
      eleveId: ELEVE_ID,
      fraisIds: [] as string[],
      telephone: '70000000',
    };

    it('refuse avec 400 si un identifiant reçu est invalide', async () => {
      const service = makeService();
      await expect(
        service.initier(PARENT_ID, 'ecole-invalide', dto),
      ).rejects.toThrow(BadRequestException);
    });

    it("refuse si le paiement en ligne n'est pas configuré", async () => {
      const service = makeService({
        settings: makeSettings({
          getCredentialsForEcole: jest.fn().mockResolvedValue(null),
        }),
      });
      await expect(service.initier(PARENT_ID, ECOLE_ID, dto)).rejects.toThrow(
        "Le paiement en ligne n'est pas encore activé pour cet établissement.",
      );
    });

    it("refuse si l'élève n'appartient pas au parent", async () => {
      const service = makeService();
      await expect(service.initier(PARENT_ID, ECOLE_ID, dto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuse si aucun frais valide', async () => {
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({ lean: () => ({ exec: () => [] }) }),
        }),
      });
      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [new Types.ObjectId().toString()],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuse si un frais ciblé est hors périmètre (déjà soldé)', async () => {
      const fraisId = new Types.ObjectId().toString();
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [{ _id: fraisId, montantDu: 1000, montantPaye: 0 }],
            }),
          }),
        }),
      });
      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId, new Types.ObjectId().toString()],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('initie une transaction CinetPay et trace la transaction pending', async () => {
      const fraisId = new Types.ObjectId();
      const cpModel = makeCpModel();
      const cinetpay = makeCinetpay();
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        cp: cpModel,
        cinetpay,
      });
      const result = await service.initier(PARENT_ID, ECOLE_ID, {
        ...dto,
        fraisIds: [fraisId.toString()],
      });
      expect(result.paymentUrl).toBe('https://cinetpay/pay/tok');
      expect(result).toEqual(
        expect.objectContaining({
          montantEcole: 4000,
          totalParent: 4105,
          fraisPaiement: 105,
          tauxCommission: 2.5,
          fraisSupportesParParents: true,
        }),
      );
      expect(cinetpay.initierTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 4105, currency: 'XOF' }),
        CREDENTIALS.cinetpay,
      );
      expect(cpModel.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            montant: 4000,
            totalParent: 4105,
            fraisPaiement: 105,
            tauxCommission: 2.5,
            fraisSupportesParParents: true,
            statut: 'pending',
          }),
        ],
        expect.objectContaining({ session: expect.anything() }),
      );
    });

    it('verrouille atomiquement chaque frais ciblé avant de créer la transaction (anti double-paiement)', async () => {
      const fraisId = new Types.ObjectId();
      const lockUpdate = {
        exec: jest.fn().mockResolvedValue({ _id: fraisId }),
      };
      const findOneAndUpdate = jest.fn().mockReturnValue(lockUpdate);
      const fraisModel = makeFraisModel({
        find: jest.fn().mockReturnValue({
          lean: () => ({
            exec: () => [{ _id: fraisId, montantDu: 5000, montantPaye: 1000 }],
          }),
        }),
        findOneAndUpdate,
      });
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: fraisModel,
      });

      await service.initier(PARENT_ID, ECOLE_ID, {
        ...dto,
        fraisIds: [fraisId.toString()],
      });

      expect(findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fraisId,
          ecoleId: expect.any(Types.ObjectId),
          eleveId: expect.any(Types.ObjectId),
          statut: { $in: ['IMPAYE', 'PARTIEL'] },
          verrouPaiementId: null,
        },
        { $set: { verrouPaiementId: expect.any(Types.ObjectId) } },
        expect.objectContaining({ session: expect.anything() }),
      );
    });

    it('ne crée aucune transaction si le verrouillage échoue sur un frais parmi plusieurs ciblés', async () => {
      // Deux frais ciblés en une seule transaction : le premier se verrouille,
      // le second est déjà pris par un autre paiement en cours — aucune
      // transaction ne doit être créée (tout ou rien).
      const fraisId1 = new Types.ObjectId();
      const fraisId2 = new Types.ObjectId();
      const findOneAndUpdate = jest
        .fn()
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue({ _id: fraisId1 }),
        })
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
      const cpModel = makeCpModel();
      const fraisModel = makeFraisModel({
        find: jest.fn().mockReturnValue({
          lean: () => ({
            exec: () => [
              { _id: fraisId1, montantDu: 5000, montantPaye: 0 },
              { _id: fraisId2, montantDu: 3000, montantPaye: 0 },
            ],
          }),
        }),
        findOneAndUpdate,
      });
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: fraisModel,
        cp: cpModel,
      });

      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId1.toString(), fraisId2.toString()],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(cpModel.create).not.toHaveBeenCalled();
    });

    it("initie une transaction PayDunya avec l'habillage de l'école", async () => {
      const fraisId = new Types.ObjectId();
      const schoolQuery = {
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          pays: 'CI',
          nom: 'Complexe Scolaire DONISO',
          telephone: '+225 01 02 03 04 05',
          adresse: 'Cocody, Abidjan',
          siteWeb: 'https://ecole.doniso.ci',
          logoMinioPath: 'schools/school-id-1/branding/logo.webp',
        }),
      };
      const paydunya = makePaydunya({
        initierTransaction: jest.fn().mockResolvedValue({
          token: 'pd-token',
          paymentUrl: 'https://paydunya.com/sandbox-checkout/invoice/pd-token',
        }),
      });
      const service = makeService({
        settings: makeSettings({
          getCredentialsForEcole: jest
            .fn()
            .mockResolvedValue(PAYDUNYA_CREDENTIALS),
        }),
        eleve: makeEleveModel({
          db: {
            model: jest.fn().mockReturnValue({
              findById: jest.fn().mockReturnValue(schoolQuery),
            }),
          },
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        paydunya,
      });

      const result = await service.initier(PARENT_ID, ECOLE_ID, {
        ...dto,
        fraisIds: [fraisId.toString()],
      });

      expect(result.paymentUrl).toBe(
        'https://paydunya.com/sandbox-checkout/invoice/pd-token',
      );
      expect(schoolQuery.select).toHaveBeenCalledWith(
        'pays nom telephone adresse siteWeb logoMinioPath',
      );
      expect(paydunya.initierTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 4085,
          storeName: 'Complexe Scolaire DONISO',
          store: {
            tagline: 'Paiement sécurisé des frais scolaires DONISO',
            phone: '+225 01 02 03 04 05',
            postalAddress: 'Cocody, Abidjan',
            websiteUrl: 'https://ecole.doniso.ci/',
            logoUrl:
              'https://cdn.doniso.ci/media/schools/school-id-1/branding/logo.webp',
          },
        }),
        PAYDUNYA_CREDENTIALS.paydunya,
        'sandbox',
      );
    });

    it("refuse d'initier en production si l'URL de notification PayDunya n'est pas joignable publiquement", async () => {
      // Un webhook cassé (localhost, http, config oubliée) ne fait jamais
      // échouer visiblement côté PayDunya : le parent paierait quand même,
      // et la confirmation ne reviendrait jamais côté app.
      const fraisId = new Types.ObjectId();
      const paydunya = makePaydunya();
      const cpModel = makeCpModel();
      const service = makeService({
        cp: cpModel,
        configOverrides: {
          PAYDUNYA_NOTIFY_URL:
            'http://localhost:3000/api/v1/paiements-mobile/paydunya-webhook',
        },
        settings: makeSettings({
          getCredentialsForEcole: jest.fn().mockResolvedValue({
            ...PAYDUNYA_CREDENTIALS,
            mode: 'production' as const,
          }),
        }),
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        paydunya,
      });

      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId.toString()],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(paydunya.initierTransaction).not.toHaveBeenCalled();
      expect(cpModel.create).not.toHaveBeenCalled();
    });

    it('laisse passer en sandbox une URL de notification PayDunya en localhost (dev local légitime)', async () => {
      const fraisId = new Types.ObjectId();
      const paydunya = makePaydunya({
        initierTransaction: jest.fn().mockResolvedValue({
          token: 'pd-token',
          paymentUrl: 'https://paydunya.com/sandbox-checkout/invoice/pd-token',
        }),
      });
      const service = makeService({
        configOverrides: {
          PAYDUNYA_NOTIFY_URL:
            'http://localhost:3000/api/v1/paiements-mobile/paydunya-webhook',
        },
        settings: makeSettings({
          getCredentialsForEcole: jest
            .fn()
            .mockResolvedValue(PAYDUNYA_CREDENTIALS),
        }),
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        paydunya,
      });

      const result = await service.initier(PARENT_ID, ECOLE_ID, {
        ...dto,
        fraisIds: [fraisId.toString()],
      });
      expect(result.paymentUrl).toBe(
        'https://paydunya.com/sandbox-checkout/invoice/pd-token',
      );
      expect(paydunya.initierTransaction).toHaveBeenCalled();
    });

    it('refuse une nouvelle initiation si une transaction pending existe déjà sur ces frais (verrou déjà posé)', async () => {
      // `findOneAndUpdate` renvoie null : un autre paiement détient déjà le
      // verrou (`verrouPaiementId` non null) sur ce frais — c'est le même
      // signal, atomique, que l'ancien countDocuments non-atomique.
      const fraisId = new Types.ObjectId();
      const cpModel = makeCpModel();
      const fraisModel = makeFraisModel({
        find: jest.fn().mockReturnValue({
          lean: () => ({
            exec: () => [{ _id: fraisId, montantDu: 5000, montantPaye: 1000 }],
          }),
        }),
        findOneAndUpdate: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: fraisModel,
        cp: cpModel,
      });
      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId.toString()],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(cpModel.create).not.toHaveBeenCalled();
    });

    it("renvoie le parent vers l'espace école slugifié après paiement", async () => {
      const fraisId = new Types.ObjectId();
      const cinetpay = makeCinetpay();
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        cinetpay,
      });

      await service.initier(
        PARENT_ID,
        ECOLE_ID,
        { ...dto, fraisIds: [fraisId.toString()] },
        'ladoniso',
      );

      expect(cinetpay.initierTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          returnUrl: expect.stringContaining(
            '/ladoniso/logiciel/paiements/retour?transaction_id=',
          ),
        }),
        CREDENTIALS.cinetpay,
      );
    });

    it("envoie le montant net si l'établissement supporte les frais CinetPay", async () => {
      const fraisId = new Types.ObjectId();
      const cinetpay = makeCinetpay();
      const service = makeService({
        settings: makeSettings({
          getCredentialsForEcole: jest.fn().mockResolvedValue({
            ...CREDENTIALS,
            fraisSupportesParParents: false,
          }),
        }),
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        cinetpay,
      });

      const result = await service.initier(PARENT_ID, ECOLE_ID, {
        ...dto,
        fraisIds: [fraisId.toString()],
      });

      expect(result.fraisPaiement).toBe(0);
      expect(result.totalParent).toBe(4000);
      expect(cinetpay.initierTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 4000 }),
        CREDENTIALS.cinetpay,
      );
    });

    it('refuse si le montant total restant dû est nul', async () => {
      const fraisId = new Types.ObjectId();
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 1000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
      });
      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId.toString()],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it("marque la trace locale 'failed' si CinetPay échoue après sa création (pas de session orpheline)", async () => {
      const fraisId = new Types.ObjectId();
      const cpTx = {
        _id: new Types.ObjectId(),
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const cpModel = makeCpModel({
        create: jest.fn().mockResolvedValue([cpTx]),
      });
      const cinetpay = makeCinetpay({
        initierTransaction: jest
          .fn()
          .mockRejectedValue(new Error('CinetPay indisponible')),
      });
      const service = makeService({
        eleve: makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({ prenom: 'Aya', nom: 'K.' }),
          }),
        }),
        frais: makeFraisModel({
          find: jest.fn().mockReturnValue({
            lean: () => ({
              exec: () => [
                { _id: fraisId, montantDu: 5000, montantPaye: 1000 },
              ],
            }),
          }),
        }),
        cp: cpModel,
        cinetpay,
      });
      await expect(
        service.initier(PARENT_ID, ECOLE_ID, {
          ...dto,
          fraisIds: [fraisId.toString()],
        }),
      ).rejects.toThrow('CinetPay indisponible');
      // La trace locale existe déjà (créée avant l'appel CinetPay) : elle
      // est marquée `failed` plutôt que laissée `pending` sans explication.
      expect(cpTx.save).toHaveBeenCalled();
      expect((cpTx as unknown as { statut: string }).statut).toBe('failed');
    });
  });

  describe('handleNotify', () => {
    it('refuse si cpm_trans_id manquant', async () => {
      const service = makeService();
      await expect(service.handleNotify({})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('ignore une transaction inconnue (accepted: false)', async () => {
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => null }),
        }),
      });
      const result = await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(result).toEqual({ accepted: false });
    });

    it('ignore si les identifiants CinetPay sont introuvables', async () => {
      const tx = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        save: jest.fn(),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings: makeSettings({
          getCredentialsForVerification: jest.fn().mockResolvedValue(null),
        }),
      });
      const result = await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(result).toEqual({ accepted: false });
    });

    it('rejette et marque failed si la signature IPN est invalide', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierSignatureIpn: jest.fn().mockReturnValue(false),
        }),
      });
      const result = await service.handleNotify(
        { cpm_trans_id: 'TX1' },
        'bad-signature',
      );
      expect(result).toEqual({ accepted: false });
      expect(tx.statut).toBe('failed');
      expect(tx.save).toHaveBeenCalled();
    });

    it('idempotent : ne retraite pas une transaction déjà réglée', async () => {
      const tx = {
        transactionId: 'TX1',
        statut: 'success',
        ecoleId: new Types.ObjectId(),
        save: jest.fn(),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
      });
      const result = await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(result).toEqual({ accepted: true });
      expect(tx.save).not.toHaveBeenCalled();
    });

    it('applique les paiements aux frais si CinetPay confirme ACCEPTED', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        _id: new Types.ObjectId(),
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 5000,
            montantPaye: 1000,
          }),
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 3000,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
      });
      const result = await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(result).toEqual({ accepted: true });
      expect(tx.statut).toBe('success');
      expect(tx.paiementId).toBeDefined();
      expect(tx.save).toHaveBeenCalledWith(
        expect.objectContaining({ session: expect.anything() }),
      );
      expect(fraisModel.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: fraisId,
          ecoleId: tx.ecoleId,
          eleveId: tx.eleveId,
          verrouPaiementId: tx._id,
          montantPaye: 1000,
        },
        expect.objectContaining({
          $set: expect.objectContaining({
            montantPaye: 4000,
            statut: 'PARTIEL',
          }),
        }),
        expect.objectContaining({ session: expect.anything() }),
      );
    });

    it('ne marque pas success si aucun frais verrouillé du tenant ne peut être crédité', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        _id: new Types.ObjectId(),
        transactionId: 'TX-TENANT',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        findOne: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue(null),
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 3000,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
      });

      await expect(
        service.handleNotify({ cpm_trans_id: 'TX-TENANT' }),
      ).rejects.toThrow('montant confirmé impossible à allouer entièrement');
      expect(fraisModel.findOne).toHaveBeenCalledWith({
        _id: fraisId,
        ecoleId: tx.ecoleId,
        eleveId: tx.eleveId,
        verrouPaiementId: tx._id,
      });
      expect(fraisModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(tx.statut).toBe('pending');
      expect(tx.save).not.toHaveBeenCalled();
    });

    it('notifie le parent après confirmation d’un paiement mobile', async () => {
      const fraisId = new Types.ObjectId();
      const paiementId = new Types.ObjectId();
      const autreParentId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX-NOTIF',
        provider: 'cinetpay',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(PARENT_ID),
        montant: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              engagementId: null,
              anneeScol: '2026-2027',
            },
          ]),
        }),
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 5000,
            montantPaye: 1000,
            engagementId: new Types.ObjectId(),
            foyerId: new Types.ObjectId(),
          }),
        }),
        aggregate: jest.fn().mockResolvedValue([{ reste: 2000 }]),
      });
      const paiementModel = makePaiementModel({
        create: jest.fn().mockResolvedValue([
          {
            _id: paiementId,
            montant: 3000,
            numeroRecu: 'REC-2026-00001',
          },
        ]),
      });
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            prenom: 'Awa',
            nom: 'Kone',
            parentIds: [new Types.ObjectId(PARENT_ID), autreParentId],
          }),
        }),
      });
      const notifications = makeNotifications();
      const sms = makeSms();
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 3000,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
        paiement: paiementModel,
        eleve: eleveModel,
        notifications,
        sms,
      });

      await service.handleNotify({ cpm_trans_id: 'TX-NOTIF' });

      expect(notifications.create).toHaveBeenCalledTimes(2);
      expect(notifications.create).toHaveBeenCalledWith(
        expect.objectContaining({
          destinataireId: PARENT_ID,
          type: 'PAIEMENT_CONFIRME',
          titre: 'Paiement confirmé',
          ressourceId: paiementId.toString(),
          dedupeKey: `paiement-mobile:TX-NOTIF:${PARENT_ID}`,
        }),
      );
      expect(sms.triggerPaiementConfirme).toHaveBeenCalledWith(
        tx.ecoleId!.toString(),
        PARENT_ID,
        'Awa Kone',
        3000,
        'REC-2026-00001',
        2000,
      );
      expect(fraisModel.aggregate).toHaveBeenCalledWith([
        {
          $match: {
            ecoleId: tx.ecoleId,
            eleveId: tx.eleveId,
            statut: { $in: ['IMPAYE', 'PARTIEL'] },
            anneeScol: '2026-2027',
          },
        },
        {
          $group: {
            _id: null,
            reste: { $sum: { $subtract: ['$montantDu', '$montantPaye'] } },
          },
        },
      ]);
    });

    it('notifie seulement les paiements de la tentative MongoDB finalement retenue', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX-RETRY',
        provider: 'cinetpay',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(PARENT_ID),
        montant: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const session = {
        withTransaction: jest.fn(async (fn: () => Promise<unknown>) => {
          await fn();
          await fn();
        }),
        endSession: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              engagementId: null,
              anneeScol: '2026-2027',
            },
          ]),
        }),
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 5000,
            montantPaye: 1000,
          }),
        }),
        aggregate: jest.fn().mockResolvedValue([{ reste: 2000 }]),
      });
      const paiementModel = makePaiementModel({
        create: jest
          .fn()
          .mockResolvedValueOnce([
            {
              _id: new Types.ObjectId(),
              montant: 3000,
              numeroRecu: 'REC-2026-00001',
            },
          ])
          .mockResolvedValueOnce([
            {
              _id: new Types.ObjectId(),
              montant: 3000,
              numeroRecu: 'REC-2026-00002',
            },
          ]),
      });
      const eleveModel = makeEleveModel({
        findOne: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            prenom: 'Awa',
            nom: 'Kone',
            parentIds: [new Types.ObjectId(PARENT_ID)],
          }),
        }),
      });
      const notifications = makeNotifications();
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 3000,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
        paiement: paiementModel,
        eleve: eleveModel,
        notifications,
        session,
      });

      await service.handleNotify({ cpm_trans_id: 'TX-RETRY' });

      expect(paiementModel.create).toHaveBeenCalledTimes(2);
      expect(notifications.create).toHaveBeenCalledTimes(1);
      expect(notifications.create).toHaveBeenCalledWith(
        expect.objectContaining({
          corps: expect.stringContaining('3\u202f000 FCFA'),
          dedupeKey: `paiement-mobile:TX-RETRY:${PARENT_ID}`,
        }),
      );
      expect(notifications.create).toHaveBeenCalledWith(
        expect.objectContaining({
          corps: expect.not.stringContaining('6\u202f000 FCFA'),
        }),
      );
    });

    it('rejette (sans créditer) une confirmation ACCEPTED dont le montant diffère du montant attendu', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        totalParent: 3075,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 5000,
            montantPaye: 1000,
          }),
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 500,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
      });
      const result = await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(result).toEqual({ accepted: true });
      expect(tx.statut).toBe('failed');
      expect(fraisModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('rejoue (write conflict) puis échoue proprement si le frais a changé entre lecture et écriture', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const fraisModel = makeFraisModel({
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 5000,
            montantPaye: 1000,
          }),
        }),
        // Un autre paiement a modifié `montantPaye` entre la lecture et
        // l'écriture : le filtre `{ montantPaye: 1000 }` ne matche plus rien.
        findOneAndUpdate: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      });
      const session = makeSession();
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 3000,
            currency: 'XOF',
          }),
        }),
        frais: fraisModel,
        session,
      });
      await expect(
        service.handleNotify({ cpm_trans_id: 'TX1' }),
      ).rejects.toThrow('Conflit de concurrence');
      // La transaction CinetPay n'a pas été marquée `success` : rien n'a été
      // sauvegardé à moitié.
      expect(tx.statut).toBe('pending');
      expect(tx.save).not.toHaveBeenCalled();
    });

    it('marque failed si CinetPay renvoie REFUSED', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'REFUSED',
            code: '01',
            message: 'KO',
          }),
        }),
      });
      await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(tx.statut).toBe('failed');
    });

    it('marque cancelled si CinetPay renvoie CANCELLED', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'CANCELLED',
            code: '02',
            message: 'Annulé',
          }),
        }),
      });
      await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(tx.statut).toBe('cancelled');
    });

    it('ne relâche PAS le verrou si le statut CinetPay reste ambigu (ni ACCEPTED, ni REFUSED, ni CANCELLED)', async () => {
      // Relâcher le verrou alors que la transaction est encore en cours
      // rouvrirait exactement la fenêtre de course que le verrou ferme.
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        _id: new Types.ObjectId(),
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const updateMany = jest.fn().mockResolvedValue({ modifiedCount: 0 });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        frais: makeFraisModel({ updateMany }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'WAITING_CUSTOMER_ACTION',
            code: '99',
            message: 'En attente',
          }),
        }),
      });
      await service.handleNotify({ cpm_trans_id: 'TX1' });
      expect(tx.statut).toBe('pending');
      expect(updateMany).not.toHaveBeenCalled();
    });
  });

  describe('handlePaydunyaWebhook', () => {
    const paydunyaCredentials = {
      provider: 'paydunya' as const,
      mode: 'sandbox' as const,
      fraisSupportesParParents: true,
      tauxCommission: 2,
      paydunya: {
        masterKey: 'mk',
        privateKey: 'pk',
        token: 'tok',
      },
    };

    it('refuse le webhook si le hash PayDunya est invalide', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'DON-1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        statut: 'pending',
        mode: 'sandbox',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierSignatureIpn: jest.fn().mockReturnValue(false),
        verifierTransaction: jest.fn(),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        paydunya,
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(paydunyaCredentials),
        }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'bad',
          custom_data: { transactionId: 'DON-1' },
          invoice: { token: 'pd-token' },
        },
      });

      expect(result).toEqual({ accepted: false });
      expect(paydunya.verifierTransaction).not.toHaveBeenCalled();
      expect(tx.save).not.toHaveBeenCalled();
    });

    it('valide une transaction PayDunya complétée après vérification distante', async () => {
      const fraisId = new Types.ObjectId();
      const ecoleId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'DON-1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        statut: 'pending',
        mode: 'sandbox',
        ecoleId,
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        totalParent: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const settings = makeSettings({
        getCredentialsForVerification: jest
          .fn()
          .mockResolvedValue(paydunyaCredentials),
      });
      const paydunya = makePaydunya({
        verifierSignatureIpn: jest.fn().mockReturnValue(true),
        verifierTransaction: jest.fn().mockResolvedValue({
          status: 'completed',
          amount: 3000,
          message: 'Transaction Found',
        }),
      });
      const fraisModel = makeFraisModel({
        findById: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue({
            _id: fraisId,
            montantDu: 3000,
            montantPaye: 0,
          }),
        }),
      });
      const createPaiement = jest
        .fn()
        .mockResolvedValue([{ _id: new Types.ObjectId() }]);
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings,
        paydunya,
        frais: fraisModel,
        paiement: makePaiementModel({ create: createPaiement }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'valid',
          custom_data: { transactionId: 'DON-1' },
          invoice: { token: 'pd-token', total_amount: 3000 },
        },
      });

      expect(result).toEqual({ accepted: true });
      expect(settings.getCredentialsForVerification).toHaveBeenCalledWith(
        ecoleId.toString(),
        { provider: 'paydunya', mode: 'sandbox' },
      );
      expect(paydunya.verifierTransaction).toHaveBeenCalledWith(
        'pd-token',
        paydunyaCredentials.paydunya,
        'sandbox',
      );
      expect(createPaiement).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            fraisId,
            montant: 3000,
            modePaiement: 'MOBILE_MONEY',
            reference: 'PayDunya DON-1 / token pd-token',
            canal: 'PORTAIL_PARENT',
            provider: 'paydunya',
            providerTransactionId: 'DON-1',
            statut: 'CONFIRME',
          }),
        ],
        expect.objectContaining({ session: expect.anything() }),
      );
      expect(tx.statut).toBe('success');
    });

    it('renvoie accepted=false pour une transaction PayDunya inconnue (sans crash)', async () => {
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => null }),
        }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'whatever',
          custom_data: { transactionId: 'DON-INCONNU' },
        },
      });

      expect(result).toEqual({ accepted: false });
    });

    it('est idempotent : ne retraite pas une transaction PayDunya déjà finalisée', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'DON-1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        statut: 'success',
        mode: 'sandbox',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierSignatureIpn: jest.fn().mockReturnValue(true),
        verifierTransaction: jest.fn(),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        paydunya,
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(paydunyaCredentials),
        }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'valid',
          custom_data: { transactionId: 'DON-1' },
          invoice: { token: 'pd-token' },
        },
      });

      expect(result).toEqual({ accepted: true });
      expect(paydunya.verifierTransaction).not.toHaveBeenCalled();
      expect(tx.save).not.toHaveBeenCalled();
    });

    it('rejette la transaction PayDunya si le montant confirmé ne correspond pas au montant attendu', async () => {
      // Coeur de la défense anti-fraude : même avec un hash valide, un
      // montant confirmé inférieur au montant attendu ne doit JAMAIS
      // déclencher la validation des frais.
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'DON-1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        statut: 'pending',
        mode: 'sandbox',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 3000,
        totalParent: 3000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierSignatureIpn: jest.fn().mockReturnValue(true),
        verifierTransaction: jest.fn().mockResolvedValue({
          status: 'completed',
          amount: 500, // Bien en dessous des 3000 attendus.
          message: 'Transaction Found',
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        paydunya,
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(paydunyaCredentials),
        }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'valid',
          custom_data: { transactionId: 'DON-1' },
          invoice: { token: 'pd-token', total_amount: 500 },
        },
      });

      expect(result).toEqual({ accepted: true });
      expect(tx.statut).toBe('failed');
      expect(tx.providerMessage).toContain('500');
    });

    it('marque cancelled une transaction PayDunya annulée par le client', async () => {
      const tx: Record<string, unknown> = {
        transactionId: 'DON-1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        statut: 'pending',
        mode: 'sandbox',
        ecoleId: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierSignatureIpn: jest.fn().mockReturnValue(true),
        verifierTransaction: jest.fn().mockResolvedValue({
          status: 'cancelled',
          amount: 0,
          message: 'Cancelled by customer',
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        paydunya,
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(paydunyaCredentials),
        }),
      });

      const result = await service.handlePaydunyaWebhook({
        data: {
          hash: 'valid',
          custom_data: { transactionId: 'DON-1' },
        },
      });

      expect(result).toEqual({ accepted: true });
      expect(tx.statut).toBe('cancelled');
    });
  });

  describe('verifierAuRetour', () => {
    it('lève NotFoundException si la transaction n’appartient pas à ce parent', async () => {
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => null }),
        }),
      });
      await expect(service.verifierAuRetour('TX1', PARENT_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('renvoie directement le statut si déjà finalisé', async () => {
      const tx = { transactionId: 'TX1', statut: 'success' };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(result).toEqual({ statut: 'success' });
    });

    it('renvoie le statut existant si identifiants indisponibles (rotation compte)', async () => {
      const tx = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings: makeSettings({
          getCredentialsForVerification: jest.fn().mockResolvedValue(null),
        }),
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(result).toEqual({ statut: 'pending' });
    });

    it('re-vérifie auprès de CinetPay et applique les paiements si ACCEPTED', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 2000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        frais: makeFraisModel({
          findById: jest.fn().mockReturnValue({
            session: jest.fn().mockResolvedValue({
              _id: fraisId,
              montantDu: 2000,
              montantPaye: 0,
            }),
          }),
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 2000,
            currency: 'XOF',
          }),
        }),
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(result).toEqual({ statut: 'success' });
    });

    it('relâche le verrou de TOUS les frais visés, y compris ceux sautés par la boucle (introuvable)', async () => {
      // fraisId2 est introuvable (`findById` renvoie null → `continue`) :
      // son verrou doit quand même être relâché, sinon il resterait
      // verrouillé indéfiniment malgré une transaction réussie.
      const fraisId1 = new Types.ObjectId();
      const fraisId2 = new Types.ObjectId();
      const txId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        _id: txId,
        transactionId: 'TX1',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 2000,
        fraisIds: [fraisId1, fraisId2],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const updateMany = jest.fn().mockResolvedValue({ modifiedCount: 2 });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        frais: makeFraisModel({
          findById: jest.fn((id: Types.ObjectId) => ({
            session: jest
              .fn()
              .mockResolvedValue(
                id.toString() === fraisId1.toString()
                  ? { _id: fraisId1, montantDu: 2000, montantPaye: 0 }
                  : null,
              ),
          })),
          updateMany,
        }),
        cinetpay: makeCinetpay({
          verifierTransaction: jest.fn().mockResolvedValue({
            status: 'ACCEPTED',
            code: '00',
            message: 'OK',
            amount: 2000,
            currency: 'XOF',
          }),
        }),
      });

      await service.verifierAuRetour('TX1', PARENT_ID);

      expect(updateMany).toHaveBeenCalledWith(
        { _id: { $in: [fraisId1, fraisId2] }, verrouPaiementId: txId },
        { $set: { verrouPaiementId: null } },
        expect.objectContaining({ session: expect.anything() }),
      );
    });

    it('re-vérifie auprès de PayDunya et applique les paiements si ACCEPTED', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        mode: 'sandbox',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 2000,
        totalParent: 2000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierTransaction: jest.fn().mockResolvedValue({
          status: 'completed',
          amount: 2000,
          message: 'Transaction Found',
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        frais: makeFraisModel({
          findById: jest.fn().mockReturnValue({
            session: jest.fn().mockResolvedValue({
              _id: fraisId,
              montantDu: 2000,
              montantPaye: 0,
            }),
          }),
        }),
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(PAYDUNYA_CREDENTIALS),
        }),
        paydunya,
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(paydunya.verifierTransaction).toHaveBeenCalledWith(
        'pd-token',
        expect.anything(),
        'sandbox',
      );
      expect(result).toEqual({ statut: 'success' });
    });

    it('renvoie le statut existant sans crasher si providerToken PayDunya est absent', async () => {
      const tx = {
        transactionId: 'TX1',
        provider: 'paydunya',
        providerToken: null,
        mode: 'sandbox',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
      };
      const paydunya = makePaydunya({ verifierTransaction: jest.fn() });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(PAYDUNYA_CREDENTIALS),
        }),
        paydunya,
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(result).toEqual({ statut: 'pending' });
      expect(paydunya.verifierTransaction).not.toHaveBeenCalled();
    });

    it('rejette (montant incohérent) si PayDunya confirme un montant différent au retour navigateur', async () => {
      const fraisId = new Types.ObjectId();
      const tx: Record<string, unknown> = {
        transactionId: 'TX1',
        provider: 'paydunya',
        providerToken: 'pd-token',
        mode: 'sandbox',
        statut: 'pending',
        ecoleId: new Types.ObjectId(),
        eleveId: new Types.ObjectId(),
        parentId: new Types.ObjectId(),
        montant: 2000,
        totalParent: 2000,
        fraisIds: [fraisId],
        save: jest.fn().mockResolvedValue(undefined),
      };
      const paydunya = makePaydunya({
        verifierTransaction: jest.fn().mockResolvedValue({
          status: 'completed',
          amount: 1000,
          message: 'Transaction Found',
        }),
      });
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings: makeSettings({
          getCredentialsForVerification: jest
            .fn()
            .mockResolvedValue(PAYDUNYA_CREDENTIALS),
        }),
        paydunya,
      });
      const result = await service.verifierAuRetour('TX1', PARENT_ID);
      expect(result).toEqual({ statut: 'failed' });
    });
  });

  describe('listForParent', () => {
    it('refuse si aucune école associée', async () => {
      const service = makeService();
      await expect(service.listForParent(PARENT_ID, '')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it("retourne l'historique borné à l'école du parent", async () => {
      const cpModel = makeCpModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([{ transactionId: 'TX1' }]),
        }),
      });
      const service = makeService({ cp: cpModel });
      const result = await service.listForParent(PARENT_ID, ECOLE_ID);
      expect(result).toHaveLength(1);
      expect(cpModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: expect.any(Types.ObjectId),
          ecoleId: expect.any(Types.ObjectId),
        }),
      );
    });
  });
});
