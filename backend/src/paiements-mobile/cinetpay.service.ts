import { HttpException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import * as https from 'https';
import { createHmac } from 'crypto';
import type { CinetpayCredentials } from './paiement-mobile-settings.service';

export interface CinetpayInitParams {
  transactionId: string;
  amount: number;
  currency: 'XOF' | 'XAF' | 'CDF' | 'GNF';
  description: string;
  customer: {
    name: string;
    surname: string;
    email?: string;
    phone: string;
    address?: string;
    city?: string;
    country?: string; // ISO Code (CI, ML, etc.)
  };
  returnUrl: string;
  notifyUrl: string;
}

export interface CinetpayInitResult {
  paymentToken: string;
  paymentUrl: string;
}

export interface CinetpayCheckResult {
  status:
    | 'ACCEPTED'
    | 'PENDING'
    | 'REFUSED'
    | 'CANCELLED'
    | 'WAITING_CUSTOMER_PAYMENT';
  code: string;
  message: string;
  amount: number;
  currency: string;
  operatorId?: string;
  paymentMethod?: string;
}

const DEFAULT_CHECKOUT_API_BASE_URL = 'https://api-checkout.cinetpay.com';

/**
 * Adapter HTTP CinetPay. Couvre les opérateurs Mobile Money de la zone
 * UEMOA (Orange Money, MTN Money, Wave, Moov...) via une API unique.
 *
 * Multi-tenant : chaque appel reçoit les identifiants CinetPay propres à
 * l'établissement appelant (cf. `PaiementMobileSettingsService`) — l'argent
 * encaissé va directement sur le compte marchand de l'école, jamais sur un
 * compte partagé de la plateforme.
 *
 * Documentation officielle CinetPay V2 (vérifiée 2024-2025). En sandbox
 * la clé/site_id sont fournis par le dashboard test CinetPay.
 */
@Injectable()
export class CinetpayService {
  private readonly logger = new Logger(CinetpayService.name);
  private readonly axiosInstance: AxiosInstance;

  constructor(@Optional() private readonly config?: ConfigService) {
    // Configuration d'axios pour forcer l'IPv4 (famille: 4)
    // Cela évite les erreurs ENOTFOUND sur Render dues à l'IPv6.
    this.axiosInstance = axios.create({
      httpsAgent: new https.Agent({ family: 4 }),
      timeout: 15000,
    });
  }

  /** Initialise une transaction CinetPay et renvoie l'URL de redirection. */
  async initierTransaction(
    p: CinetpayInitParams,
    credentials: CinetpayCredentials,
  ): Promise<CinetpayInitResult> {
    const body = {
      apikey: credentials.apiKey,
      site_id: credentials.siteId,
      transaction_id: p.transactionId,
      amount: p.amount,
      currency: p.currency,
      description: p.description.slice(0, 130),
      customer_name: p.customer.name,
      customer_surname: p.customer.surname,
      customer_email: p.customer.email ?? '',
      customer_phone_number: p.customer.phone,
      customer_address: p.customer.address ?? '',
      customer_city: p.customer.city ?? '',
      customer_country: p.customer.country ?? 'CI',
      customer_state: p.customer.country ?? 'CI',
      customer_zip_code: '00225',
      return_url: p.returnUrl,
      notify_url: p.notifyUrl,
      channels: 'MOBILE_MONEY',
      lang: 'FR',
    };

    const url = this.endpoint('/v2/payment');
    try {
      const { data: json } = await this.axiosInstance.post<{
        code?: string;
        message?: string;
        description?: string;
        data?: { payment_token?: string; payment_url?: string };
      }>(url, body, {
        headers: { 'Content-Type': 'application/json' },
      });

      if (json.code !== '201' || !json.data?.payment_url) {
        this.logger.warn(
          `CinetPay init KO: ${json.code} ${json.message} ${json.description}`,
        );
        throw new HttpException(
          `Échec initiation CinetPay : ${json.message ?? json.description ?? 'erreur inconnue'}`,
          502,
        );
      }

      return {
        paymentToken: json.data.payment_token ?? '',
        paymentUrl: json.data.payment_url,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;

      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`CinetPay réseau indisponible (${url}): ${message}`);
      throw new HttpException(
        `Impossible de joindre CinetPay pour le moment. Vérifiez la connexion Internet/DNS du serveur (${message}).`,
        502,
      );
    }
  }

  /** Vérifie l'état réel d'une transaction (source de vérité côté CinetPay). */
  async verifierTransaction(
    transactionId: string,
    credentials: CinetpayCredentials,
  ): Promise<CinetpayCheckResult> {
    const url = this.endpoint('/v2/payment/check');
    try {
      const { data: json } = await this.axiosInstance.post<{
        code?: string;
        message?: string;
        data?: {
          amount?: number;
          currency?: string;
          status?: string;
          operator_id?: string;
          payment_method?: string;
        };
      }>(
        url,
        {
          apikey: credentials.apiKey,
          site_id: credentials.siteId,
          transaction_id: transactionId,
        },
        {
          headers: { 'Content-Type': 'application/json' },
        },
      );

      if (!json.data) {
        throw new HttpException(
          `Vérification CinetPay échouée : ${json.message ?? 'no data'}`,
          502,
        );
      }

      const status = (
        json.data.status ?? ''
      ).toUpperCase() as CinetpayCheckResult['status'];
      return {
        status,
        code: json.code ?? '',
        message: json.message ?? '',
        amount: json.data.amount ?? 0,
        currency: json.data.currency ?? 'XOF',
        operatorId: json.data.operator_id,
        paymentMethod: json.data.payment_method,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`CinetPay vérification réseau KO (${url}): ${message}`);
      throw new HttpException(
        `Vérification CinetPay échouée (réseau) : ${message}`,
        502,
      );
    }
  }

  /**
   * Vérifie la signature HMAC d'un IPN CinetPay.
   * CinetPay envoie un header `x-token` qui est le HMAC SHA-256 du payload
   * concaténé selon une convention documentée. `secretKey` provient des
   * identifiants CinetPay de l'école propriétaire de la transaction.
   */
  verifierSignatureIpn(
    payload: Record<string, string | number>,
    signature: string | undefined,
    secretKey: string | null,
  ): boolean {
    if (!signature || !secretKey) return false;

    // Convention CinetPay : concaténation des champs dans un ordre fixe.
    // Champs typiques de l'IPN.
    const fields = [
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
    ];
    const concat = fields.map((f) => String(payload[f] ?? '')).join('');
    const computed = createHmac('sha256', secretKey)
      .update(concat)
      .digest('hex');
    return signature.toLowerCase() === computed.toLowerCase();
  }

  private endpoint(path: string): string {
    const baseUrl =
      this.config?.get<string>('CINETPAY_CHECKOUT_API_BASE_URL')?.trim() ??
      DEFAULT_CHECKOUT_API_BASE_URL;
    return `${baseUrl.replace(/\/+$/, '')}${path}`;
  }
}
