import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const CINETPAY_CHECKOUT_URL = 'https://api-checkout.cinetpay.com/v2/payment';
const CINETPAY_CHECK_URL = 'https://api-checkout.cinetpay.com/v2/payment/check';

export interface CinetPayInitResult {
  paymentUrl: string;
  transactionId: string;
}

export interface CinetPayStatus {
  status: string; // 'ACCEPTED' | 'REFUSED' | ...
  message: string;
  data: Record<string, unknown>;
}

@Injectable()
export class CinetPayService {
  private readonly logger = new Logger(CinetPayService.name);
  private readonly apiKey: string | null;
  private readonly siteId: string | null;
  private readonly notifyUrl: string;
  private readonly returnUrl: string;
  private readonly configurationError: string | null;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('CINETPAY_API_KEY')?.trim() || null;
    this.siteId = config.get<string>('CINETPAY_SITE_ID')?.trim() || null;
    const appBase = this.normalizedBaseUrl(
      config.get<string>('APP_URL') || 'http://localhost:4200',
    );
    const apiBase = this.normalizedBaseUrl(
      config.get<string>('APP_API_URL') || 'http://localhost:3000',
    );
    this.notifyUrl = `${apiBase}/api/v1/webhooks/cinetpay`;
    this.returnUrl = `${appBase}/abonnement/confirmation`;

    const isProduction =
      (config.get<string>('NODE_ENV') ?? process.env.NODE_ENV) === 'production';
    this.configurationError = this.resolveConfigurationError(
      isProduction,
      appBase,
      apiBase,
    );

    if (!this.apiKey || !this.siteId) {
      this.logger.warn(
        'CinetPay désactivé: CINETPAY_API_KEY ou CINETPAY_SITE_ID manquant',
      );
    }
  }

  private assertConfigured(): void {
    if (!this.apiKey || !this.siteId) {
      throw new ServiceUnavailableException(
        'CinetPay non configuré sur ce déploiement',
      );
    }
    if (this.configurationError) {
      throw new ServiceUnavailableException(this.configurationError);
    }
  }

  private normalizedBaseUrl(value: string): string {
    return value.trim().replace(/\/+$/, '');
  }

  private resolveConfigurationError(
    isProduction: boolean,
    appBase: string,
    apiBase: string,
  ): string | null {
    if (!isProduction || !this.apiKey || !this.siteId) return null;
    if (!this.isPublicHttpsBase(appBase)) {
      return 'CinetPay production invalide: APP_URL doit être une URL HTTPS publique.';
    }
    if (!this.isPublicHttpsBase(apiBase)) {
      return 'CinetPay production invalide: APP_API_URL doit être une URL HTTPS publique.';
    }
    return null;
  }

  private isPublicHttpsBase(value: string): boolean {
    try {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        !['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)
      );
    } catch {
      return false;
    }
  }

  async initierPaiement(opts: {
    transactionId: string;
    montant: number;
    devise: string;
    description: string;
    nomClient: string;
    emailClient: string;
  }): Promise<CinetPayInitResult> {
    this.assertConfigured();

    const payload = {
      apikey: this.apiKey,
      site_id: this.siteId,
      transaction_id: opts.transactionId,
      amount: opts.montant,
      currency: opts.devise,
      description: opts.description,
      return_url: this.returnUrl,
      notify_url: this.notifyUrl,
      customer_name: opts.nomClient,
      customer_email: opts.emailClient,
      channels: 'MOBILE_MONEY',
      lang: 'fr',
    };

    const { data } = await axios.post<{
      data: { payment_url: string };
      code: string;
      message: string;
    }>(CINETPAY_CHECKOUT_URL, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 15_000,
    });

    if (data.code !== '201') {
      this.logger.error(`CinetPay init error: ${data.message}`);
      throw new Error(`Erreur CinetPay: ${data.message}`);
    }

    return {
      paymentUrl: data.data.payment_url,
      transactionId: opts.transactionId,
    };
  }

  async verifierPaiement(transactionId: string): Promise<CinetPayStatus> {
    this.assertConfigured();

    // L'API CinetPay /v2/payment/check renvoie { code, message, data: { status, ... } } —
    // le statut réel est imbriqué dans data.data.status, pas data.status.
    const { data } = await axios.post<{
      code: string;
      message: string;
      data: { status?: string } & Record<string, unknown>;
    }>(
      CINETPAY_CHECK_URL,
      {
        apikey: this.apiKey,
        site_id: this.siteId,
        transaction_id: transactionId,
      },
      { headers: { 'Content-Type': 'application/json' }, timeout: 15_000 },
    );

    return {
      status: (data.data?.status ?? '').toUpperCase(),
      message: data.message,
      data: data.data ?? {},
    };
  }
}
