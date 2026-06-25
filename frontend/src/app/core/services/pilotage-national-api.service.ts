import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import type { CycleScolaire } from './sections-api.service';

// ── Types renvoyés par le backend ───────────────────────────────────────────
export interface CouvertureNationale {
  totalEcoles: number;
  /**
   * Compteurs par statut (active/trial/suspended). Volontairement
   * `number | undefined` car le backend ne renvoie que les statuts
   * effectivement présents — une clé absente est undefined.
   */
  parStatut: Record<string, number | undefined>;
  parType: Array<{ type: string; count: number }>;
  parRegion: Array<{ region: string; count: number }>;
  adoption: Array<{ mois: string; count: number }>;
}

export interface DemographieNationale {
  totalEleves: number;
  totalGarcons: number;
  totalFilles: number;
  tauxFilles: number;
  totalEnseignants: number;
  /** Enseignants rattachés à une école (= somme des effectifs par DRENA). */
  enseignantsRattaches: number;
  /** Enseignants sans école de rattachement (comptés au national, pas au régional). */
  enseignantsNonRattaches: number;
  ratioGlobal: number | null;
  parCycle: Array<{ cycle: CycleScolaire; nbEleves: number }>;
  /** Ratio élèves / enseignant titulaire par cycle (null si aucun titulaire connu). */
  ratioParCycle: Array<{ cycle: CycleScolaire; ratio: number | null }>;
}

export interface ResultatsNationaux {
  anneeScol: string;
  parMatiere: Array<{ matiere: string; moyenne: number; nbNotes: number }>;
  distribution: Array<{ mention: string; count: number }>;
  topEcoles: Array<{
    ecoleId: string;
    nom: string;
    ville: string;
    region: string;
    moyenne: number;
    nbNotes: number;
  }>;
}

export interface FinancierNational {
  anneeScol: string;
  totalDu: number;
  totalEncaisse: number;
  tauxRecouvrement: number;
  parStatut: Array<{ statut: string; count: number; totalDu: number; totalPaye: number }>;
  parMode: Array<{ mode: string; count: number; total: number }>;
  volumeMobileMoney: Array<{ mois: string; total: number; nbTransactions: number }>;
}

export interface SyntheseNationale {
  couverture: CouvertureNationale;
  demographie: DemographieNationale;
  resultats: ResultatsNationaux;
  financier: FinancierNational;
}

// ── Carte scolaire ──────────────────────────────────────────────────────────
export type AlerteCarte =
  | 'SUREFFECTIF'
  | 'PERFORMANCE_FAIBLE'
  | 'RECOUVREMENT_FAIBLE'
  | 'PARITE_FAIBLE'
  | 'DESERT_SCOLAIRE';

export interface RegionCarte {
  region: string;
  nbEcoles: number;
  types: string[];
  nbEleves: number;
  nbFilles: number;
  tauxFilles: number | null;
  nbEnseignants: number;
  ratioElevesEnseignant: number | null;
  moyenneAcademique: number | null;
  tauxRecouvrement: number | null;
  alertes: AlerteCarte[];
}

export interface CarteScolaire {
  anneeScol: string;
  regions: RegionCarte[];
  totaux: {
    nbEcoles: number;
    nbEleves: number;
    nbEnseignants: number;
    nbAlertes: number;
  };
}

export interface CartographieEcole {
  ecoleId: string;
  nom: string;
  ville: string;
  regionDrena: string | null;
  codeIepp: string | null;
  typeEtablissement: string;
  statut: string;
  localisation: {
    latitude: number | null;
    longitude: number | null;
    statut: 'non_renseignee' | 'a_verifier' | 'a_valider' | 'validee';
    source: string | null;
  };
  indicateurs: {
    nbEleves: number;
    nbEnseignants: number;
    ratioElevesEnseignant: number | null;
    totalLocaux: number;
    locauxDegrades: number;
    besoinsUrgents: number;
    capaciteClasses: number;
  };
  alertes: string[];
}

export interface CartographieEcoles {
  generatedAt: string;
  ecoles: CartographieEcole[];
  totaux: { ecoles: number; geolocalisees: number; alertes: number };
}

// ── Fond cartographique administratif embarqué ─────────────────────────────
export type GeoJsonPosition = [number, number];

export type AdministrativeGeometry =
  | { type: 'Polygon'; coordinates: GeoJsonPosition[][] }
  | { type: 'MultiPolygon'; coordinates: GeoJsonPosition[][][] };

export interface AdministrativeRegionFeature {
  type: 'Feature';
  properties: {
    shapeName: string;
    shapeID: string;
    shapeType: 'ADM2';
  };
  geometry: AdministrativeGeometry;
}

export interface AdministrativeRegionsGeoJson {
  type: 'FeatureCollection';
  features: AdministrativeRegionFeature[];
}

// ── Inclusion & vulnérabilité ───────────────────────────────────────────────
export interface InclusionNationale {
  totalEleves: number;
  handicap: {
    total: number;
    taux: number;
    parType: Array<{ type: string; count: number }>;
    amenagementRequis: number;
  };
  orphelins: { partiel: number; total: number; taux: number };
  deplacement: { deplacesInternes: number; refugies: number; taux: number };
  decrochage: { surveille: number; eleve: number; taux: number };
  priseEnChargeSociale: number;
  parRegion: Array<{ region: string; count: number }>;
}

export interface ConformiteArtciNationale {
  generatedAt: string;
  statut: {
    label: string;
    regime: string;
    certification: string;
  };
  consentements: {
    totalEleves: number;
    documentes: number;
    actifs: number;
    refus: number;
    retraits: number;
    nonRenseignes: number;
    tauxDocumentation: number;
  };
  donneesSensibles: {
    elevesAvecSante: number;
    tauxElevesAvecSante: number;
    mesure: string;
  };
  droitsPersonnes: {
    exports30j: number;
    effacements30j: number;
    operationsConsentement30j: number;
    base: string;
  };
  audit: {
    total30j: number;
    disi30j: number;
    accesSante30j: number;
    chaine: string;
  };
  accesPrivilegies: {
    comptes: number;
    mfaActif: number;
    tauxMfa: number;
    comptesDemo: number;
  };
  residenceDonnees: {
    statut: string;
    engagement: string;
  };
  pointsCadrage: string[];
}

@Injectable({ providedIn: 'root' })
export class PilotageNationalApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/pilotage-national`;

  getSynthese(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<SyntheseNationale>(`${this.base}/synthese`, { params });
  }

  getCouverture() {
    return this.http.get<CouvertureNationale>(`${this.base}/couverture`);
  }

  getDemographie() {
    return this.http.get<DemographieNationale>(`${this.base}/demographie`);
  }

  getResultats(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<ResultatsNationaux>(`${this.base}/resultats`, { params });
  }

  getFinancier(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<FinancierNational>(`${this.base}/financier`, { params });
  }

  getCarteScolaire(anneeScol: string) {
    const params = new HttpParams().set('anneeScol', anneeScol);
    return this.http.get<CarteScolaire>(`${this.base}/carte`, { params });
  }

  getCartographieEcoles(regionDrena?: string) {
    let params = new HttpParams();
    if (regionDrena) params = params.set('regionDrena', regionDrena);
    return this.http.get<CartographieEcoles>(`${this.base}/cartographie/ecoles`, { params });
  }

  getCarteAdministrative() {
    return this.http.get<AdministrativeRegionsGeoJson>(
      'assets/data/cote-ivoire-regions-adm2.geojson',
    );
  }

  getInclusion() {
    return this.http.get<InclusionNationale>(`${this.base}/inclusion`);
  }

  getConformiteArtci() {
    return this.http.get<ConformiteArtciNationale>(`${this.base}/conformite-artci`);
  }

  /** Bilan national sectoriel (DESPS) au format Excel — binaire. */
  bilanXlsx(anneeScol: string, periode: string) {
    const params = new HttpParams().set('anneeScol', anneeScol).set('periode', periode);
    return this.http.get(`${this.base}/bilan.xlsx`, { params, responseType: 'blob' });
  }
}
