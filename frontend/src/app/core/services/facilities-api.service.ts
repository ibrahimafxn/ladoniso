import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export type TypeLocal =
  | 'salle_classe'
  | 'bureau'
  | 'cantine'
  | 'infirmerie'
  | 'salle_repos'
  | 'bloc_sanitaire'
  | 'cour'
  | 'bibliotheque'
  | 'salle_sport'
  | 'autre';

export type SousTypeLocal = 'dur' | 'semi_dur' | 'prefabrique';
export type UsageLocal = 'pedagogique' | 'administratif' | 'sanitaire' | 'autre';
export type EtatLocal = 'bon' | 'acceptable' | 'degrade';
export type NiveauUrgenceInfrastructure = 'normal' | 'a_surveiller' | 'urgent' | 'critique';

export interface EquipementLocal {
  nom: string;
  quantite: number;
  etat: EtatLocal;
}

export interface Facility {
  aCompleter?: boolean;
  classeCle?: string | null;
  _id: string;
  ecoleId: string;
  nom: string;
  type: TypeLocal;
  sousType?: SousTypeLocal;
  usage?: UsageLocal;
  superficie: number | null;
  capacite: number | null;
  etat: EtatLocal;
  equipements: string[];
  equipementsDetails?: EquipementLocal[];
  site: string | null;
  commentaires: string | null;
  besoinUrgent?: boolean;
  niveauUrgence?: NiveauUrgenceInfrastructure;
  photosJustificatives?: string[];
  actif: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateFacilityPayload {
  nom: string;
  type: TypeLocal;
  sousType?: SousTypeLocal;
  usage?: UsageLocal;
  superficie?: number | null;
  capacite?: number | null;
  etat?: EtatLocal;
  equipements?: string[];
  equipementsDetails?: EquipementLocal[];
  site?: string | null;
  commentaires?: string | null;
  besoinUrgent?: boolean;
  niveauUrgence?: NiveauUrgenceInfrastructure;
  photosJustificatives?: string[];
}

@Injectable({ providedIn: 'root' })
export class FacilitiesApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/facilities`;

  list() {
    return this.http.get<Facility[]>(this.base);
  }

  create(dto: CreateFacilityPayload) {
    return this.http.post<Facility>(this.base, dto);
  }

  update(id: string, dto: Partial<CreateFacilityPayload>) {
    return this.http.patch<Facility>(`${this.base}/${id}`, dto);
  }

  remove(id: string) {
    return this.http.delete<void>(`${this.base}/${id}`);
  }
}
