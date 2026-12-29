import type { SerieLycee } from './sections-api.service';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import {
  SchoolProfile,
  SchoolThemeConfig,
  SchoolThemePreset,
  StatutEcole,
  TypeEtablissement,
} from './schools-api.service';

export interface AdminAlerte {
  type: 'trial_expirant' | 'admin_inactif' | 'ecole_suspendue';
  niveau: 'danger' | 'warning' | 'info';
  count: number;
  message: string;
}

export interface AdminDashboard {
  generatedAt?: string;
  scope?: string;
  ecoles: {
    total: number;
    actives: number;
    trial: number;
    suspendues: number;
    trialsExpirantBientot: number;
    adminInactifs: number;
  };
  utilisateurs: { total: number; ecoles: number; plateforme: number; horsPerimetre?: number };
  eleves: { total: number };
  ecolesRecentes: Array<{
    _id: string;
    nom: string;
    ville: string;
    typeEtablissement: TypeEtablissement;
    statut: StatutEcole;
    adminEmail: string;
    trialEndsAt?: string;
    adminCompteActif?: boolean;
    createdAt?: string;
  }>;
  alertes: AdminAlerte[];
  tendances: {
    ecolesParSemaine: Array<{ semaine: string; count: number }>;
  };
}

export interface SupervisionSchool extends SchoolProfile {
  nbEleves: number;
  nbUtilisateurs: number;
}

/** Réponse de POST /auth/impersonate/:ecoleId. */
export interface ImpersonationResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  ecole: { id: string; nom: string };
  adminUser: {
    id: string;
    email: string;
    nom: string | null;
    prenom: string | null;
    roles: string[];
  };
}

export interface SchoolKpis {
  ecoleId: string;
  anneeScol: string;
  generatedAt?: string;
  definitions?: Record<string, string>;
  structure: {
    nom: string;
    ville: string;
    statut: StatutEcole;
    adminCompteActif: boolean;
  };
  effectifs: {
    elevesActifs: number;
    utilisateurs: number;
    enseignants: number;
  };
  performance: {
    moyenneAcademique: number | null;
    nbEvaluations: number;
    tauxReussite: number | null;
  };
  solvabilite: {
    totalDu: number;
    totalEncaisse: number;
    resteDu: number;
    tauxRecouvrement: number | null;
    impayes: number;
    partiels: number;
    soldes: number;
  };
}

export interface SnpeOperationStatus {
  statut: 'ok' | 'stale' | 'invalid' | 'missing';
  label: string;
  date: string | null;
  source: string | null;
  maxAgeDays: number;
  ageDays: number | null;
  details: string | null;
}

export type SnpeOperationCode = 'pai_purge' | 'tenant_isolation' | 'backup' | 'restore';

export interface SnpeOperationProofPayload {
  operation: SnpeOperationCode;
  note?: string;
  executedAt?: string;
  count?: number;
}

export interface SnpeReadinessSchool {
  ecoleId: string;
  nom: string;
  ville: string;
  statut: StatutEcole;
  typeEtablissement: TypeEtablissement;
  elevesActifs: number;
  consentementsImageAccordes: number;
  consentementsImageRefuses: number;
  consentementsImageRetires: number;
  consentementsImageNonRenseignes: number;
  tauxCompletudeConsentementImage: number;
  tauxConsentementImage: number;
  dossiersPai: number;
  dossiersSante: number;
}

export interface SnpeApplicationHealthControl {
  code: string;
  label: string;
  statut: 'ok' | 'stale' | 'missing';
  score: number;
  details: string;
}

export interface SnpeApplicationHealth {
  generatedAt: string;
  periodeJours: number;
  score: number;
  statut: 'ok' | 'stale' | 'missing';
  controles: SnpeApplicationHealthControl[];
  audit: {
    adminAuditTotal30j: number;
    adminAuditChained30j: number;
    latestAdminAuditAt: string | null;
    journalAccesTotal30j: number;
    journalAccesChained30j: number;
    journalAccesLegacy30j: number;
    journalDisi30j: number;
    journalImpersonations30j: number;
    latestJournalAt: string | null;
  };
}

export interface SnpeReadiness {
  synthese: {
    ecoles: number;
    elevesActifs: number;
    tauxConsentementImage: number;
    tauxCompletudeConsentementImage: number;
    dossiersPai: number;
    dossiersSante: number;
  };
  ecoles: SnpeReadinessSchool[];
  santeApplication: SnpeApplicationHealth;
  operations: {
    purgePaiAnnuelle: SnpeOperationStatus;
    isolationMultiTenant: SnpeOperationStatus;
    sauvegardes: SnpeOperationStatus;
    restauration: SnpeOperationStatus;
  };
}

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/admin`;
  private schoolsBase = `${environment.apiUrl}/schools`;
  private authBase = `${environment.apiUrl}/auth`;

  /** Vérifie côté serveur le mot de passe d'accès à la console supervision. */
  verifyConsolePassword(password: string) {
    return this.http.post<{ unlocked: true }>(`${this.base}/console/verify-password`, {
      password,
    });
  }

  /**
   * Incarne l'admin réel d'une école. Le motif est obligatoire côté serveur
   * et journalisé dans l'audit append-only.
   */
  impersonateSchool(ecoleId: string, motif: string, readOnly = true) {
    return this.http.post<ImpersonationResponse>(`${this.authBase}/impersonate/${ecoleId}`, {
      motif,
      readOnly,
    });
  }

  getDashboard() {
    return this.http.get<AdminDashboard>(`${this.base}/dashboard`);
  }

  getInfrastructureHealth() {
    return this.http.get<{ status: string }>(
      `${environment.apiUrl.replace(/\/v1\/?$/, '')}/health/readiness`,
    );
  }

  getSnpeReadiness() {
    return this.http.get<SnpeReadiness>(`${this.base}/snpe-readiness`);
  }

  recordSnpeOperation(payload: SnpeOperationProofPayload) {
    return this.http.post<SnpeReadiness>(`${this.base}/snpe-readiness/operations`, payload);
  }

  getDirectory(query: { page: number; q: string; statut: string; includeDemo: boolean }) {
    return this.http.get<{
      items: SupervisionSchool[];
      total: number;
      pages: number;
      generatedAt: string;
      scope: string;
      zones: Array<{
        zone: string;
        ecoles: number;
        actives: number;
        trial: number;
        suspendues: number;
        eleves: number;
        utilisateurs: number;
        sansAgrement: number;
        sansIepp: number;
        adminInactif: number;
        types: string[];
        schools: SupervisionSchool[];
      }>;
    }>(`${this.base}/ecoles-page`, { params: { ...query, limit: 20 } });
  }

  getEcoles(statut?: StatutEcole) {
    let params = new HttpParams();
    if (statut) params = params.set('statut', statut);
    return this.http.get<SupervisionSchool[]>(`${this.base}/ecoles`, { params });
  }

  getSchoolKpis(id: string, anneeScol?: string) {
    let params = new HttpParams();
    if (anneeScol) params = params.set('anneeScol', anneeScol);
    return this.http.get<SchoolKpis>(`${this.base}/ecoles/${id}/kpis`, { params });
  }

  archiveSchool(id: string, restore = false) {
    return this.http.post<SchoolProfile>(
      `${this.schoolsBase}/${id}/${restore ? 'restaurer' : 'archiver'}`,
      {},
    );
  }

  deleteSchoolPermanently(id: string, confirmationName: string) {
    return this.http.delete<{
      message: string;
      schoolName: string;
      documentsDeleted: number;
      filesDeleted: number;
    }>(`${this.schoolsBase}/${id}`, { body: { confirmationName } });
  }

  resumeProvisioning(id: string) {
    return this.http.post<SchoolProfile>(`${this.schoolsBase}/${id}/preparer`, {});
  }
  inviteSchool(id: string) {
    return this.http.post<SchoolProfile>(`${this.schoolsBase}/${id}/invitation`, {});
  }

  activateSchool(id: string) {
    return this.http.patch<SupervisionSchool>(`${this.schoolsBase}/${id}/activer`, {});
  }

  suspendSchool(id: string) {
    return this.http.patch<SupervisionSchool>(`${this.schoolsBase}/${id}/suspendre`, {});
  }

  createSchool(dto: CreateSchoolPayload) {
    return this.http.post<SchoolProfile>(`${this.schoolsBase}`, dto);
  }
}

/** Payload accepté par POST /api/v1/schools (SUPER_ADMIN). */
export interface CreateSchoolPayload {
  reporterInvitation?: boolean;
  logoCatalogue?: 'cossef';
  planningActif?: boolean;
  pointageActif?: boolean;
  mfaRequiredRoles?: string[];
  nom: string;
  ville: string;
  creationKey?: string;
  drenaId?: string;
  isDemo?: boolean;
  anneeScolaire?: string;
  cycles?: string[];
  cpEnDeuxAns?: boolean;
  initialClasses?: Array<{ nom: string; niveau: string; capacite: number; serie?: SerieLycee }>;
  trialDays?: number;
  pays?: string;
  typeEtablissement: TypeEtablissement;
  adminEmail: string;
  telephone?: string;
  whatsappNumero?: string;
  adresse?: string;
  latitude?: number;
  longitude?: number;
  typeGestion?:
    | 'prive_laic'
    | 'prive_catholique'
    | 'prive_protestant'
    | 'prive_musulman'
    | 'public'
    | 'communautaire';
  codeEtablissementMinisteriel?: string;
  codeStatmen?: string;
  numeroAgrement?: string;
  codeIepp?: string;
  regionDrena?: string;
  /** Référence IEPP du référentiel — dérive codeIepp + regionDrena côté serveur. */
  ieppId?: string;
  // Compte de connexion ADMIN créé en même temps (facultatif).
  adminPassword?: string;
  adminNom?: string;
  adminPrenom?: string;
  theme?: SchoolThemeConfig | null;
  allowedThemePresets?: SchoolThemePreset[];
}
