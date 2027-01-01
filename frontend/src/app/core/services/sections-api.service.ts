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
  | 'Tle' // Lycée
  | 'ML_PRESC_PS'
  | 'ML_PRESC_MS'
  | 'ML_PRESC_GS'
  | 'ML_FOND1_1A'
  | 'ML_FOND1_2A'
  | 'ML_FOND1_3A'
  | 'ML_FOND1_4A'
  | 'ML_FOND1_5A'
  | 'ML_FOND1_6A'
  | 'ML_FOND2_7A'
  | 'ML_FOND2_8A'
  | 'ML_FOND2_9A'
  | 'ML_LYCEE_10'
  | 'ML_LYCEE_11'
  | 'ML_LYCEE_12'
  | 'ML_TECH_STI'
  | 'ML_TECH_STG_TE'
  | '1re année'
  | '2e année'
  | '3e année'
  | '4e année'
  | '5e année'
  | '6e année'
  | '7e année'
  | '8e année'
  | '9e année'
  | '10e année'
  | '11e année'
  | '12e année';

export type CycleScolaire = 'maternelle' | 'primaire' | 'college' | 'lycee';

export const NIVEAUX_PAR_CYCLE: Record<CycleScolaire, NiveauSection[]> = {
  maternelle: ['NIDO', 'NIDO+', 'TPS', 'PS', 'MS', 'GS'],
  primaire: ['CP', 'CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
  college: ['6e', '5e', '4e', '3e'],
  lycee: ['2nde', '1ere', 'Tle'],
};

const cyclesOrdonnes = Object.keys(NIVEAUX_PAR_CYCLE) as CycleScolaire[];

export const NIVEAU_TO_CYCLE = Object.fromEntries(
  cyclesOrdonnes.flatMap(cycle => NIVEAUX_PAR_CYCLE[cycle].map(niveau => [niveau, cycle])),
) as Record<NiveauSection, CycleScolaire>;

Object.assign(NIVEAU_TO_CYCLE, {
  ML_PRESC_PS: 'maternelle',
  ML_PRESC_MS: 'maternelle',
  ML_PRESC_GS: 'maternelle',
  ML_FOND1_1A: 'primaire',
  ML_FOND1_2A: 'primaire',
  ML_FOND1_3A: 'primaire',
  ML_FOND1_4A: 'primaire',
  ML_FOND1_5A: 'primaire',
  ML_FOND1_6A: 'primaire',
  ML_FOND2_7A: 'college',
  ML_FOND2_8A: 'college',
  ML_FOND2_9A: 'college',
  ML_LYCEE_10: 'lycee',
  ML_LYCEE_11: 'lycee',
  ML_LYCEE_12: 'lycee',
  ML_TECH_STI: 'lycee',
  ML_TECH_STG_TE: 'lycee',
  '1re année': 'primaire',
  '2e année': 'primaire',
  '3e année': 'primaire',
  '4e année': 'primaire',
  '5e année': 'primaire',
  '6e année': 'primaire',
  '7e année': 'college',
  '8e année': 'college',
  '9e année': 'college',
  '10e année': 'lycee',
  '11e année': 'lycee',
  '12e année': 'lycee',
});

/** Même ordre pédagogique, quels que soient l'ordre de saisie et le profil de l'école. */
export function groupesNiveaux(
  cycles: readonly CycleScolaire[],
  inclure: (niveau: NiveauSection) => boolean,
) {
  return cyclesOrdonnes
    .filter(cycle => cycles.includes(cycle))
    .map(cycle => ({ cycle, niveaux: NIVEAUX_PAR_CYCLE[cycle].filter(inclure) }))
    .filter(groupe => groupe.niveaux.length > 0);
}

export const SERIES_LYCEE = [
  'A1', 'A2', 'C', 'D', 'E', 'TI', 'TG',
  'PRO_COMPTA', 'PRO_COMMERCE', 'PRO_SECRETARIAT', 'PRO_INDUSTRIEL',
] as const;
export type SerieLycee = (typeof SERIES_LYCEE)[number];

export function accepteSerie(niveau: string): boolean {
  return niveau === '1ere' || niveau === 'Tle';
}

export function libelleSerie(serie: SerieLycee): string {
  return serie.replace('PRO_', 'Pro · ');
}

export interface PreparationClasses {
  niveauxProposes?: string[];
  anneeSource?: string | null;
  active: string;
  cycles: CycleScolaire[];
  tarifs: Array<{ niveau: string; version: number; inscription: number; reinscription: number }>;
}

export function niveauDansCycles(code: NiveauSection | 'NIDO_PLUS', cycles?: readonly string[]) {
  return !cycles || cycles.includes(NIVEAU_TO_CYCLE[code === 'NIDO_PLUS' ? 'NIDO+' : code]);
}

export function codeTarif(niveau: NiveauSection) {
  return niveau === 'NIDO+' ? 'NIDO_PLUS' : niveau;
}

export interface Section {
  localId?: string | null;
  localACompleter?: boolean;
  sourceDemo?: string | null;
  isSynthetic?: boolean;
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

  rentree(annee: string) {
    return this.http.post<{
      depuis: string; anneeScol: string; promus: number; admissions: number;
      creees: string[]; aVerifier: number; dossiersBloques: number;
    }>(`${environment.apiUrl}/dossiers/rentree/${annee}`, {});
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
      horsCursus?: string[];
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

  completerLocaux() {
    return this.http.post<{ rattachees: number }>(`${this.base}/completer-locaux`, {});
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
