import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { Role } from '../common/enums/roles.enum';

export type UserDocument = HydratedDocument<User>;

/**
 * Qualité habituelle du titulaire du compte dans un dossier d'inscription.
 *
 * Elle sert de VALEUR PAR DÉFAUT : un même adulte peut être père d'un enfant
 * et tuteur d'un autre. Le dossier conserve donc sa propre valeur au dépôt.
 */
export const QUALITES_RESPONSABLE = ['pere', 'mere', 'tuteur'] as const;
export type QualiteResponsable = (typeof QUALITES_RESPONSABLE)[number];

/**
 * Données propres au rôle de parent, séparées du socle d'authentification.
 *
 * `schemaVersion` permet de faire évoluer ce sous-document sans transformer
 * `User` en catalogue de champs propres à chaque métier. Les valeurs les plus
 * sensibles sont stockées chiffrées et ne sont déchiffrées que par les
 * services qui en ont besoin.
 */
@Schema({ _id: false })
export class ProfilParent {
  @Prop({ type: Number, default: 1 })
  schemaVersion: number;

  @Prop({ type: String, enum: QUALITES_RESPONSABLE, default: null })
  qualite: QualiteResponsable | null;

  @Prop({ type: String, default: null })
  adresseChiffree: string | null;

  @Prop({ type: String, default: null })
  situationFamilialeChiffree: string | null;

  /** `null` distingue un ancien compte jamais renseigné d'un refus explicite. */
  @Prop({ type: Boolean, default: null })
  autoriteParentale: boolean | null;
}

export const ProfilParentSchema = SchemaFactory.createForClass(ProfilParent);

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ type: [String], enum: Role, default: [Role.PARENT] })
  roles: Role[];

  @Prop({ type: String })
  fonctionPersonnel?: string | null;

  // Volontairement non requis : un compte transversal (SUPER_ADMIN,
  // SUPERVISEUR_MENA…) n'est rattaché à aucune école. Les guards
  // (TenantGuard) gèrent l'autorisation au cas par cas.
  @Prop({ type: String, default: null })
  ecoleId: string | null;

  @Prop({ type: String, default: null })
  nom: string | null;

  @Prop({ type: String, default: null })
  prenom: string | null;

  /** Secret TOTP actif. Si non null, MFA exigible à chaque login. */
  @Prop({ type: String, default: null })
  mfaSecret: string | null;

  /**
   * Secret TOTP en cours d'enrôlement (SEC-08). Devient mfaSecret après
   * validation du premier code TOTP par l'utilisateur (POST /mfa/activate).
   */
  @Prop({ type: String, default: null })
  pendingMfaSecret: string | null;

  /**
   * Choix du titulaire pour les rôles où la MFA est optionnelle
   * (cf. MFA_OPTIONAL_ROLES : ADMIN, DIRECTEUR). Passe à `true` quand un
   * secret est activé, retombe à `false` à la désactivation — qui efface
   * aussi `mfaSecret`, si bien que les deux ne divergent pas.
   *
   * Trace explicite et interrogeable de la décision (audit, statistiques de
   * couverture MFA) : `mfaSecret` seul ne dit pas si l'absence de second
   * facteur résulte d'un refus délibéré ou d'un enrôlement jamais entamé.
   */
  @Prop({ type: Boolean, default: false })
  mfaEnabled: boolean;

  /** Empreintes uniquement : les codes de secours ne sont affichés qu’une fois. */
  @Prop({ type: [String], default: [] })
  mfaRecoveryHashes: string[];

  @Prop({ type: String, default: null })
  telephone: string | null;

  /** Profil métier optionnel : présent uniquement pour un compte famille. */
  @Prop({ type: ProfilParentSchema, default: null })
  profilParent: ProfilParent | null;

  /** Chemin MinIO de la photo de profil (ex. `users/<ecoleId>/<userId>/photo.jpg`). */
  @Prop({ type: String, default: null })
  photoMinioPath: string | null;

  @Prop({ default: false })
  smsOptIn: boolean;

  // Les anciennes valeurs par défaut à true ne prouvent pas un accord.
  @Prop({ type: Date, default: null })
  smsOptInAt: Date | null;

  @Prop({ type: Date, default: null })
  whatsappOptInAt: Date | null;

  @Prop({ type: String, default: null, select: false })
  contactOptInPhone: string | null;

  /**
   * Périmètre du superviseur IEPP (code IEPP délimitant les écoles
   * accessibles en lecture consolidée). Requis pour le rôle SUPERVISEUR_IEPP.
   */
  @Prop({ type: String, default: null, index: true })
  scopeIepp: string | null;

  /**
   * Périmètre du superviseur DRENA (région). Requis pour le rôle
   * SUPERVISEUR_DRENA.
   */
  @Prop({ type: String, default: null, index: true })
  scopeRegion: string | null;

  /** Code du profil institutionnel fonctionnel : DRH, DESPS, DREN, etc. */
  @Prop({ type: String, default: null, index: true })
  institutionalProfileCode: string | null;

  /** Compte seedé pour démonstration ou recette, jamais compte officiel nominatif. */
  @Prop({ type: Boolean, default: false, index: true })
  isDemo: boolean;

  /**
   * Mot de passe imposé par un tiers (création de compte, import en masse,
   * réinitialisation admin) et jamais encore choisi par le titulaire du
   * compte. Le compte reste bloqué en amont de tout usage réel (même
   * principe que les politiques de confidentialité/sécurité, cf.
   * PoliciesService) tant que ce flag n'est pas retombé à false via
   * POST /auth/change-password.
   */
  @Prop({ type: Boolean, default: false })
  mustChangePassword: boolean;

  /** Seul ce dossier peut transmettre le premier accès créé à l’admission. */
  @Prop({ type: String, select: false })
  dossierCreationParentId?: string;

  /**
   * Horodatage de la dernière connexion réussie. Dupliqué depuis le journal
   * d'audit pour répondre en une requête à « qui utilise l'application ? »
   * sans agréger `journal_acces` (qui reste la source probante).
   */
  @Prop({ type: Date, default: null, index: true })
  derniereConnexion: Date | null;

  /** Compteur cumulé de connexions réussies. */
  @Prop({ type: Number, default: 0 })
  nbConnexions: number;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Un compte indépendant par école ; null réserve les comptes plateforme.
UserSchema.index(
  { email: 1, ecoleId: 1 },
  { unique: true, name: 'email_ecole_unique' },
);
