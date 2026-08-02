import { HttpException, Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance } from 'axios';
import { createHash, timingSafeEqual } from 'crypto';
import * as https from 'https';
import type {
  PaiementMobileMode,
  PaydunyaCredentials,
} from './paiement-mobile-settings.service';

export interface PaydunyaInitParams {
  transactionId: string;
  amount: number;
  description: string;
  storeName: string;
  store?: PaydunyaStoreBranding;
  customer: {
    name: string;
    email?: string;
    phone: string;
  };
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
}

export interface PaydunyaStoreBranding {
  tagline?: string | null;
  phone?: string | null;
  postalAddress?: string | null;
  websiteUrl?: string | null;
  logoUrl?: string | null;
}

interface PaydunyaStorePayload {
  name: string;
  tagline?: string;
  phone_number?: string;
  postal_address?: string;
  website_url?: string;
  logo_url?: string;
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
 * Adapter HTTP PayDunya. Couvre Orange Money, MTN, Moov, Wave et cartes via
 * la page de paiement hébergée PayDunya (Checkout Invoice), sur le même
 * principe redirect-based que CinetpayService/PaystackService.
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
    mode: PaiementMobileMode,
  ): Promise<PaydunyaInitResult> {
    const totalAmount = Math.round(p.amount);
    const description = p.description.slice(0, 255);
    const body = {
      invoice: {
        items: {
          frais_scolaires: {
            name: 'Frais scolaires DONISO',
            quantity: 1,
            unit_price: totalAmount,
            total_price: totalAmount,
            description,
          },
        },
        total_amount: totalAmount,
        description,
      },
      store: this.buildStore(p.storeName, p.store),
      actions: {
        return_url: p.returnUrl,
        cancel_url: p.cancelUrl,
        callback_url: p.notifyUrl,
      },
      custom_data: {
        transactionId: p.transactionId,
        app: 'DONISO',
        customerPhone: p.customer.phone,
        customerName: p.customer.name,
        ...(p.customer.email ? { customerEmail: p.customer.email } : {}),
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
        this.logger.warn(
          `PayDunya init KO: ${json.response_code} ${json.response_text}`,
        );
        throw new HttpException(
          `Échec initiation PayDunya : ${json.response_text ?? 'erreur inconnue'}`,
          502,
        );
      }

      return { token: json.token, paymentUrl: json.response_text };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw this.wrapTransportError(error, url, 'initiation');
    }
  }

  /** Vérifie l'état réel d'une facture (source de vérité côté PayDunya). */
  async verifierTransaction(
    token: string,
    credentials: PaydunyaCredentials,
    mode: PaiementMobileMode,
  ): Promise<PaydunyaCheckResult> {
    const url = `${this.baseUrl(mode)}/checkout-invoice/confirm/${encodeURIComponent(token)}`;
    try {
      const { data: json } = await this.axiosInstance.get<{
        response_code?: string;
        response_text?: string;
        status?: string;
        invoice?: { total_amount?: number | string };
      }>(url, { headers: this.headers(credentials) });

      if (json.response_code !== '00' || !json.status) {
        throw new HttpException(
          `Vérification PayDunya échouée : ${json.response_text ?? 'no data'}`,
          502,
        );
      }

      return {
        status: json.status as PaydunyaStatut,
        amount: Number(json.invoice?.total_amount ?? 0),
        message: json.response_text ?? '',
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw this.wrapTransportError(error, url, 'vérification');
    }
  }

  /**
   * Distingue une vraie panne réseau/DNS d'une réponse d'erreur PayDunya
   * (401/400/5xx...) : dans ce dernier cas axios lève aussi, mais
   * `error.response` porte la VRAIE cause (ex. identifiants invalides) —
   * la confondre avec "pas de réseau" masquait ce genre d'erreur de config
   * derrière un message qui pousse à vérifier la connexion Internet.
   */
  private wrapTransportError(
    error: unknown,
    url: string,
    etape: 'initiation' | 'vérification',
  ): HttpException {
    if (axios.isAxiosError(error) && error.response) {
      const { status, data } = error.response;
      const detail =
        (data && typeof data === 'object' && 'response_text' in data
          ? String((data as { response_text?: unknown }).response_text)
          : undefined) ?? JSON.stringify(data);
      this.logger.error(
        `PayDunya a répondu en erreur (étape : ${etape}, ${url}) : HTTP ${status} — ${detail}`,
      );
      return new HttpException(
        `PayDunya a refusé la requête (HTTP ${status}) : ${detail}`,
        502,
      );
    }

    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `PayDunya injoignable (étape : ${etape}, ${url}) : ${message}`,
    );
    return new HttpException(
      `Impossible de joindre PayDunya pour le moment. Vérifiez la connexion Internet/DNS du serveur (${message}).`,
      502,
    );
  }

  /** Vérifie le hash IPN PayDunya : SHA-512 de la Master Key du mode utilisé. */
  verifierSignatureIpn(
    hashRecu: unknown,
    credentials: PaydunyaCredentials,
  ): boolean {
    if (typeof hashRecu !== 'string' || !hashRecu.trim()) return false;
    const attendu = createHash('sha512')
      .update(credentials.masterKey)
      .digest('hex');
    return this.safeCompare(hashRecu.trim().toLowerCase(), attendu);
  }

  private headers(credentials: PaydunyaCredentials): Record<string, string> {
    return {
      'PAYDUNYA-MASTER-KEY': credentials.masterKey,
      'PAYDUNYA-PRIVATE-KEY': credentials.privateKey,
      'PAYDUNYA-TOKEN': credentials.token,
      'Content-Type': 'application/json',
    };
  }

  private baseUrl(mode: PaiementMobileMode): string {
    return mode === 'sandbox'
      ? 'https://app.paydunya.com/sandbox-api/v1'
      : 'https://app.paydunya.com/api/v1';
  }

  private buildStore(
    storeName: string,
    branding?: PaydunyaStoreBranding,
  ): PaydunyaStorePayload {
    const store: PaydunyaStorePayload = {
      name: this.cleanText(storeName, 80) ?? 'Doniso',
    };

    const tagline = this.cleanText(branding?.tagline, 160);
    const phone = this.cleanText(branding?.phone, 30);
    const postalAddress = this.cleanText(branding?.postalAddress, 160);
    const websiteUrl = this.cleanUrl(branding?.websiteUrl);
    const logoUrl = this.cleanUrl(branding?.logoUrl);

    if (tagline) store.tagline = tagline;
    if (phone) store.phone_number = phone;
    if (postalAddress) store.postal_address = postalAddress;
    if (websiteUrl) store.website_url = websiteUrl;
    if (logoUrl) store.logo_url = logoUrl;

    return store;
  }

  private cleanText(value: unknown, maxLength: number): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, maxLength) : null;
  }

  private cleanUrl(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;

    try {
      const url = new URL(trimmed);
      return url.protocol === 'https:' || url.protocol === 'http:'
        ? url.toString()
        : null;
    } catch {
      return null;
    }
  }

  private safeCompare(recu: string, attendu: string): boolean {
    const recuBuffer = Buffer.from(recu);
    const attenduBuffer = Buffer.from(attendu);
    return (
      recuBuffer.length === attenduBuffer.length &&
      timingSafeEqual(recuBuffer, attenduBuffer)
    );
  }
}
