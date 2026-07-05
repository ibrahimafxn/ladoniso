import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { AssistantIaPrompt } from './ai-prompt.service';

export type IaProvider = 'azure-openai' | 'openai' | 'disabled';

export interface IaGatewayResult {
  provider: IaProvider | 'fallback';
  configured: boolean;
  externalCall: boolean;
  content: Record<string, unknown>;
  rawText?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

@Injectable()
export class IaGatewayService {
  private readonly logger = new Logger(IaGatewayService.name);

  constructor(private readonly config: ConfigService) {}

  isExternalEnabled(): boolean {
    return this.config.get<string>('DONISO_AI_EXTERNAL_ENABLED') === 'true';
  }

  getProvider(): IaProvider {
    const provider = (
      this.config.get<string>('DONISO_AI_PROVIDER') ?? 'disabled'
    ).toLowerCase();
    if (provider === 'azure-openai') return 'azure-openai';
    if (provider === 'openai') return 'openai';
    return 'disabled';
  }

  isConfigured(): boolean {
    const provider = this.getProvider();
    if (provider === 'azure-openai') {
      return Boolean(
        this.config.get<string>('AZURE_OPENAI_ENDPOINT') &&
        this.config.get<string>('AZURE_OPENAI_API_KEY') &&
        this.config.get<string>('AZURE_OPENAI_DEPLOYMENT') &&
        this.config.get<string>('AZURE_OPENAI_API_VERSION'),
      );
    }
    if (provider === 'openai') {
      return Boolean(
        this.config.get<string>('OPENAI_API_KEY') &&
        this.config.get<string>('OPENAI_MODEL'),
      );
    }
    return false;
  }

  async generateStructuredJson(
    prompt: AssistantIaPrompt,
    fallback: Record<string, unknown>,
  ): Promise<IaGatewayResult> {
    const provider = this.getProvider();
    if (!this.isExternalEnabled() || !this.isConfigured()) {
      return {
        provider: 'fallback',
        configured: this.isConfigured(),
        externalCall: false,
        content: fallback,
      };
    }

    try {
      const rawText =
        provider === 'azure-openai'
          ? await this.callAzureOpenAi(prompt)
          : await this.callOpenAi(prompt);
      return {
        provider,
        configured: true,
        externalCall: true,
        content: this.parseJsonResponse(rawText, fallback),
        rawText,
      };
    } catch (error) {
      this.logger.warn(
        `IA gateway fallback (${provider}): ${(error as Error).message}`,
      );
      return {
        provider: 'fallback',
        configured: true,
        externalCall: false,
        content: fallback,
      };
    }
  }

  private async callAzureOpenAi(prompt: AssistantIaPrompt): Promise<string> {
    const endpoint = this.trimTrailingSlash(
      this.config.getOrThrow<string>('AZURE_OPENAI_ENDPOINT'),
    );
    const deployment = encodeURIComponent(
      this.config.getOrThrow<string>('AZURE_OPENAI_DEPLOYMENT'),
    );
    const apiVersion = encodeURIComponent(
      this.config.getOrThrow<string>('AZURE_OPENAI_API_VERSION'),
    );
    const url = `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;
    const { data } = await axios.post<ChatCompletionResponse>(
      url,
      this.buildChatCompletionPayload(prompt),
      {
        headers: {
          'Content-Type': 'application/json',
          'api-key': this.config.getOrThrow<string>('AZURE_OPENAI_API_KEY'),
        },
        timeout: this.getTimeoutMs(),
      },
    );
    return data.choices?.[0]?.message?.content ?? '';
  }

  private async callOpenAi(prompt: AssistantIaPrompt): Promise<string> {
    const baseUrl = this.trimTrailingSlash(
      this.config.get<string>('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
    );
    const { data } = await axios.post<ChatCompletionResponse>(
      `${baseUrl}/chat/completions`,
      {
        model: this.config.getOrThrow<string>('OPENAI_MODEL'),
        ...this.buildChatCompletionPayload(prompt),
      },
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.getOrThrow<string>('OPENAI_API_KEY')}`,
        },
        timeout: this.getTimeoutMs(),
      },
    );
    return data.choices?.[0]?.message?.content ?? '';
  }

  private buildChatCompletionPayload(prompt: AssistantIaPrompt) {
    return {
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      temperature: 0.2,
      max_tokens: 1200,
      response_format: { type: 'json_object' },
    };
  }

  private parseJsonResponse(
    rawText: string,
    fallback: Record<string, unknown>,
  ): Record<string, unknown> {
    if (!rawText.trim()) return fallback;
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return fallback;
    } catch {
      return {
        ...fallback,
        limites: [
          ...this.extractStringArray(fallback.limites),
          'La reponse IA externe etait invalide; Doniso a conserve le fallback structure.',
        ],
      };
    }
  }

  private getTimeoutMs(): number {
    const configured = Number(this.config.get<string>('DONISO_AI_TIMEOUT_MS'));
    return Number.isFinite(configured) && configured > 0 ? configured : 12_000;
  }

  private trimTrailingSlash(value: string): string {
    return value.replace(/\/+$/, '');
  }

  private extractStringArray(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }
}
