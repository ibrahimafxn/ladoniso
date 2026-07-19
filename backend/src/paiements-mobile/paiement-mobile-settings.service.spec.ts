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
      exec: async () => {
        const $set = update.$set ?? {};
        store.doc = { ...(store.doc ?? update.$setOnInsert), ...$set };
        return store.doc;
      },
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
      configure: false,
      cinetpaySiteId: null,
      cinetpayApiKeyApercu: null,
    });
  });

  it('upsertSettings chiffre les secrets et ne les renvoie jamais en clair', async () => {
    const model = buildModel(null);
    const service = new PaiementMobileSettingsService(model as any, crypto);
    const ecoleId = new Types.ObjectId().toString();

    const result = await service.upsertSettings(ecoleId, {
      actif: true,
      mode: 'production',
      cinetpayApiKey: 'ma-cle-secrete-1234',
      cinetpaySiteId: '999888',
      cinetpaySecretKey: 'signature-secret',
    });

    expect(result.actif).toBe(true);
    expect(result.mode).toBe('production');
    expect(result.configure).toBe(true);
    expect(result.cinetpaySiteId).toBe('999888');
    expect(result.cinetpayApiKeyApercu).toBe('••••1234');
    expect(JSON.stringify(model.store.doc)).not.toContain('ma-cle-secrete');
    expect(JSON.stringify(model.store.doc)).not.toContain('signature-secret');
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
      apiKey: 'ma-cle',
      siteId: 'site-123',
      secretKey: 'secret-xyz',
      mode: 'production',
    });
  });
});
