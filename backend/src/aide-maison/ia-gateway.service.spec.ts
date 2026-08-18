import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { IaGatewayService } from './ia-gateway.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn(
      (key: string, defaultValue?: string) => values[key] ?? defaultValue,
    ),
    getOrThrow: jest.fn((key: string) => {
      const value = values[key];
      if (!value) throw new Error(`Missing ${key}`);
      return value;
    }),
  } as unknown as ConfigService;
}

const AZURE_CONFIG = {
  DONISO_AI_PROVIDER: 'azure-openai',
  DONISO_AI_EXTERNAL_ENABLED: 'true',
  AZURE_OPENAI_ENDPOINT: 'https://example.openai.azure.com/',
  AZURE_OPENAI_API_KEY: 'secret',
  AZURE_OPENAI_DEPLOYMENT: 'doniso',
  AZURE_OPENAI_API_VERSION: '2024-01-01',
};

const OPENAI_CONFIG = {
  DONISO_AI_PROVIDER: 'openai',
  DONISO_AI_EXTERNAL_ENABLED: 'true',
  OPENAI_API_KEY: 'secret',
  OPENAI_MODEL: 'gpt-4o-mini',
};

const PROMPT = { system: 'system', user: '{}', responseSchema: {} };

describe('IaGatewayService', () => {
  it("renvoie le fallback sans appel externe quand l'IA n'est pas activée", async () => {
    const service = new IaGatewayService(
      makeConfig({
        DONISO_AI_PROVIDER: 'azure-openai',
        DONISO_AI_EXTERNAL_ENABLED: 'false',
        AZURE_OPENAI_ENDPOINT: 'https://example.openai.azure.com',
        AZURE_OPENAI_API_KEY: 'secret',
        AZURE_OPENAI_DEPLOYMENT: 'doniso',
        AZURE_OPENAI_API_VERSION: '2024-01-01',
      }),
    );
    const fallback = { resume: 'fallback' };

    await expect(
      service.generateStructuredJson(
        { system: 'system', user: '{}', responseSchema: {} },
        fallback,
      ),
    ).resolves.toMatchObject({
      provider: 'fallback',
      configured: true,
      externalCall: false,
      content: fallback,
    });
  });

  it('reste non configuré sans modèle explicite OpenAI', () => {
    const service = new IaGatewayService(
      makeConfig({
        DONISO_AI_PROVIDER: 'openai',
        OPENAI_API_KEY: 'secret',
      }),
    );

    expect(service.getProvider()).toBe('openai');
    expect(service.isConfigured()).toBe(false);
  });

  describe('getProvider', () => {
    it('retombe sur "disabled" si aucun provider configuré', () => {
      const service = new IaGatewayService(makeConfig({}));
      expect(service.getProvider()).toBe('disabled');
    });

    it('normalise la casse du provider', () => {
      const service = new IaGatewayService(
        makeConfig({ DONISO_AI_PROVIDER: 'OpenAI' }),
      );
      expect(service.getProvider()).toBe('openai');
    });
  });

  describe('isConfigured', () => {
    it('azure-openai nécessite les 4 variables', () => {
      const service = new IaGatewayService(
        makeConfig({
          DONISO_AI_PROVIDER: 'azure-openai',
          AZURE_OPENAI_ENDPOINT: 'https://x',
        }),
      );
      expect(service.isConfigured()).toBe(false);
    });

    it('disabled = jamais configuré', () => {
      const service = new IaGatewayService(makeConfig({}));
      expect(service.isConfigured()).toBe(false);
    });
  });

  describe('generateStructuredJson — appel externe Azure OpenAI', () => {
    beforeEach(() => jest.clearAllMocks());

    it('appelle Azure OpenAI et parse la réponse JSON', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '{"resume":"ok"}' } }] },
      });
      const service = new IaGatewayService(makeConfig(AZURE_CONFIG));
      const result = await service.generateStructuredJson(PROMPT, {
        resume: 'fallback',
      });
      expect(result).toMatchObject({
        provider: 'azure-openai',
        configured: true,
        externalCall: true,
        content: { resume: 'ok' },
      });
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://example.openai.azure.com/openai/deployments/doniso/chat/completions?api-version=2024-01-01',
        expect.objectContaining({ messages: expect.any(Array) }),
        expect.objectContaining({
          headers: expect.objectContaining({ 'api-key': 'secret' }),
        }),
      );
    });

    it('retombe sur le fallback si Azure OpenAI répond en erreur', async () => {
      mockedAxios.post.mockRejectedValue(new Error('timeout'));
      const service = new IaGatewayService(makeConfig(AZURE_CONFIG));
      const fallback = { resume: 'fallback' };
      const result = await service.generateStructuredJson(PROMPT, fallback);
      expect(result).toMatchObject({
        provider: 'fallback',
        configured: true,
        externalCall: false,
        content: fallback,
      });
    });
  });

  describe('generateStructuredJson — appel externe OpenAI', () => {
    beforeEach(() => jest.clearAllMocks());

    it('appelle OpenAI avec le modèle configuré', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '{"resume":"ok"}' } }] },
      });
      const service = new IaGatewayService(makeConfig(OPENAI_CONFIG));
      const result = await service.generateStructuredJson(PROMPT, {});
      expect(result.provider).toBe('openai');
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://api.openai.com/v1/chat/completions',
        expect.objectContaining({ model: 'gpt-4o-mini' }),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer secret' }),
        }),
      );
    });

    it('respecte un OPENAI_BASE_URL personnalisé (sans slash final)', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '{}' } }] },
      });
      const service = new IaGatewayService(
        makeConfig({
          ...OPENAI_CONFIG,
          OPENAI_BASE_URL: 'https://proxy.local/',
        }),
      );
      await service.generateStructuredJson(PROMPT, {});
      expect(mockedAxios.post).toHaveBeenCalledWith(
        'https://proxy.local/chat/completions',
        expect.anything(),
        expect.anything(),
      );
    });

    it('applique un timeout par défaut si DONISO_AI_TIMEOUT_MS est invalide', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '{}' } }] },
      });
      const service = new IaGatewayService(
        makeConfig({ ...OPENAI_CONFIG, DONISO_AI_TIMEOUT_MS: 'pas-un-nombre' }),
      );
      await service.generateStructuredJson(PROMPT, {});
      expect(mockedAxios.post).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ timeout: 12_000 }),
      );
    });

    it('respecte un DONISO_AI_TIMEOUT_MS valide', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '{}' } }] },
      });
      const service = new IaGatewayService(
        makeConfig({ ...OPENAI_CONFIG, DONISO_AI_TIMEOUT_MS: '5000' }),
      );
      await service.generateStructuredJson(PROMPT, {});
      expect(mockedAxios.post).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ timeout: 5000 }),
      );
    });
  });

  describe('parseJsonResponse (via generateStructuredJson)', () => {
    beforeEach(() => jest.clearAllMocks());

    it('retourne le fallback si la réponse est vide', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '   ' } }] },
      });
      const service = new IaGatewayService(makeConfig(OPENAI_CONFIG));
      const fallback = { resume: 'fallback' };
      const result = await service.generateStructuredJson(PROMPT, fallback);
      expect(result.content).toEqual(fallback);
    });

    it('retourne le fallback si la réponse JSON est un tableau', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: '[1,2,3]' } }] },
      });
      const service = new IaGatewayService(makeConfig(OPENAI_CONFIG));
      const fallback = { resume: 'fallback' };
      const result = await service.generateStructuredJson(PROMPT, fallback);
      expect(result.content).toEqual(fallback);
    });

    it('ajoute une limite au fallback si le JSON est invalide', async () => {
      mockedAxios.post.mockResolvedValue({
        data: { choices: [{ message: { content: 'pas du json {' } }] },
      });
      const service = new IaGatewayService(makeConfig(OPENAI_CONFIG));
      const fallback = { resume: 'fallback', limites: ['déjà présente'] };
      const result = await service.generateStructuredJson(PROMPT, fallback);
      expect(result.content.limites).toEqual([
        'déjà présente',
        'La reponse IA externe etait invalide; Doniso a conserve le fallback structure.',
      ]);
    });

    it('gère une réponse sans choix (content vide)', async () => {
      mockedAxios.post.mockResolvedValue({ data: {} });
      const service = new IaGatewayService(makeConfig(OPENAI_CONFIG));
      const fallback = { resume: 'fallback' };
      const result = await service.generateStructuredJson(PROMPT, fallback);
      expect(result.content).toEqual(fallback);
    });
  });
});
