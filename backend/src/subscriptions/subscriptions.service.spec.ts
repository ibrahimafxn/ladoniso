import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { Subscription } from './subscription.schema';
import { Payment } from './payment.schema';
import { CinetPayService } from './cinetpay.service';
import { FacturesService } from './factures.service';
import { SchoolsService } from '../schools/schools.service';
import { MailService } from '../mail/mail.service';
import { Types } from 'mongoose';

const ECOLE_ID = 'ecole-abc-123';
const TRANS_ID = 'trans-uuid-456';
const SUB_ID = new Types.ObjectId().toString();

function mockSchool() {
  return {
    _id: { toString: () => ECOLE_ID },
    nom: 'École des Cocotiers',
    ville: 'Abidjan',
    pays: 'CI',
    adminEmail: 'dir@cocotiers.ci',
    statut: 'active',
  };
}

function mockSub(overrides = {}) {
  return {
    _id: { toString: () => SUB_ID },
    ecoleId: ECOLE_ID,
    plan: 'standard',
    statut: 'active',
    montant: 15_000,
    dateDebut: new Date(),
    dateFin: new Date(Date.now() + 30 * 86_400_000),
    cinetpayTransId: TRANS_ID,
    warningsSent: [],
    ...overrides,
  };
}

describe('SubscriptionsService', () => {
  let service: SubscriptionsService;
  let subscriptionModel: Record<string, jest.Mock>;
  let paymentModel: Record<string, jest.Mock>;
  let cinetpay: Record<string, jest.Mock>;
  let factures: Record<string, jest.Mock>;
  let schools: Record<string, jest.Mock>;
  let mail: Record<string, jest.Mock>;

  beforeEach(async () => {
    const findChain: Record<string, jest.Mock> = {};
    findChain['sort'] = jest.fn().mockReturnValue(findChain);
    findChain['lean'] = jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) });

    subscriptionModel = {
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      create: jest.fn(),
      findOne: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
          lean: jest.fn().mockReturnValue({ exec: jest.fn() }),
        }),
      }),
      find: jest.fn().mockReturnValue(findChain),
      findByIdAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn() }),
      }),
    };

    paymentModel = {
      create: jest.fn(),
      find: jest.fn().mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        }),
      }),
      findOne: jest.fn(),
      findByIdAndUpdate: jest.fn().mockResolvedValue({}),
    };

    cinetpay = {
      initierPaiement: jest.fn().mockResolvedValue({
        paymentUrl: 'https://pay.cinetpay.com/abc',
        transactionId: TRANS_ID,
      }),
      verifierPaiement: jest
        .fn()
        .mockResolvedValue({ status: 'ACCEPTED', message: 'OK', data: {} }),
    };

    factures = {
      genererEtStocker: jest
        .fn()
        .mockResolvedValue('ecole-abc/factures/FAC-001.pdf'),
    };

    schools = {
      findById: jest.fn().mockResolvedValue(mockSchool()),
      findAll: jest.fn().mockResolvedValue([mockSchool()]),
      withCommercialLock: jest.fn().mockImplementation((_id, fn) => fn()),
      activateAfterPayment: jest.fn().mockResolvedValue({}),
      suspendForBilling: jest.fn().mockResolvedValue(true),
      activate: jest.fn().mockResolvedValue({}),
      suspend: jest.fn().mockResolvedValue({}),
    };

    mail = {
      sendPaiementConfirme: jest.fn().mockResolvedValue(undefined),
      sendAbonnementSuspendu: jest.fn().mockResolvedValue(undefined),
      sendExpirationAbonnement: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionsService,
        {
          provide: getModelToken(Subscription.name),
          useValue: subscriptionModel,
        },
        { provide: getModelToken(Payment.name), useValue: paymentModel },
        { provide: CinetPayService, useValue: cinetpay },
        { provide: FacturesService, useValue: factures },
        { provide: SchoolsService, useValue: schools },
        { provide: MailService, useValue: mail },
      ],
    }).compile();

    service = module.get<SubscriptionsService>(SubscriptionsService);
  });

  // ── initierPaiement() ─────────────────────────────────────────────────────
  describe('initierPaiement()', () => {
    it('crée une subscription + payment et retourne paymentUrl', async () => {
      subscriptionModel.create.mockResolvedValue({
        _id: { toString: () => SUB_ID },
        plan: 'standard',
        montant: 15_000,
      });
      paymentModel.create.mockResolvedValue({});
      subscriptionModel.findByIdAndUpdate.mockResolvedValue({});

      const result = await service.initierPaiement(ECOLE_ID, 'standard');

      expect(subscriptionModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ECOLE_ID,
          plan: 'standard',
          montant: 15_000,
          statut: 'pending',
        }),
      );
      expect(paymentModel.create).toHaveBeenCalled();
      expect(cinetpay.initierPaiement).toHaveBeenCalledWith(
        expect.objectContaining({ montant: 15_000, devise: 'XOF' }),
      );
      expect(result.paymentUrl).toBeDefined();
    });

    it('rejette un plan invalide', async () => {
      await expect(
        service.initierPaiement(ECOLE_ID, 'gold' as never),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── confirmerWebhook() ────────────────────────────────────────────────────
  describe('confirmerWebhook()', () => {
    it('active la subscription si paiement ACCEPTED', async () => {
      const payment = {
        _id: { toString: () => 'pay-id' },
        ecoleId: ECOLE_ID,
        subscriptionId: SUB_ID,
        statut: 'pending',
      };
      paymentModel.findOne.mockResolvedValue(payment);
      subscriptionModel.findByIdAndUpdate.mockReturnValueOnce({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(mockSub()) }),
      });

      await service.confirmerWebhook(TRANS_ID, { cpm_trans_id: TRANS_ID });

      expect(cinetpay.verifierPaiement).toHaveBeenCalledWith(TRANS_ID);
      expect(subscriptionModel.findByIdAndUpdate).toHaveBeenCalledWith(
        SUB_ID,
        expect.objectContaining({ statut: 'active' }),
        { returnDocument: 'after' },
      );
      expect(mail.sendPaiementConfirme).toHaveBeenCalled();
    });

    it('marque failed si paiement REFUSED', async () => {
      const payment = {
        _id: { toString: () => 'pay-id' },
        ecoleId: ECOLE_ID,
        subscriptionId: SUB_ID,
        statut: 'pending',
      };
      paymentModel.findOne.mockResolvedValue(payment);
      cinetpay.verifierPaiement.mockResolvedValue({
        status: 'REFUSED',
        message: 'Refused',
        data: {},
      });

      await service.confirmerWebhook(TRANS_ID, {});

      expect(paymentModel.findByIdAndUpdate).toHaveBeenCalledWith(
        expect.anything(),
        { statut: 'failed' },
      );
      expect(mail.sendPaiementConfirme).not.toHaveBeenCalled();
    });

    it('ignore un webhook rejoué pour un paiement déjà traité (idempotence)', async () => {
      const payment = {
        _id: { toString: () => 'pay-id' },
        ecoleId: ECOLE_ID,
        subscriptionId: SUB_ID,
        statut: 'success',
      };
      paymentModel.findOne.mockResolvedValue(payment);

      await service.confirmerWebhook(TRANS_ID, { cpm_trans_id: TRANS_ID });

      expect(cinetpay.verifierPaiement).not.toHaveBeenCalled();
      expect(subscriptionModel.findByIdAndUpdate).not.toHaveBeenCalled();
      expect(mail.sendPaiementConfirme).not.toHaveBeenCalled();
    });

    it('ignore silencieusement un transactionId inconnu', async () => {
      paymentModel.findOne.mockResolvedValue(null);
      await service.confirmerWebhook('inconnu', {});
      expect(cinetpay.verifierPaiement).not.toHaveBeenCalled();
    });
  });

  // ── getStatut() ───────────────────────────────────────────────────────────
  describe('getStatut()', () => {
    it("retourne l'abonnement actif courant", async () => {
      const sub = mockSub();
      subscriptionModel.findOne.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(sub) }),
        }),
      });

      const result = await service.getStatut(ECOLE_ID);
      expect(result?.statut).toBe('active');
    });

    it('retourne null si aucun abonnement actif', async () => {
      subscriptionModel.findOne.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
        }),
      });

      const result = await service.getStatut(ECOLE_ID);
      expect(result).toBeNull();
    });
  });

  // ── getVueGlobale() ───────────────────────────────────────────────────────
  describe('getVueGlobale()', () => {
    it('agrège le dernier abonnement par école et les statistiques', async () => {
      schools.findAll.mockResolvedValue([
        mockSchool(),
        {
          _id: { toString: () => 'ecole-sans-abo' },
          nom: 'École B',
          ville: 'Bouaké',
          statut: 'trial',
        },
      ]);
      subscriptionModel.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([mockSub()]),
          }),
        }),
      });

      const result = await service.getVueGlobale();

      expect(result.stats.totalEcoles).toBe(2);
      expect(result.stats.abonnementsActifs).toBe(1);
      expect(result.stats.sansAbonnement).toBe(1);
      expect(result.stats.mrrEstime).toBe(15_000);
      expect(result.stats.parPlan.standard).toBe(1);
      expect(
        result.ecoles.find((e) => e.ecoleId === ECOLE_ID)?.abonnement?.plan,
      ).toBe('standard');
      expect(
        result.ecoles.find((e) => e.nom === 'École B')?.abonnement,
      ).toBeNull();
    });
  });

  // ── accorderManuel() ──────────────────────────────────────────────────────
  describe('accorderManuel()', () => {
    it('crée un abonnement actif et réactive l’école suspendue', async () => {
      schools.findById.mockResolvedValue({
        ...mockSchool(),
        statut: 'suspended',
      });
      subscriptionModel.create.mockResolvedValue(mockSub({ plan: 'premium' }));

      const result = await service.accorderManuel(ECOLE_ID, 'premium', 30);

      expect(subscriptionModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ecoleId: ECOLE_ID,
          plan: 'premium',
          statut: 'active',
          montant: 25_000,
        }),
      );
      expect(schools.activateAfterPayment).toHaveBeenCalledWith(ECOLE_ID);
      expect(result.plan).toBe('premium');
    });

    it('utilise le montant fourni si précisé', async () => {
      subscriptionModel.create.mockResolvedValue(mockSub());
      await service.accorderManuel(ECOLE_ID, 'standard', 15, 0);
      expect(subscriptionModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ montant: 0 }),
      );
    });

    it('rejette un plan invalide', async () => {
      await expect(
        service.accorderManuel(ECOLE_ID, 'gold' as never, 30),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── annulerManuel() ───────────────────────────────────────────────────────
  describe('annulerManuel()', () => {
    it('annule l’abonnement actif courant', async () => {
      const sub = mockSub();
      subscriptionModel.findOne.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(sub) }),
        }),
      });

      const result = await service.annulerManuel(ECOLE_ID);

      expect(result).toEqual({ ecoleId: ECOLE_ID, statut: 'cancelled' });
      expect(subscriptionModel.updateMany).toHaveBeenCalledWith(
        { ecoleId: ECOLE_ID, statut: 'active' },
        { $set: { statut: 'cancelled' } },
      );
    });

    it('lève NotFoundException si aucun abonnement actif', async () => {
      subscriptionModel.updateMany.mockResolvedValue({ modifiedCount: 0 });
      subscriptionModel.findOne.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
        }),
      });

      await expect(service.annulerManuel(ECOLE_ID)).rejects.toThrow(
        'Aucun abonnement actif',
      );
    });
  });
});
