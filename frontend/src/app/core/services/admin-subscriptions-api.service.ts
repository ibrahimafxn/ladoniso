import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type PlanAbonnement = 'standard' | 'premium';
export type StatutAbonnement = 'pending' | 'active' | 'expired' | 'cancelled';

export interface AdminSubscriptionRow {
  ecoleId: string;
  nom: string;
  ville: string;
  statutEcole: string;
  abonnement: {
    plan: PlanAbonnement;
    statut: StatutAbonnement;
    montant: number;
    dateDebut: string | null;
    dateFin: string | null;
  } | null;
}

export interface AdminSubscriptionsOverview {
  stats: {
    totalEcoles: number;
    abonnementsActifs: number;
    sansAbonnement: number;
    expirentSousSeptJours: number;
    mrrEstime: number;
    revenuNormalise30Jours?: number;
    encaissementsConfirmes?: number;
    generatedAt?: string;
    definition?: string;
    parPlan: { standard: number; premium: number };
  };
  ecoles: AdminSubscriptionRow[];
}

export interface GrantSubscriptionPayload {
  plan: PlanAbonnement;
  dureeJours: number;
  montant?: number;
}

@Injectable({ providedIn: 'root' })
export class AdminSubscriptionsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin/subscriptions`;

  getOverview() {
    return this.http.get<AdminSubscriptionsOverview>(this.base);
  }

  grant(ecoleId: string, payload: GrantSubscriptionPayload) {
    return this.http.post(`${this.base}/ecoles/${ecoleId}/accorder`, payload);
  }

  cancel(ecoleId: string) {
    return this.http.post(`${this.base}/ecoles/${ecoleId}/annuler`, {});
  }
}
