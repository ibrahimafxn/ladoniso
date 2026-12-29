import { sharedRead } from '../interceptors/shared-read.interceptor';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Un identifiant d'établissement valide est un ObjectId Mongo (24 hex). */
const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

export type TypeEtablissement =
  | 'prescolaire'
  | 'maternelle'
  | 'maternelle_primaire'
  | 'primaire'
  | 'college'
  | 'lycee'
  | 'mixte';

export type StatutEcole = 'trial' | 'active' | 'suspended';
export type StatutAnneeScolaire = 'preparation' | 'active' | 'cloturee' | 'archivee';
export type StatutGeolocalisation = 'non_renseignee' | 'a_verifier' | 'a_valider' | 'validee';
export type ZoneImplantation = 'urbaine' | 'periurbaine' | 'rurale';
export type RegimeEtablissement = 'externat' | 'demi_pension' | 'internat' | 'mixte';

export type SchoolThemePreset = 'standard-doniso' | 'premium-noir-or' | 'clair-de-lune' | 'ds-dabo' | 'cossef';
export const SCHOOL_THEME_PRESETS: readonly SchoolThemePreset[] = [
  'standard-doniso',
  'premium-noir-or',
  'clair-de-lune',
  'ds-dabo',
  'cossef',
] as const;

/** Styles publics uniquement lorsque le serveur ne fournit pas de droits. */
export const PUBLIC_SCHOOL_THEME_PRESETS: readonly SchoolThemePreset[] = [
  'standard-doniso',
  'premium-noir-or',
];

export interface SchoolThemeConfig {
  preset?: SchoolThemePreset;
  primary?: string;
  primaryDark?: string;
  primaryLight?: string;
  secondary?: string;
  accent?: string;
  accentDark?: string;
  accentLight?: string;
  background?: string;
  surface?: string;
  surfaceAlt?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  navBackground?: string;
  navBackgroundStrong?: string;
  navText?: string;
  navActiveText?: string;
  success?: string;
  warning?: string;
  danger?: string;
}

export interface FonctionPersonnel {
  code: string;
  libelle: string;
  groupe: string;
}

export interface SchoolProfile {
  fonctionsPersonnel?: FonctionPersonnel[];
  planningActif?: boolean;
  pointageActif?: boolean;
  mfaRequiredRoles?: string[];
  slug?: string | null;
  drenaId?: string | null;
  ieppId?: string | null;
  isDemo?: boolean;
  archivedAt?: string | null;
  provisioningStatus?: 'pending' | 'ready' | 'failed' | null;
  provisioningError?: string | null;
  countryProfileVersion?: string | null;
  calendarNeedsValidation?: boolean;
  logoCatalogue?: string | null;
  invitationStatus?: 'deferred' | 'pending' | 'sent' | 'failed' | null;
  invitationLastAttempt?: string | null;
  suspensionReason?: 'manual' | 'security' | 'billing' | null;
  cycles?: string[];
  cpEnDeuxAns?: boolean;

  _id: string;
  nom: string;
  ville: string;
  pays: string;
  typeEtablissement: TypeEtablissement;
  adminEmail: string;
  statut: StatutEcole;
  devise: string;
  telephone: string | null;
  adresse: string | null;
  emailEtablissement?: string | null;
  siteWeb?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  statutGeolocalisation?: StatutGeolocalisation;
  sourceGeolocalisation?: string | null;
  codeEtablissementMinisteriel?: string | null;
  codeStatmen?: string | null;
  typeGestion?: string | null;
  numeroAgrement?: string | null;
  dateOuverture?: string | null;
  regime?: RegimeEtablissement | null;
  codeIepp?: string | null;
  regionDrena?: string | null;
  departement?: string | null;
  sousPrefecture?: string | null;
  commune?: string | null;
  quartier?: string | null;
  zoneImplantation?: ZoneImplantation | null;
  directeurNom?: string | null;
  directeurTelephone?: string | null;
  directeurEmail?: string | null;
  whatsappNumero?: string | null;
  logoMinioPath?: string | null;
  loginMarketingMinioPath?: string | null;
  logoUrl?: string | null;
  loginMarketingUrl?: string | null;
  theme?: SchoolThemeConfig | null;
  allowedThemePresets?: SchoolThemePreset[];
  adminCompteActif?: boolean;
  anneeScolaireActive?: string | null;
  anneesScolaires?: AnneeScolaireConfig[];
  trialEndsAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PeriodeScolaireConfig {
  code: string;
  libelle: string;
  dateDebut: string;
  dateFin: string;
}

export interface AnneeScolaireConfig {
  code: string;
  statut: StatutAnneeScolaire;
  dateDebut: string;
  dateFin: string;
  verrouillee: boolean;
  periodes: PeriodeScolaireConfig[];
}

export interface AnneesScolairesResponse {
  anneeScolaireActive: string;
  anneesScolaires: AnneeScolaireConfig[];
}

export interface SchoolLoginBranding {
  _id: string;
  slug?: string | null;
  nom: string;
  ville: string;
  pays?: string | null;
  typeEtablissement: TypeEtablissement;
  logoUrl: string | null;
  loginMarketingUrl: string | null;
  theme?: SchoolThemeConfig | null;
  allowedThemePresets?: SchoolThemePreset[];
}

export interface SchoolLoginDirectoryItem {
  _id: string;
  nom: string;
  ville: string;
  typeEtablissement: TypeEtablissement;
  logoUrl: string | null;
}

export interface UpdateMonEcoleDto {
  planningActif?: boolean;
  pointageActif?: boolean;
  ieppId?: string | null;
  drenaId?: string | null;
  nom?: string;
  ville?: string;
  telephone?: string;
  adresse?: string;
  emailEtablissement?: string;
  siteWeb?: string;
  latitude?: number | null;
  longitude?: number | null;
  statutGeolocalisation?: StatutGeolocalisation;
  sourceGeolocalisation?: string;
  typeEtablissement?: TypeEtablissement;
  typeGestion?: string | null;
  codeEtablissementMinisteriel?: string;
  codeStatmen?: string;
  numeroAgrement?: string;
  dateOuverture?: string;
  regime?: RegimeEtablissement | null;
  codeIepp?: string;
  regionDrena?: string;
  departement?: string;
  sousPrefecture?: string;
  commune?: string;
  quartier?: string;
  zoneImplantation?: ZoneImplantation | null;
  directeurNom?: string;
  directeurTelephone?: string;
  directeurEmail?: string;
  whatsappNumero?: string;
  logoMinioPath?: string | null;
  loginMarketingMinioPath?: string | null;
  theme?: SchoolThemeConfig | null;
  allowedThemePresets?: SchoolThemePreset[];
}

export interface UpdateSchoolDto extends UpdateMonEcoleDto {
  slug?: string;
  mfaRequiredRoles?: string[];
  adminEmail?: string;
  adminPassword?: string;
  adminNom?: string;
  adminPrenom?: string;
  isDemo?: boolean;
  cycles?: string[];
  cpEnDeuxAns?: boolean;
}

export interface SchoolProfileLeger {
  planningActif?: boolean;
  pointageActif?: boolean;
  _id: string;
  nom: string;
  ville: string;
  pays: string;
  telephone: string | null;
  adresse: string | null;
  quartier: string | null;
  commune: string | null;
  logoUrl: string | null;
  anneeScolaireActive: string | null;
  anneesScolaires: AnneeScolaireConfig[];
  regionDrena: string | null;
  numeroAgrement: string | null;
  directeurNom: string | null;
  theme?: SchoolThemeConfig | null;
  allowedThemePresets?: SchoolThemePreset[];
}

@Injectable({ providedIn: 'root' })
export class SchoolsApiService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/schools`;

  getMonEcole() {
    return this.http.get<SchoolProfile>(`${this.base}/mon-ecole`, { context: sharedRead() });
  }

  /** Profil non sensible de l'école, accessible à tout rôle du tenant (parent inclus). */
  getMonEcoleProfil() {
    return this.http.get<SchoolProfileLeger>(`${this.base}/mon-ecole/profil`, {
      context: sharedRead(),
    });
  }

  getSchool(id: string) {
    return this.http.get<SchoolProfile>(`${this.base}/${id}`);
  }

  updateMonEcole(dto: UpdateMonEcoleDto) {
    return this.http.patch<SchoolProfile>(`${this.base}/mon-ecole`, dto);
  }

  getAnneesScolaires() {
    return this.http.get<AnneesScolairesResponse>(`${this.base}/mon-ecole/annees-scolaires`, {
      context: sharedRead(),
    });
  }

  updateAnneesScolaires(payload: AnneesScolairesResponse) {
    return this.http.patch<AnneesScolairesResponse>(
      `${this.base}/mon-ecole/annees-scolaires`,
      payload,
    );
  }

  updateSchool(id: string, dto: UpdateSchoolDto) {
    return this.http.patch<SchoolProfile>(`${this.base}/${id}`, dto);
  }

  getPublicLoginBranding(schoolId: string): Observable<SchoolLoginBranding | null> {
    // Les portails non rattachés à une école (ex. national « mena-national »)
    // n'ont pas de branding : on évite un aller-retour HTTP voué à un 404.
    if (!OBJECT_ID_RE.test(schoolId)) {
      return of(null);
    }
    return this.http.get<SchoolLoginBranding | null>(
      `${this.base}/public/${schoolId}/login-branding`,
      { context: sharedRead(true) },
    );
  }

  /** Branding du portail de connexion résolu par slug (`/login/:slug`). */
  getPublicLoginBrandingBySlug(slug: string): Observable<SchoolLoginBranding | null> {
    return this.http.get<SchoolLoginBranding | null>(
      `${this.base}/public/by-slug/${encodeURIComponent(slug)}/login-branding`,
      { context: sharedRead(true) },
    );
  }

  searchPublicDirectory(query: string) {
    return this.http.get<SchoolLoginDirectoryItem[]>(`${this.base}/public/directory`, {
      params: { q: query },
    });
  }

  uploadMonEcoleLogo(photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<{ url: string | null; school: SchoolProfile }>(
      `${this.base}/mon-ecole/logo`,
      formData,
    );
  }

  uploadMonEcoleLoginVisual(photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<{ url: string | null; school: SchoolProfile }>(
      `${this.base}/mon-ecole/login-visual`,
      formData,
    );
  }

  uploadSchoolLogo(schoolId: string, photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<{ url: string | null; school: SchoolProfile }>(
      `${this.base}/${schoolId}/logo`,
      formData,
    );
  }

  uploadSchoolLoginVisual(schoolId: string, photo: File) {
    const formData = new FormData();
    formData.append('photo', photo);
    return this.http.post<{ url: string | null; school: SchoolProfile }>(
      `${this.base}/${schoolId}/login-visual`,
      formData,
    );
  }
}
