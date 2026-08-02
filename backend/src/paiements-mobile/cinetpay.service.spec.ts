import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { CinetpayService } from './cinetpay.service';
import type { CinetpayCredentials } from './paiement-mobile-settings.service';

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    create: jest.fn(),
  },
}));

const mockedAxios = axios as jest.Mocked<typeof axios>;
const post = jest.fn();

function makeCredentials(
  overrides: Partial<CinetpayCredentials> = {},
): CinetpayCredentials {
  return {
    apiKey: 'k',
    siteId: 's',
    secretKey: null,
    mode: 'sandbox',
    ...overrides,
  };
}

describe('CinetpayService', () => {
  beforeEach(() => {
    post.mockReset();
    mockedAxios.create.mockReturnValue({ post } as never);
  });

  describe('verifierSignatureIpn', () => {
    it('false si pas de signature fournie', () => {
      const s = new CinetpayService();
      expect(s.verifierSignatureIpn({}, undefined, 'topsecret')).toBe(false);
    });

    it('false si secret non configuré', () => {
      const s = new CinetpayService();
      expect(s.verifierSignatureIpn({}, 'whatever', null)).toBe(false);
    });

    it('valide une signature correctement calculée', () => {
      const secret = 'topsecret';
      const s = new CinetpayService();
      const payload = {
        cpm_site_id: '12345',
        cpm_trans_id: 'DON-TEST-1',
        cpm_trans_date: '2026-05-17',
        cpm_amount: '5000',
        cpm_currency: 'XOF',
        signature: 'sig',
        payment_method: 'OMCIDIRECT',
        cel_phone_num: '0707070707',
        cpm_phone_prefixe: '225',
        cpm_language: 'FR',
        cpm_version: 'V2',
        cpm_payment_config: 'SINGLE',
        cpm_page_action: 'PAYMENT',
        cpm_custom: '',
        cpm_designation: 'Frais',
        cpm_error_message: '',
      };
      const concat = [
        'cpm_site_id',
        'cpm_trans_id',
        'cpm_trans_date',
        'cpm_amount',
        'cpm_currency',
        'signature',
        'payment_method',
        'cel_phone_num',
        'cpm_phone_prefixe',
        'cpm_language',
        'cpm_version',
        'cpm_payment_config',
        'cpm_page_action',
        'cpm_custom',
        'cpm_designation',
        'cpm_error_message',
      ]
        .map((f) => String(payload[f as keyof typeof payload] ?? ''))
        .join('');
      const sig = createHmac('sha256', secret).update(concat).digest('hex');

      expect(s.verifierSignatureIpn(payload, sig, secret)).toBe(true);
    });

    it('rejette une signature falsifiée', () => {
      const s = new CinetpayService();
      const payload = { cpm_trans_id: 'X' };
      expect(s.verifierSignatureIpn(payload, 'deadbeef', 'topsecret')).toBe(
        false,
      );
    });
  });

  describe('initierTransaction', () => {
    const params = {
      transactionId: 'DON-1',
      amount: 1000,
      currency: 'XOF' as const,
      description: 'Frais',
      customer: { name: 'A', surname: 'B', phone: '0700000000' },
      returnUrl: 'https://app.example/retour',
      notifyUrl: 'https://api.example/notify',
    };

    it("utilise l'endpoint Checkout CinetPay par défaut", async () => {
      const calls: string[] = [];
      post.mockImplementation(async (url: string) => {
        calls.push(url);
        return {
          data: {
            code: '201',
            data: { payment_token: 't', payment_url: 'https://pay.example' },
          },
        };
      });

      const s = new CinetpayService();
      await s.initierTransaction(
        params,
        makeCredentials({ mode: 'production' }),
      );

      expect(calls[0]).toContain('api-checkout.cinetpay.com');
    });

    it('renvoie une 502 lisible si CinetPay répond avec un JSON invalide', async () => {
      post.mockRejectedValueOnce(new SyntaxError('Unexpected token < in JSON'));

      const s = new CinetpayService();
      await expect(
        s.initierTransaction(params, makeCredentials()),
      ).rejects.toMatchObject({ status: 502 });
    });

    it('renvoie une erreur lisible si CinetPay est injoignable', async () => {
      post.mockRejectedValueOnce(
        new Error('getaddrinfo ENOTFOUND api-checkout.cinetpay.com'),
      );

      const s = new CinetpayService();
      await expect(
        s.initierTransaction(params, makeCredentials()),
      ).rejects.toThrow('Impossible de joindre CinetPay');
    });

    it("permet de surcharger l'URL de base Checkout CinetPay par configuration", async () => {
      const calls: string[] = [];
      post.mockImplementation(async (url: string) => {
        calls.push(url);
        return {
          data: {
            code: '201',
            data: { payment_token: 't', payment_url: 'https://pay.example' },
          },
        };
      });

      const s = new CinetpayService({
        get: jest.fn((key: string) =>
          key === 'CINETPAY_CHECKOUT_API_BASE_URL'
            ? 'https://api.cinetpay.com'
            : undefined,
        ),
      } as unknown as ConfigService);
      await s.initierTransaction(params, makeCredentials());

      expect(calls[0]).toBe('https://api.cinetpay.com/v2/payment');
    });
  });
});
