import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeFrais = 'INSCRIPTION' | 'MENSUALITE' | 'SORTIE' | 'MATERIEL' | 'CANTINE' | 'AUTRE';
export type StatutFrais = 'IMPAYE' | 'PARTIEL' | 'SOLDE';
export type ModePaiement = 'ESPECES' | 'MOBILE_MONEY' | 'VIREMENT' | 'CHEQUE';

export interface Frais {
  _id: string;
  eleveId: string;
  eleveNom?: string;
  libelle: string;
  type: TypeFrais;
  montantDu: number;
  montantPaye: number;
  statut: StatutFrais;
  anneeScol: string;
  dateEcheance: string | null;
  createdAt: string;
}

export interface Paiement {
  statut?: 'CONFIRME' | 'ANNULE' | 'EN_ATTENTE_VALIDATION';
  _id: string;
  fraisId: string;
  eleveId: string;
  montant: number;
  modePaiement: ModePaiement;
  reference: string | null;
  numeroRecu: string;
  date: string;
}

export interface PaiementHistorique extends Paiement {
  libelle: string;
}

export interface IntegriteRecouvrement {
  fiable: boolean;
  anomaliesDetectees: number;
  verifieLe: string;
}

export interface FiltresRecouvrement {
  sectionId?: string;
  type?: TypeFrais | 'PENALITE';
  statut?: StatutFrais;
  debut?: string;
  fin?: string;
}

export interface DashboardFrais {
  IMPAYE: { count: number; totalDu: number; totalPaye: number };
  PARTIEL: { count: number; totalDu: number; totalPaye: number };
  SOLDE: { count: number; totalDu: number; totalPaye: number };
  totalDu: number;
  totalEncaisse: number;
  tauxRecouvrement: number | null;
  encaissements: { _id: string; nombre: number; montant: number }[];
  totalRecus: number;
  ecartRecus: number;
  anneeScol: string;
  integrite: IntegriteRecouvrement;
  exigible?: {
    au: string;
    du: number;
    paye: number;
    reste: number;
    taux: number | null;
    avances: number;
    sansDate: number;
  };
}

export interface ImpayeFamille {
  eleveId: string;
  eleveNom: string;
  restant: number;
}

export interface EleveFraisOption {
  _id: string;
  prenom: string;
  nom: string;
  sectionId: string | null;
  actif: boolean;
  classe: string | null;
}

@Injectable({ providedIn: 'root' })
export class FraisApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/frais`;

  createFrais(dto: {
    eleveId: string;
    libelle: string;
    type: string;
    montantDu: number;
    anneeScol: string;
    dateEcheance?: string;
  }) {
    return this.http.post<Frais>(this.base, dto);
  }

  listElevesPourFrais() {
    return this.http.get<EleveFraisOption[]>(`${this.base}/eleves`);
  }

  listEcole(anneeScol: string, statut?: string) {
    let params = new HttpParams().set('anneeScol', anneeScol);
    if (statut) params = params.set('statut', statut);
    return this.http.get<Frais[]>(`${this.base}/ecole`, { params });
  }

  listEleve(eleveId: string) {
    return this.http.get<Frais[]>(`${this.base}/eleve/${eleveId}`);
  }

  deleteFrais(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }

  enregistrerPaiement(dto: {
    fraisId: string;
    montant: number;
    modePaiement: string;
    reference?: string;
  }) {
    return this.http.post<Paiement>(`${this.base}/paiement`, dto);
  }

  listPaiements(fraisId: string) {
    return this.http.get<Paiement[]>(`${this.base}/paiement/${fraisId}`);
  }

  listPaiementsEleve(eleveId: string) {
    return this.http.get<PaiementHistorique[]>(`${this.base}/eleve/${eleveId}/paiements`);
  }

  downloadRecu(paiementId: string) {
    return this.http.get(`${this.base}/paiement/${paiementId}/recu`, { responseType: 'blob' });
  }

  verifierIntegrite(anneeScol: string) {
    return this.http.get<unknown[]>(this.base + '/integrite', { params: { anneeScol } });
  }

  getDashboard(anneeScol: string, filtres: FiltresRecouvrement = {}) {
    let params = new HttpParams().set('anneeScol', anneeScol);
    for (const [cle, valeur] of Object.entries(filtres)) {
      if (valeur) params = params.set(cle, valeur);
    }
    return this.http.get<DashboardFrais>(`${this.base}/dashboard`, { params });
  }

  getImpayes(anneeScol: string) {
    return this.http.get<ImpayeFamille[]>(`${this.base}/impayes`, { params: { anneeScol } });
  }

  sendRappels(anneeScol: string) {
    return this.http.post<{ envoyes: number }>(`${this.base}/rappels`, { anneeScol });
  }
}
