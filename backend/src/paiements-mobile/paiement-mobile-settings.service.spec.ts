import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CryptoService } from '../crypto/crypto.service';
import { PaiementMobileSettingsService } from './paiement-mobile-settings.service';

const VALID_KEY = 'a'.repeat(64);

function buildCrypto(): CryptoService {
  return new CryptoService({
    getOrThrow: () => VALID_KEY,
  } as any);
}

function buildModel(initialDoc: any = null) {
  const store: { doc: any } = { doc: initialDoc };
  return {
    store,
    findOne: jest.fn(() => ({
      lean: () => ({ exec: async () => store.doc }),
    })),
    findOneAndUpdate: jest.fn((_filter: unknown, update: any) => ({
      lean: () => ({
        exec: async () => {
          const $set = update.$set ?? {};
          store.doc = { ...(store.doc ?? update.$setOnInsert), ...$set };
          return store.doc;
        },
      }),
    })),
  };
}

describe('PaiementMobileSettingsService', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = buildCrypto();
  });

  it("getSettings renvoie configure=false quand rien n'est configuré", async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const settings = await service.getSettings(new Types.ObjectId().toString());
    expect(settings).toEqual({
      actif: false,
      mode: 'sandbox',
      provider: 'cinetpay',
      configure: false,
      cinetpaySiteId: null,
      cinetpayApiKeyApercu: null,
      paystackSecretKeyApercu: null,
      paydunyaMasterKeyApercu: null,
      fraisSupportesParParents: true,
      tauxCommissionCinetpay: 2.5,
      tauxCommissionPaystack: 1.5,
      tauxCommissionPaydunya: 2,
    });
  });

  it('upsertSettings chiffre les secrets et ne les renvoie jamais en clair', async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    const result = await service.upsertSettings(ecoleId, {
      actif: true,
      mode: 'production',
      cinetpayApiKey: 'ma-cle-secrete-bien-longue-1234',
      cinetpaySiteId: '999888',
      cinetpaySecretKey: 'signature-secret',
    });

    expect(result.actif).toBe(true);
    expect(result.mode).toBe('production');
    expect(result.configure).toBe(true);
    expect(result.cinetpaySiteId).toBe('999888');
    expect(result.cinetpayApiKeyApercu).toBe('••••1234');
    expect(result.fraisSupportesParParents).toBe(true);
    expect(result.tauxCommissionCinetpay).toBe(2.5);
    expect(JSON.stringify(model.store.doc)).not.toContain('ma-cle-secrete');
    expect(JSON.stringify(model.store.doc)).not.toContain('signature-secret');
  });

  it('upsertSettings conserve les paramètres de commission par établissement', async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    const result = await service.upsertSettings(ecoleId, {
      fraisSupportesParParents: false,
      tauxCommissionCinetpay: 2.5,
    });

    expect(result.fraisSupportesParParents).toBe(false);
    expect(result.tauxCommissionCinetpay).toBe(2.5);
  });

  it("upsertSettings masque entièrement une clé API courte (pas d'aperçu exploitable)", async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    const result = await service.upsertSettings(ecoleId, {
      actif: false,
      cinetpayApiKey: 'ABCD',
      cinetpaySiteId: '1',
    });

    expect(result.cinetpayApiKeyApercu).toBe('••••');
    expect(result.cinetpayApiKeyApercu).not.toContain('ABCD');
  });

  it("upsertSettings refuse d'activer sans clé API ni Site ID", async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    await expect(
      service.upsertSettings(ecoleId, { actif: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("upsertSettings refuse d'activer si seul le Site ID est fourni", async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    await expect(
      service.upsertSettings(ecoleId, { actif: true, cinetpaySiteId: '123' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('upsertSettings autorise actif=true quand la clé API existante suffit', async () => {
    const model = buildModel({
      actif: false,
      mode: 'sandbox',
      cinetpayApiKeyChiffre: crypto.encrypt('deja-configuree'),
      cinetpaySiteIdChiffre: crypto.encrypt('123'),
      cinetpaySecretKeyChiffre: null,
      cinetpayApiKeyApercu: '••••ree',
    });
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    const result = await service.upsertSettings(ecoleId, { actif: true });
    expect(result.actif).toBe(true);
  });

  it('getCredentialsForEcole renvoie null si non actif', async () => {
    const model = buildModel({
      actif: false,
      mode: 'sandbox',
      cinetpayApiKeyChiffre: crypto.encrypt('k'),
      cinetpaySiteIdChiffre: crypto.encrypt('s'),
      cinetpaySecretKeyChiffre: null,
    });
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const credentials = await service.getCredentialsForEcole(
      new Types.ObjectId().toString(),
    );
    expect(credentials).toBeNull();
  });

  it('getCredentialsForEcole renvoie null si actif mais un seul identifiant présent', async () => {
    const model = buildModel({
      actif: true,
      mode: 'sandbox',
      cinetpayApiKeyChiffre: crypto.encrypt('k'),
      cinetpaySiteIdChiffre: null,
      cinetpaySecretKeyChiffre: null,
    });
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const credentials = await service.getCredentialsForEcole(
      new Types.ObjectId().toString(),
    );
    expect(credentials).toBeNull();
  });

  it('getCredentialsForEcole déchiffre les identifiants quand actif', async () => {
    const model = buildModel({
      actif: true,
      mode: 'production',
      cinetpayApiKeyChiffre: crypto.encrypt('ma-cle'),
      cinetpaySiteIdChiffre: crypto.encrypt('site-123'),
      cinetpaySecretKeyChiffre: crypto.encrypt('secret-xyz'),
    });
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const credentials = await service.getCredentialsForEcole(
      new Types.ObjectId().toString(),
    );
    expect(credentials).toEqual({
      provider: 'cinetpay',
      mode: 'production',
      fraisSupportesParParents: true,
      tauxCommission: 2.5,
      cinetpay: {
        apiKey: 'ma-cle',
        siteId: 'site-123',
        secretKey: 'secret-xyz',
      },
    });
  });

  describe('getCredentialsForVerification', () => {
    it('renvoie les identifiants même si actif=false (transaction déjà en cours)', async () => {
      const model = buildModel({
        actif: false,
        mode: 'production',
        cinetpayApiKeyChiffre: crypto.encrypt('ma-cle'),
        cinetpaySiteIdChiffre: crypto.encrypt('site-123'),
        cinetpaySecretKeyChiffre: null,
      });
      const service = new PaiementMobileSettingsService(model as any, crypto);
      const credentials = await service.getCredentialsForVerification(
        new Types.ObjectId().toString(),
      );
      expect(credentials).toEqual({
        provider: 'cinetpay',
        mode: 'production',
        fraisSupportesParParents: true,
        tauxCommission: 2.5,
        cinetpay: {
          apiKey: 'ma-cle',
          siteId: 'site-123',
          secretKey: null,
        },
      });
    });

    it('renvoie null si les identifiants ont été entièrement retirés', async () => {
      const model = buildModel(null);
      const service = new PaiementMobileSettingsService(model as any, crypto);
      const credentials = await service.getCredentialsForVerification(
        new Types.ObjectId().toString(),
      );
      expect(credentials).toBeNull();
    });
  });
});
