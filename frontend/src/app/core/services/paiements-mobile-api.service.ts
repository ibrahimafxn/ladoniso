import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type StatutCinetpay = 'pending' | 'success' | 'failed' | 'cancelled' | 'expired';
export type PaiementMobileProvider = 'cinetpay' | 'paystack' | 'paydunya';

export interface PaiementMobileInitResult {
  paymentUrl: string;
  transactionId: string;
  montantEcole: number;
  fraisPaiement: number;
  totalParent: number | null;
  tauxCommission: number;
  fraisSupportesParParents: boolean;
}

export interface PaiementMobileHistorique {
  _id: string;
  eleveId: string;
  parentId: string;
  fraisIds: string[];
  montant: number;
  totalParent: number;
  fraisPaiement: number;
  tauxCommission: number;
  fraisSupportesParParents: boolean;
  transactionId: string;
  statut: StatutCinetpay;
  mode: 'sandbox' | 'production';
  provider: PaiementMobileProvider;
  providerMessage: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PaiementMobileSettings {
  actif: boolean;
  mode: 'sandbox' | 'production';
  provider: PaiementMobileProvider;
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
  paystackSecretKeyApercu: string | null;
  paydunyaMasterKeyApercu: string | null;
  paydunyaSandboxMasterKeyApercu: string | null;
  paydunyaProductionMasterKeyApercu: string | null;
  paydunyaSandboxConfigure: boolean;
  paydunyaProductionConfigure: boolean;
  fraisSupportesParParents: boolean;
  tauxCommissionCinetpay: number;
  tauxCommissionPaystack: number;
  tauxCommissionPaydunya: number;
}

export interface UpdatePaiementMobileSettings {
  actif?: boolean;
  mode?: 'sandbox' | 'production';
  provider?: PaiementMobileProvider;
  fraisSupportesParParents?: boolean;
  tauxCommissionCinetpay?: number;
  tauxCommissionPaystack?: number;
  tauxCommissionPaydunya?: number;
  cinetpayApiKey?: string;
  cinetpaySiteId?: string;
  cinetpaySecretKey?: string;
  paystackSecretKey?: string;
  paystackPublicKey?: string;
  paydunyaMasterKey?: string;
  paydunyaPrivateKey?: string;
  paydunyaToken?: string;
  paydunyaSandboxMasterKey?: string;
  paydunyaSandboxPrivateKey?: string;
  paydunyaSandboxToken?: string;
  paydunyaProductionMasterKey?: string;
  paydunyaProductionPrivateKey?: string;
  paydunyaProductionToken?: string;
}

export interface PaiementMobileTarification {
  fraisSupportesParParents: boolean;
  tauxCommission: number;
  arrondiMultiple: number;
}

@Injectable({ providedIn: 'root' })
export class PaiementsMobileApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/paiements-mobile`;

  initier(dto: { eleveId: string; fraisIds: string[]; telephone: string; emailContact?: string }) {
    return this.http.post<PaiementMobileInitResult>(`${this.base}/initier`, dto);
  }

  verifierRetour(transactionId: string) {
    return this.http.get<{ statut: StatutCinetpay }>(`${this.base}/retour`, {
      params: { transaction_id: transactionId },
    });
  }

  listForParent(parentId: string) {
    return this.http.get<PaiementMobileHistorique[]>(`${this.base}/parent/${parentId}`);
  }

  getTarification() {
    return this.http.get<PaiementMobileTarification>(`${this.base}/tarification`);
  }

  getSettings() {
    return this.http.get<PaiementMobileSettings>(`${this.base}/settings`);
  }

  updateSettings(patch: UpdatePaiementMobileSettings) {
    return this.http.patch<PaiementMobileSettings>(`${this.base}/settings`, patch);
  }
}
