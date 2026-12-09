import axios from 'axios';
import { createHash } from 'crypto';
import { PaydunyaService, PaydunyaInitParams } from './paydunya.service';
import type { PaydunyaCredentials } from './paiement-mobile-settings.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

function makeCredentials(
  overrides: Partial<PaydunyaCredentials> = {},
): PaydunyaCredentials {
  return { masterKey: 'mk', privateKey: 'pk', token: 'tok', ...overrides };
}

function makeParams(
  overrides: Partial<PaydunyaInitParams> = {},
): PaydunyaInitParams {
  return {
    transactionId: 'DON-1',
    amount: 1000,
    description: 'Frais scolaires',
    storeName: 'DONISO',
    customer: { name: 'A B', phone: '0700000000' },
    returnUrl: 'https://app.example/retour',
    cancelUrl: 'https://app.example/retour',
    notifyUrl: 'https://api.example/paydunya-webhook',
    ...overrides,
  };
}

describe('PaydunyaService', () => {
  let post: jest.Mock;
  let get: jest.Mock;

  beforeEach(() => {
    post = jest.fn();
    get = jest.fn();
    mockedAxios.create.mockReturnValue({ post, get } as any);
    mockedAxios.isAxiosError.mockReturnValue(false);
  });

  describe('initierTransaction', () => {
    it("utilise l'URL de production quand mode=production", async () => {
      post.mockResolvedValue({
        data: {
          response_code: '00',
          response_text: 'https://paydunya.com/checkout/invoice/tok123',
          token: 'tok123',
        },
      });

      const s = new PaydunyaService();
      const result = await s.initierTransaction(
        makeParams(),
        makeCredentials(),
        'production',
      );

      expect(post.mock.calls[0][0]).toBe(
        'https://app.paydunya.com/api/v1/checkout-invoice/create',
      );
      expect(post.mock.calls[0][2].headers).toMatchObject({
        'PAYDUNYA-MASTER-KEY': 'mk',
        'PAYDUNYA-PRIVATE-KEY': 'pk',
        'PAYDUNYA-TOKEN': 'tok',
      });
      expect(result).toEqual({
        token: 'tok123',
        paymentUrl: 'https://paydunya.com/checkout/invoice/tok123',
      });
    });

    it("utilise l'URL sandbox quand mode=sandbox", async () => {
      post.mockResolvedValue({
        data: { response_code: '00', response_text: 'https://x', token: 't' },
      });

      const s = new PaydunyaService();
      await s.initierTransaction(makeParams(), makeCredentials(), 'sandbox');

      expect(post.mock.calls[0][0]).toBe(
        'https://app.paydunya.com/sandbox-api/v1/checkout-invoice/create',
      );
    });

    it("ajoute l'habillage du store dans la facture hébergée", async () => {
      post.mockResolvedValue({
        data: { response_code: '00', response_text: 'https://x', token: 't' },
      });

      const s = new PaydunyaService();
      await s.initierTransaction(
        makeParams({
          storeName: ' École DONISO ',
          store: {
            tagline: 'Paiement sécurisé des frais scolaires',
            phone: '+225 01 02 03 04 05',
            postalAddress: 'Cocody, Abidjan',
            websiteUrl: 'https://ecole.doniso.ci',
            logoUrl: 'https://cdn.doniso.ci/logo.png',
          },
        }),
        makeCredentials(),
        'sandbox',
      );

      const body = post.mock.calls[0][1];
      expect(body.store).toEqual({
        name: 'École DONISO',
        tagline: 'Paiement sécurisé des frais scolaires',
        phone_number: '+225 01 02 03 04 05',
        postal_address: 'Cocody, Abidjan',
        website_url: 'https://ecole.doniso.ci/',
        logo_url: 'https://cdn.doniso.ci/logo.png',
      });
    });

    it('renvoie une 502 lisible si PayDunya répond en échec', async () => {
      post.mockResolvedValue({
        data: { response_code: '01', response_text: 'Invalid credentials' },
      });

      const s = new PaydunyaService();
      await expect(
        s.initierTransaction(makeParams(), makeCredentials(), 'production'),
      ).rejects.toMatchObject({ status: 502 });
    });

    it('renvoie une erreur lisible si PayDunya est injoignable', async () => {
      post.mockRejectedValue(
        new Error('getaddrinfo ENOTFOUND app.paydunya.com'),
      );

      const s = new PaydunyaService();
      await expect(
        s.initierTransaction(makeParams(), makeCredentials(), 'production'),
      ).rejects.toThrow('Impossible de joindre PayDunya');
    });

    it("distingue une erreur HTTP PayDunya (ex. identifiants invalides) d'une vraie panne réseau", async () => {
      // Une 401/400 provoque aussi un rejet côté axios, mais ce n'est PAS un
      // problème réseau : confondre les deux masquait la vraie cause
      // (identifiants invalides) derrière un message qui pousse à tort à
      // vérifier la connexion Internet/DNS du serveur.
      const axiosError = Object.assign(
        new Error('Request failed with status code 401'),
        {
          response: {
            status: 401,
            data: {
              response_code: '4001',
              response_text: 'Invalid credentials',
            },
          },
        },
      );
      mockedAxios.isAxiosError.mockReturnValue(true);
      post.mockRejectedValue(axiosError);

      const s = new PaydunyaService();
      await expect(
        s.initierTransaction(makeParams(), makeCredentials(), 'production'),
      ).rejects.toMatchObject({
        status: 502,
        message: expect.stringContaining('Invalid credentials'),
      });
      await expect(
        s.initierTransaction(makeParams(), makeCredentials(), 'production'),
      ).rejects.not.toMatchObject({
        message: expect.stringContaining('Vérifiez la connexion Internet'),
      });
    });
  });

  describe('verifierSignatureIpn', () => {
    it('valide le hash SHA-512 de la Master Key', () => {
      const s = new PaydunyaService();
      const hash = createHash('sha512').update('mk').digest('hex');

      expect(s.verifierSignatureIpn(hash, makeCredentials())).toBe(true);
      expect(s.verifierSignatureIpn('deadbeef', makeCredentials())).toBe(false);
      expect(s.verifierSignatureIpn(undefined, makeCredentials())).toBe(false);
    });
  });

  describe('verifierTransaction', () => {
    it('mappe le statut et le montant confirmés', async () => {
      get.mockResolvedValue({
        data: {
          response_code: '00',
          status: 'completed',
          response_text: 'Transaction found',
          invoice: { total_amount: 5000 },
        },
      });

      const s = new PaydunyaService();
      const result = await s.verifierTransaction(
        'tok123',
        makeCredentials(),
        'production',
      );

      expect(get.mock.calls[0][0]).toBe(
        'https://app.paydunya.com/api/v1/checkout-invoice/confirm/tok123',
      );
      expect(result).toEqual({
        status: 'completed',
        amount: 5000,
        message: 'Transaction found',
      });
    });

    it('renvoie une 502 lisible si la réponse est incohérente', async () => {
      get.mockResolvedValue({
        data: { response_code: '01', response_text: 'Not found' },
      });

      const s = new PaydunyaService();
      await expect(
        s.verifierTransaction('tok123', makeCredentials(), 'production'),
      ).rejects.toMatchObject({ status: 502 });
    });

    it('renvoie une erreur réseau lisible si PayDunya est injoignable', async () => {
      get.mockRejectedValue(
        new Error('getaddrinfo ENOTFOUND app.paydunya.com'),
      );

      const s = new PaydunyaService();
      await expect(
        s.verifierTransaction('tok123', makeCredentials(), 'production'),
      ).rejects.toThrow('Impossible de joindre PayDunya');
    });

    it("distingue une erreur HTTP PayDunya d'une vraie panne réseau", async () => {
      const axiosError = Object.assign(
        new Error('Request failed with status code 500'),
        {
          response: {
            status: 500,
            data: { response_code: '9999', response_text: 'Internal error' },
          },
        },
      );
      mockedAxios.isAxiosError.mockReturnValue(true);
      get.mockRejectedValue(axiosError);

      const s = new PaydunyaService();
      await expect(
        s.verifierTransaction('tok123', makeCredentials(), 'production'),
      ).rejects.toMatchObject({
        status: 502,
        message: expect.stringContaining('Internal error'),
      });
    });
  });
});
