import type { FonctionPersonnel } from './fonctions-personnel';
import { SCHOOL_LOGOS, type SchoolLogo } from './school-logos';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Role } from '../common/enums/roles.enum';
import { SCHOOL_MFA_ROLES } from '../auth/school-mfa-policy';
import { HydratedDocument } from 'mongoose';

export type SchoolDocument = HydratedDocument<School>;

// Système éducatif ivoirien : préscolaire → primaire → secondaire (2 cycles).
export const SCHOOL_MANAGEMENT_TYPES = [
  'prive_laic',
  'prive_catholique',
  'prive_protestant',
  'prive_musulman',
  'public',
  'communautaire',
] as const;
export const SCHOOL_TYPES = [
  'prescolaire',
  'maternelle',
  'maternelle_primaire',
  'primaire',
  'college',
  'lycee',
  'mixte',
  'fondamental',
  'secondaire_general',
  'secondaire_technique',
  'formation_professionnelle',
] as const;
export type TypeEtablissement = (typeof SCHOOL_TYPES)[number];
export type StatutEcole = 'trial' | 'active' | 'suspended';
export const SCHOOL_THEME_PRESETS = [
  'standard-doniso',
  'premium-noir-or',
  'clair-de-lune',
  'ds-dabo',
  'cossef',
] as const;
export type SchoolThemePreset = (typeof SCHOOL_THEME_PRESETS)[number];
export const DEFAULT_ALLOWED_THEME_PRESETS: SchoolThemePreset[] = [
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
export type StatutGeolocalisation =
  | 'non_renseignee'
  | 'a_verifier'
  | 'a_valider'
  | 'validee';
export type ZoneImplantation = 'urbaine' | 'periurbaine' | 'rurale';
export type RegimeEtablissement =
  | 'externat'
  | 'demi_pension'
  | 'internat'
  | 'mixte';
export type StatutAnneeScolaire =
  | 'preparation'
  | 'active'
  | 'cloturee'
  | 'archivee';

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

@Schema({ timestamps: true, collection: 'schools' })
export class School {
  @Prop({ type: Boolean, default: true })
  planningActif?: boolean;
  @Prop({ type: Boolean, default: true })
  pointageActif?: boolean;

  @Prop({ type: [String], enum: SCHOOL_MFA_ROLES, default: [] })
  mfaRequiredRoles: Role[];

  @Prop({ required: true })
  nom: string;

  /**
   * Identifiant lisible et unique pour l'URL du portail de connexion dédié
   * (`/login/:slug`). Optionnel (sparse) pour compatibilité avec l'existant ;
   * généré à partir du nom à la création.
   */
  @Prop({
    type: String,
    default: null,
    unique: true,
    sparse: true,
    lowercase: true,
  })
  slug: string | null;

  @Prop({ required: true })
  ville: string;

  @Prop({ required: true, default: 'CI' })
  pays: string;

  @Prop({
    required: true,
    type: String,
    enum: SCHOOL_TYPES,
    default: 'prescolaire',
  })
  typeEtablissement: TypeEtablissement;

  @Prop({ required: true, unique: true, lowercase: true })
  adminEmail: string;

  @Prop({
    required: true,
    enum: ['trial', 'active', 'suspended'],
    default: 'trial',
  })
  statut: StatutEcole;

  @Prop({
    type: String,
    enum: ['manual', 'security', 'billing'],
    default: null,
  })
  suspensionReason: 'manual' | 'security' | 'billing' | null;

  @Prop({ type: String, default: null })
  suspensionNote: string | null;

  @Prop({ type: Date, default: null })
  archivedAt: Date | null;

  @Prop({ default: false, index: true })
  isDemo: boolean;

  @Prop({ type: String, default: 'fr-CI' })
  locale: string;

  @Prop({ default: 'Africa/Abidjan' })
  timeZone: string;

  @Prop({ type: String, default: null })
  countryProfileVersion: string | null;

  @Prop({ type: Boolean, default: true })
  calendarNeedsValidation: boolean;

  @Prop({ type: [Object], default: [] })
  initialClasses: Array<{
    nom: string;
    niveau: string;
    serie?: string;
    capacite: number;
  }>;

  @Prop({ type: Date, default: null })
  provisioningLeaseUntil: Date | null;

  @Prop({ type: Date, default: null })
  invitationLeaseUntil: Date | null;

  @Prop({ type: String, enum: ['pending', 'ready', 'failed'], default: null })
  provisioningStatus: 'pending' | 'ready' | 'failed' | null;

  @Prop({ type: String, default: null })
  provisioningError: string | null;

  @Prop({ type: [String], default: [] })
  cycles: string[];

  @Prop({ type: Boolean, default: false })
  cpEnDeuxAns?: boolean;

  @Prop({ type: String, select: false })
  creationKey?: string;

  @Prop({ type: [{ _id: false, code: String, libelle: String, groupe: String }], default: undefined })
  fonctionsPersonnel?: FonctionPersonnel[];

  @Prop({ type: String, select: false })
  creationFingerprint?: string;

  @Prop({ type: String, select: false, default: null })
  commercialLease: string | null;

  @Prop({ type: Date, select: false, default: null })
  commercialLeaseUntil: Date | null;

  @Prop({ type: String, default: null })
  drenaId: string | null;

  @Prop({ type: String, default: null })
  ieppId: string | null;

  @Prop({ type: String, enum: ['pending', 'sent', 'failed', 'deferred'], default: null })
  invitationStatus: 'deferred' | 'pending' | 'sent' | 'failed' | null;

  @Prop({ type: Date, default: null })
  invitationLastAttempt: Date | null;

  @Prop({ default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) })
  trialEndsAt: Date;

  @Prop({ default: 'XOF' })
  devise: string;

  @Prop({ type: String, default: null })
  telephone: string | null;

  @Prop({ type: String, default: null })
  adresse: string | null;

  @Prop({ type: String, default: null })
  emailEtablissement: string | null;

  @Prop({ type: String, default: null })
  siteWeb: string | null;

  @Prop({ type: Number, default: null, index: true })
  latitude: number | null;

  @Prop({ type: Number, default: null, index: true })
  longitude: number | null;

  @Prop({
    type: String,
    enum: ['non_renseignee', 'a_verifier', 'a_valider', 'validee'],
    default: 'non_renseignee',
    index: true,
  })
  statutGeolocalisation: StatutGeolocalisation;

  @Prop({ type: String, default: null })
  sourceGeolocalisation: string | null;

  // Requis STATMEN — fiche signalétique de l'établissement
  @Prop({
    type: String,
    default: null,
    index: true,
    trim: true,
    uppercase: true,
  })
  codeEtablissementMinisteriel: string | null;

  @Prop({ type: String, default: null, index: true })
  codeStatmen: string | null;

  @Prop({
    required: false,
    enum: SCHOOL_MANAGEMENT_TYPES,
    default: 'prive_laic',
  })
  typeGestion: string;

  @Prop({ type: String, default: null })
  numeroAgrement: string | null;

  @Prop({ type: String, default: null })
  dateOuverture: string | null;

  @Prop({
    type: String,
    enum: ['externat', 'demi_pension', 'internat', 'mixte'],
    default: null,
  })
  regime: RegimeEtablissement | null;

  @Prop({ type: String, default: null, index: true })
  codeIepp: string | null;

  /**
   * Région DRENA (Direction Régionale de l'Éducation Nationale et de
   * l'Alphabétisation). Permet l'agrégation des indicateurs à l'échelle
   * régionale (ex: "Abidjan 1", "Bouaké", "Korhogo"...).
   */
  @Prop({ type: String, default: null, index: true })
  regionDrena: string | null;

  @Prop({ type: String, default: null, index: true })
  departement: string | null;

  @Prop({ type: String, default: null, index: true })
  sousPrefecture: string | null;

  @Prop({ type: String, default: null, index: true })
  commune: string | null;

  @Prop({ type: String, default: null })
  quartier: string | null;

  @Prop({
    type: String,
    enum: ['urbaine', 'periurbaine', 'rurale'],
    default: null,
    index: true,
  })
  zoneImplantation: ZoneImplantation | null;

  @Prop({ type: String, default: null })
  directeurNom: string | null;

  @Prop({ type: String, default: null })
  directeurTelephone: string | null;

  @Prop({ type: String, default: null })
  directeurEmail: string | null;

  @Prop({ type: String, default: null })
  whatsappNumero: string | null;

  @Prop({ type: String, default: null, index: true, select: false })
  setupToken: string | null;

  @Prop({ type: Date, default: null })
  setupTokenExpiresAt: Date | null;

  @Prop({ default: false })
  adminCompteActif: boolean;

  @Prop({ type: String, default: null })
  logoMinioPath: string | null;

  @Prop({ type: String, enum: SCHOOL_LOGOS, default: null })
  logoCatalogue: SchoolLogo | null;

  @Prop({ type: String, default: null })
  loginMarketingMinioPath: string | null;

  /**
   * Identité visuelle strictement rattachée au tenant. Le frontend l'applique
   * uniquement sur le conteneur `.app-body[data-tenant-id]` : aucune variable
   * de marque n'est écrite globalement sur `html`/`:root`.
   */
  @Prop({
    type: {
      _id: false,
      preset: {
        type: String,
        enum: SCHOOL_THEME_PRESETS,
        required: false,
      },
      primary: String,
      primaryDark: String,
      primaryLight: String,
      secondary: String,
      accent: String,
      accentDark: String,
      accentLight: String,
      background: String,
      surface: String,
      surfaceAlt: String,
      text: String,
      textMuted: String,
      border: String,
      navBackground: String,
      navBackgroundStrong: String,
      navText: String,
      navActiveText: String,
      success: String,
      warning: String,
      danger: String,
    },
    default: null,
  })
  theme: SchoolThemeConfig | null;

  @Prop({
    type: [String],
    enum: SCHOOL_THEME_PRESETS,
    default: () => [...DEFAULT_ALLOWED_THEME_PRESETS],
  })
  allowedThemePresets: SchoolThemePreset[];

  @Prop({ type: String, default: null, index: true })
  anneeScolaireActive: string | null;

  @Prop({
    type: [
      {
        code: { type: String, required: true },
        statut: {
          type: String,
          enum: ['preparation', 'active', 'cloturee', 'archivee'],
          required: true,
        },
        dateDebut: { type: String, required: true },
        dateFin: { type: String, required: true },
        verrouillee: { type: Boolean, default: false },
        periodes: {
          type: [
            {
              code: { type: String, required: true },
              libelle: { type: String, required: true },
              dateDebut: { type: String, required: true },
              dateFin: { type: String, required: true },
            },
          ],
          default: [],
        },
      },
    ],
    default: [],
  })
  anneesScolaires: AnneeScolaireConfig[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const SchoolSchema = SchemaFactory.createForClass(School);
SchoolSchema.index({ ville: 1, statut: 1 });

SchoolSchema.index(
  { pays: 1, codeEtablissementMinisteriel: 1 },
  {
    unique: true,
    partialFilterExpression: { codeEtablissementMinisteriel: { $gt: '' } },
    collation: { locale: 'fr', strength: 2 },
  },
);
SchoolSchema.index({ creationKey: 1 }, { unique: true, sparse: true });
