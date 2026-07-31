import { HttpException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { createHmac } from 'crypto';
import { PaystackCredentials } from './paiement-mobile-settings.service';

export interface PaystackInitParams {
  email: string;
  amount: number; // En centimes ou unité de base ? Paystack utilise la plus petite unité (ex: 10000 pour 100 XOF)
  reference: string;
  callback_url: string;
  metadata: Record<string, any>;
  currency: 'XOF' | 'NGN' | 'GHS' | 'USD' | 'ZAR';
}

export interface PaystackInitResult {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerifyResult {
  status: 'success' | 'failed' | 'abandoned' | 'pending';
  amount: number;
  currency: string;
  reference: string;
  gateway_response: string;
  channel: string;
}

@Injectable()
export class PaystackService {
  private readonly logger = new Logger(PaystackService.name);
  private readonly axiosInstance: AxiosInstance;

  constructor() {
    this.axiosInstance = axios.create({
      baseURL: 'https://api.paystack.co',
      timeout: 15000,
    });
  }

  /** Initialise une transaction Paystack et renvoie l'URL de paiement. */
  async initierTransaction(
    p: PaystackInitParams,
    credentials: PaystackCredentials,
  ): Promise<PaystackInitResult> {
    try {
      const { data: res } = await this.axiosInstance.post<{
        status: boolean;
        message: string;
        data: {
          authorization_url: string;
          access_code: string;
          reference: string;
        };
      }>(
        '/transaction/initialize',
        {
          email: p.email,
          amount: p.amount,
          currency: p.currency,
          reference: p.reference,
          callback_url: p.callback_url,
          metadata: p.metadata,
          channels: ['mobile_money', 'card'],
        },
        {
          headers: {
            Authorization: `Bearer ${credentials.secretKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      if (!res.status) {
        throw new Error(res.message);
      }

      return res.data;
    } catch (error) {
      const message = error.response?.data?.message ?? error.message;
      this.logger.error(`Paystack init KO: ${message}`);
      throw new HttpException(
        `Échec initiation Paystack : ${message}`,
        error.response?.status ?? 502,
      );
    }
  }

  /** Vérifie l'état d'une transaction Paystack. */
  async verifierTransaction(
    reference: string,
    credentials: PaystackCredentials,
  ): Promise<PaystackVerifyResult> {
    try {
      const { data: res } = await this.axiosInstance.get<{
        status: boolean;
        message: string;
        data: {
          status: string;
          amount: number;
          currency: string;
          reference: string;
          gateway_response: string;
          channel: string;
        };
      }>(`/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: {
          Authorization: `Bearer ${credentials.secretKey}`,
        },
      });

      if (!res.status) {
        throw new Error(res.message);
      }

      return {
        status: res.data.status as PaystackVerifyResult['status'],
        amount: res.data.amount,
        currency: res.data.currency,
        reference: res.data.reference,
        gateway_response: res.data.gateway_response,
        channel: res.data.channel,
      };
    } catch (error) {
      const message = error.response?.data?.message ?? error.message;
      this.logger.error(`Paystack verify KO: ${message}`);
      throw new HttpException(
        `Échec vérification Paystack : ${message}`,
        error.response?.status ?? 502,
      );
    }
  }

  /** Vérifie la signature du Webhook Paystack. */
  verifierSignature(
    payload: string,
    signature: string,
    secretKey: string,
  ): boolean {
    const hash = createHmac('sha512', secretKey).update(payload).digest('hex');
    return hash === signature;
  }
}
