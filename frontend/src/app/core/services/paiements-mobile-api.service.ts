import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type StatutCinetpay = 'pending' | 'success' | 'failed' | 'cancelled' | 'expired';

export interface PaiementMobileInitResult {
  paymentUrl: string;
  transactionId: string;
}

export interface PaiementMobileHistorique {
  _id: string;
  eleveId: string;
  parentId: string;
  fraisIds: string[];
  montant: number;
  transactionId: string;
  statut: StatutCinetpay;
  mode: 'sandbox' | 'production';
  providerMessage: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PaiementMobileSettings {
  actif: boolean;
  mode: 'sandbox' | 'production';
  configure: boolean;
  cinetpaySiteId: string | null;
  cinetpayApiKeyApercu: string | null;
}

export interface UpdatePaiementMobileSettings {
  actif?: boolean;
  mode?: 'sandbox' | 'production';
  cinetpayApiKey?: string;
  cinetpaySiteId?: string;
  cinetpaySecretKey?: string;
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

  getSettings() {
    return this.http.get<PaiementMobileSettings>(`${this.base}/settings`);
  }

  updateSettings(patch: UpdatePaiementMobileSettings) {
    return this.http.patch<PaiementMobileSettings>(`${this.base}/settings`, patch);
  }
}
