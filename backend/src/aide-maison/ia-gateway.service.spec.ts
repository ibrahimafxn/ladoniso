import { ConfigService } from '@nestjs/config';
import { IaGatewayService } from './ia-gateway.service';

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
});
