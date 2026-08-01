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
    create: jest.fn().mockResolvedValue({
      _id: new Types.ObjectId(),
      save: jest.fn().mockResolvedValue(undefined),
    }),
    findOne: jest.fn(),
    countDocuments: jest.fn().mockResolvedValue(0),
    ...overrides,
  };
}

function makeFraisModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({ lean: () => ({ exec: () => [] }) }),
    findById: jest
      .fn()
      .mockReturnValue({ session: jest.fn().mockResolvedValue(null) }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    ...overrides,
  };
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

function makeConfig() {
  return {
    get: jest.fn((key: string, fallback?: string) => {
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
      if (key === 'CINETPAY_RETURN_BASE_URL') return 'https://app.doniso.ci';
      if (key === 'CINETPAY_NOTIFY_URL') return 'https://api.doniso.ci/ipn';
      return 'x';
    }),
  };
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
    session?: ReturnType<typeof makeSession>;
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
    makeConfig() as never,
    makeConnection(session) as never,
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
        expect.objectContaining({
          montant: 4000,
          totalParent: 4105,
          fraisPaiement: 105,
          tauxCommission: 2.5,
          fraisSupportesParParents: true,
          statut: 'pending',
        }),
      );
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

    it('refuse une nouvelle initiation si une transaction pending existe déjà sur ces frais', async () => {
      const fraisId = new Types.ObjectId();
      const cpModel = makeCpModel({
        countDocuments: jest.fn().mockResolvedValue(1),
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
        save: jest.fn().mockResolvedValue(undefined),
      };
      const cpModel = makeCpModel({
        create: jest.fn().mockResolvedValue(cpTx),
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
        { _id: fraisId, montantPaye: 1000 },
        expect.objectContaining({
          $set: expect.objectContaining({
            montantPaye: 4000,
            statut: 'PARTIEL',
          }),
        }),
        expect.objectContaining({ session: expect.anything() }),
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
      const service = makeService({
        cp: makeCpModel({
          findOne: jest.fn().mockReturnValue({ exec: () => tx }),
        }),
        settings,
        paydunya,
        frais: fraisModel,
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
      expect(tx.statut).toBe('success');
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
