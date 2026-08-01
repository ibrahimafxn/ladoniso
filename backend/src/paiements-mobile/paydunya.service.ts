import { HttpException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import * as https from 'https';
import type { PaydunyaCredentials } from './paiement-mobile-settings.service';

export interface PaydunyaInitParams {
  transactionId: string;
  amount: number;
  description: string;
  storeName: string;
  customer: {
    name: string;
    email?: string;
    phone: string;
  };
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
}

export interface PaydunyaInitResult {
  token: string;
  paymentUrl: string;
}

export type PaydunyaStatut = 'completed' | 'pending' | 'cancelled' | 'failed';

export interface PaydunyaCheckResult {
  status: PaydunyaStatut;
  amount: number;
  message: string;
}

/**
 * Adapter HTTP PayDunya. Couvre Orange Money Mali, Moov Money Mali et les
 * cartes bancaires via une page de paiement hébergée (Checkout Invoice),
 * sur le même principe redirect-based que CinetpayService/PaystackService.
 *
 * Contrat vérifié directement dans le SDK Node officiel PayDunya
 * (github.com/paydunyadev/paydunya-node-master/lib/{index,invoice,checkout-invoice}.js)
 * — la documentation web (developers.paydunya.com) bloquait les requêtes
 * automatisées au moment de l'implémentation.
 */
@Injectable()
export class PaydunyaService {
  private readonly logger = new Logger(PaydunyaService.name);
  private readonly axiosInstance: AxiosInstance;

  constructor() {
    this.axiosInstance = axios.create({
      httpsAgent: new https.Agent({ family: 4 }),
      timeout: 15000,
    });
  }

  /** Crée une facture PayDunya (Checkout Invoice) et renvoie l'URL de paiement hébergée. */
  async initierTransaction(
    p: PaydunyaInitParams,
    credentials: PaydunyaCredentials,
    mode: 'sandbox' | 'production',
  ): Promise<PaydunyaInitResult> {
    const body = {
      invoice: {
        total_amount: p.amount,
        description: p.description.slice(0, 255),
      },
      store: {
        name: p.storeName,
        return_url: p.returnUrl,
        cancel_url: p.cancelUrl,
        callback_url: p.notifyUrl,
      },
      actions: {
        return_url: p.returnUrl,
        cancel_url: p.cancelUrl,
        callback_url: p.notifyUrl,
      },
      custom_data: {
        transactionId: p.transactionId,
      },
    };

    const url = `${this.baseUrl(mode)}/checkout-invoice/create`;
    try {
      const { data: json } = await this.axiosInstance.post<{
        response_code?: string;
        response_text?: string;
        token?: string;
      }>(url, body, { headers: this.headers(credentials) });

      if (json.response_code !== '00' || !json.response_text || !json.token) {
        this.logger.warn(`PayDunya init KO: ${json.response_code} ${json.response_text}`);
        throw new HttpException(
          `Échec initiation PayDunya : ${json.response_text ?? 'erreur inconnue'}`,
          502,
        );
      }

      return { token: json.token, paymentUrl: json.response_text };
    } catch (error) {
      if (error instanceof HttpException) throw error;

      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`PayDunya réseau indisponible (${url}): ${message}`);
      throw new HttpException(
        `Impossible de joindre PayDunya pour le moment. Vérifiez la connexion Internet/DNS du serveur (${message}).`,
        502,
      );
    }
  }

  /** Vérifie l'état réel d'une facture (source de vérité côté PayDunya). */
  async verifierTransaction(
    token: string,
    credentials: PaydunyaCredentials,
    mode: 'sandbox' | 'production',
  ): Promise<PaydunyaCheckResult> {
    const url = `${this.baseUrl(mode)}/checkout-invoice/confirm/${encodeURIComponent(token)}`;
    try {
      const { data: json } = await this.axiosInstance.get<{
        response_code?: string;
        response_text?: string;
        status?: string;
        invoice?: { total_amount?: number };
      }>(url, { headers: this.headers(credentials) });

      if (json.response_code !== '00' || !json.status) {
        throw new HttpException(
          `Vérification PayDunya échouée : ${json.response_text ?? 'no data'}`,
          502,
        );
      }

      return {
        status: json.status as PaydunyaStatut,
        amount: json.invoice?.total_amount ?? 0,
        message: json.response_text ?? '',
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`PayDunya vérification réseau KO (${url}): ${message}`);
      throw new HttpException(
        `Vérification PayDunya échouée (réseau) : ${message}`,
        502,
      );
    }
  }

  private headers(credentials: PaydunyaCredentials): Record<string, string> {
    return {
      'PAYDUNYA-MASTER-KEY': credentials.masterKey,
      'PAYDUNYA-PRIVATE-KEY': credentials.privateKey,
      'PAYDUNYA-TOKEN': credentials.token,
      'Content-Type': 'application/json',
    };
  }

  private baseUrl(mode: 'sandbox' | 'production'): string {
    return mode === 'sandbox'
      ? 'https://app.paydunya.com/sandbox-api/v1'
      : 'https://app.paydunya.com/api/v1';
  }
}
