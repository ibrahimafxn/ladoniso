import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import axios from 'axios';
import { CinetPayService } from './cinetpay.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('CinetPayService', () => {
  it('can be instantiated without CinetPay env vars', async () => {
    const module = await Test.createTestingModule({
      providers: [
        CinetPayService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_key: string, fallback?: string) => fallback),
          },
        },
      ],
    }).compile();

    expect(module.get(CinetPayService)).toBeDefined();
  });

  it('refuses payment initialization when not configured', async () => {
    const module = await Test.createTestingModule({
      providers: [
        CinetPayService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_key: string, fallback?: string) => fallback),
          },
        },
      ],
    }).compile();

    const service = module.get(CinetPayService);

    await expect(
      service.initierPaiement({
        transactionId: 'txn-123',
        montant: 1000,
        devise: 'XOF',
        description: 'Test',
        nomClient: 'Admin',
        emailClient: 'admin@example.com',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses production initialization when public callback URLs are missing', async () => {
    mockedAxios.post.mockClear();
    const module = await Test.createTestingModule({
      providers: [
        CinetPayService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, fallback?: string) => {
              if (key === 'CINETPAY_API_KEY') return 'test-api-key';
              if (key === 'CINETPAY_SITE_ID') return 'test-site-id';
              if (key === 'NODE_ENV') return 'production';
              if (key === 'APP_URL') return 'https://app.doniso.ci';
              if (key === 'APP_API_URL') return '';
              return fallback;
            }),
          },
        },
      ],
    }).compile();

    const service = module.get(CinetPayService);

    await expect(
      service.initierPaiement({
        transactionId: 'txn-123',
        montant: 1000,
        devise: 'XOF',
        description: 'Test',
        nomClient: 'Admin',
        emailClient: 'admin@example.com',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  describe('verifierPaiement', () => {
    async function makeConfiguredService() {
      const module = await Test.createTestingModule({
        providers: [
          CinetPayService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn((key: string, fallback?: string) => {
                if (key === 'CINETPAY_API_KEY') return 'test-api-key';
                if (key === 'CINETPAY_SITE_ID') return 'test-site-id';
                return fallback;
              }),
            },
          },
        ],
      }).compile();
      return module.get(CinetPayService);
    }

    // Non-régression : l'API CinetPay renvoie le statut réel imbriqué dans
    // `data.data.status`, pas `data.status` — un ancien bug ici faisait
    // échouer TOUS les paiements d'abonnement, argent réel débité inclus.
    it('lit le statut dans data.data.status (forme réelle de la réponse CinetPay)', async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: {
          code: '00',
          message: 'SUCCES',
          data: { status: 'ACCEPTED', amount: '5000' },
        },
      });

      const service = await makeConfiguredService();
      const result = await service.verifierPaiement('txn-abc');

      expect(result.status).toBe('ACCEPTED');
    });

    it("ne confond pas un statut manquant avec 'ACCEPTED'", async () => {
      mockedAxios.post.mockResolvedValueOnce({
        data: { code: '627', message: 'TRANSACTION NOT FOUND', data: {} },
      });

      const service = await makeConfiguredService();
      const result = await service.verifierPaiement('txn-inconnu');

      expect(result.status).not.toBe('ACCEPTED');
    });
  });
});
