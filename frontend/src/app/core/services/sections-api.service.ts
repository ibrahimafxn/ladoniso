import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/** Niveaux scolaires du système éducatif ivoirien — préscolaire → terminale. */
export type NiveauSection =
  | 'NIDO'
  | 'NIDO+'
  | 'TPS'
  | 'PS'
  | 'MS'
  | 'GS' // Maternelle
  | 'CP'
  | 'CP1'
  | 'CP2'
  | 'CE1'
  | 'CE2'
  | 'CM1'
  | 'CM2' // Primaire
  | '6e'
  | '5e'
  | '4e'
  | '3e' // Collège
  | '2nde'
  | '1ere'
  | 'Tle'; // Lycée

export type CycleScolaire = 'maternelle' | 'primaire' | 'college' | 'lycee';

export const NIVEAU_TO_CYCLE: Record<NiveauSection, CycleScolaire> = {
  NIDO: 'maternelle',
  'NIDO+': 'maternelle',
  TPS: 'maternelle',
  PS: 'maternelle',
  MS: 'maternelle',
  GS: 'maternelle',
  CP: 'primaire',
  CP1: 'primaire',
  CP2: 'primaire',
  CE1: 'primaire',
  CE2: 'primaire',
  CM1: 'primaire',
  CM2: 'primaire',
  '6e': 'college',
  '5e': 'college',
  '4e': 'college',
  '3e': 'college',
  '2nde': 'lycee',
  '1ere': 'lycee',
  Tle: 'lycee',
};

export const NIVEAUX_PAR_CYCLE: Record<CycleScolaire, NiveauSection[]> = {
  maternelle: ['NIDO', 'NIDO+', 'TPS', 'PS', 'MS', 'GS'],
  primaire: ['CP', 'CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
  college: ['6e', '5e', '4e', '3e'],
  lycee: ['2nde', '1ere', 'Tle'],
};

export type SerieLycee =
  | 'A1'
  | 'A2'
  | 'C'
  | 'D'
  | 'E'
  | 'TI'
  | 'TG'
  | 'PRO_COMPTA'
  | 'PRO_COMMERCE'
  | 'PRO_SECRETARIAT'
  | 'PRO_INDUSTRIEL';

export interface PreparationClasses {
  active: string;
  cycles: CycleScolaire[];
  tarifs: Array<{ niveau: string; version: number; inscription: number; reinscription: number }>;
}

export function codeTarif(niveau: NiveauSection) {
  return niveau === 'NIDO+' ? 'NIDO_PLUS' : niveau;
}

export interface Section {
  _id: string;
  ecoleId: string;
  nom: string;
  niveau: NiveauSection;
  serie?: SerieLycee | null;
  enseignantId?: string | null;
  capacite: number;
  anneeScol: string;
  active: boolean;
}

export interface CreateSectionDto {
  ecoleId?: string;
  nom: string;
  niveau: NiveauSection;
  serie?: SerieLycee | null;
  enseignantId?: string;
  capacite: number;
  anneeScol: string;
}

/** Élève actif sans classe — l'angle mort de la rentrée. */
export interface EleveSansClasse {
  _id: string;
  prenom: string;
  nom: string;
  dateNaissance: string | null;
  genre?: string | null;
}

@Injectable({ providedIn: 'root' })
export class SectionsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/sections`;

  preparation() {
    return this.http.get<PreparationClasses>(this.base + '/preparation', { context: sharedRead() });
  }

  classesActives() {
    return this.http.get<Section[]>(this.base, { context: sharedRead() });
  }

  getByEcole(ecoleId: string, anneeScol?: string) {
    const params = new HttpParams().set('ecoleId', ecoleId);
    const scopedParams = anneeScol ? params.set('anneeScol', anneeScol) : params;
    return this.http.get<Section[]>(this.base, { params: scopedParams, context: sharedRead() });
  }

  /**
   * Recrée la structure de classes de l'an dernier pour l'année active.
   *
   * La clôture d'année archive les classes sans rien recréer : sans ce geste,
   * il faut ressaisir toute la structure à la main, et l'oubli d'un cycle
   * entier ne se voit qu'au moment où une classe manque à l'appel.
   */
  reconduire(depuisAnnee?: string) {
    return this.http.post<{
      depuis: string;
      vers: string;
      creees: string[];
      ignorees: string[];
      enseignantsNonRepris: string[];
    }>(`${this.base}/reconduire`, depuisAnnee ? { depuisAnnee } : {});
  }

  /** Élèves actifs qu'aucune classe ne porte pour l'année en cours. */
  elevesSansClasse() {
    return this.http.get<EleveSansClasse[]>(`${this.base}/sans-classe`);
  }

  /**
   * Affecte plusieurs élèves à leur classe.
   *
   * Le verdict est rendu ligne par ligne : un refus — classe pleine, élève
   * inconnu — n'annule pas les affectations valides de la même liste.
   */
  affecterEnLot(affectations: Array<{ eleveId: string; sectionId: string }>) {
    return this.http.post<{
      affectes: number;
      refuses: Array<{ eleveId: string; motif: string }>;
    }>(`${this.base}/affectations`, { affectations });
  }

  create(dto: CreateSectionDto) {
    return this.http.post<Section>(this.base, dto);
  }

  update(id: string, dto: Partial<CreateSectionDto>) {
    return this.http.put<Section>(`${this.base}/${id}`, dto);
  }

  getEleves(id: string) {
    return this.http.get<{ _id: string; prenom: string; nom: string; genre: string }[]>(
      `${this.base}/${id}/eleves`,
    );
  }

  remove(id: string) {
    return this.http.delete(`${this.base}/${id}`);
  }
}
