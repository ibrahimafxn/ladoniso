import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type JournalAccesDocument = JournalAcces & Document;

export enum ActionLog {
  // Auth
  LOGIN = 'LOGIN',
  LOGIN_FAILED = 'LOGIN_FAILED',
  LOGOUT = 'LOGOUT',
  // Consultation générique : toute lecture (GET) non couverte par un
  // ACCESS_* dédié. Volume élevé → catégorie `consultation`, hors chaîne
  // de hachage et purgée à 90 jours (cf. CONSULTATION_TTL_DAYS).
  READ = 'READ',
  // Santé
  ACCESS_SANTE = 'ACCESS_SANTE',
  CREATE_SANTE = 'CREATE_SANTE',
  UPDATE_SANTE = 'UPDATE_SANTE',
  // Famille
  ACCESS_FAMILLE = 'ACCESS_FAMILLE',
  UPDATE_FAMILLE = 'UPDATE_FAMILLE',
  // Consentements
  ACCESS_CONSENTEMENT = 'ACCESS_CONSENTEMENT',
  CREATE_CONSENTEMENT = 'CREATE_CONSENTEMENT',
  REVOKE_CONSENTEMENT = 'REVOKE_CONSENTEMENT',
  // Export / Delete générique
  EXPORT = 'EXPORT',
  MUTATION = 'MUTATION',
  DELETE = 'DELETE',
  // Élèves
  CREATE_ELEVE = 'CREATE_ELEVE',
  UPDATE_ELEVE = 'UPDATE_ELEVE',
  DELETE_ELEVE = 'DELETE_ELEVE',
  // Sections
  CREATE_SECTION = 'CREATE_SECTION',
  UPDATE_SECTION = 'UPDATE_SECTION',
  DELETE_SECTION = 'DELETE_SECTION',
  // Présences
  CREATE_PRESENCE = 'CREATE_PRESENCE',
  UPDATE_PRESENCE = 'UPDATE_PRESENCE',
  DELETE_PRESENCE = 'DELETE_PRESENCE',
  // Utilisateurs
  CREATE_UTILISATEUR = 'CREATE_UTILISATEUR',
  UPDATE_UTILISATEUR = 'UPDATE_UTILISATEUR',
  DELETE_UTILISATEUR = 'DELETE_UTILISATEUR',
  // Inscriptions
  UPDATE_INSCRIPTION = 'UPDATE_INSCRIPTION',
  CREATE_INSCRIPTION = 'CREATE_INSCRIPTION',
  DELETE_INSCRIPTION = 'DELETE_INSCRIPTION',
  // Messages
  ACCESS_MESSAGE = 'ACCESS_MESSAGE',
  UPDATE_MESSAGE = 'UPDATE_MESSAGE',
  CREATE_MESSAGE = 'CREATE_MESSAGE',
  DELETE_MESSAGE = 'DELETE_MESSAGE',
  // Agenda
  CREATE_AGENDA = 'CREATE_AGENDA',
  UPDATE_AGENDA = 'UPDATE_AGENDA',
  DELETE_AGENDA = 'DELETE_AGENDA',
  // Acquis
  DELETE_ACQUIS = 'DELETE_ACQUIS',
  CREATE_ACQUIS = 'CREATE_ACQUIS',
  UPDATE_ACQUIS = 'UPDATE_ACQUIS',
  // Portfolio
  UPDATE_PORTFOLIO = 'UPDATE_PORTFOLIO',
  CREATE_PORTFOLIO = 'CREATE_PORTFOLIO',
  DELETE_PORTFOLIO = 'DELETE_PORTFOLIO',
  // Compétences (référentiel)
  CREATE_COMPETENCE = 'CREATE_COMPETENCE',
  UPDATE_COMPETENCE = 'UPDATE_COMPETENCE',
  DELETE_COMPETENCE = 'DELETE_COMPETENCE',
  // Galerie
  CREATE_GALERIE = 'CREATE_GALERIE',
  DELETE_GALERIE = 'DELETE_GALERIE',
  // Emploi du temps
  CREATE_EMPLOI_DU_TEMPS = 'CREATE_EMPLOI_DU_TEMPS',
  UPDATE_EMPLOI_DU_TEMPS = 'UPDATE_EMPLOI_DU_TEMPS',
  DELETE_EMPLOI_DU_TEMPS = 'DELETE_EMPLOI_DU_TEMPS',
  // Infrastructures
  CREATE_INFRASTRUCTURE = 'CREATE_INFRASTRUCTURE',
  UPDATE_INFRASTRUCTURE = 'UPDATE_INFRASTRUCTURE',
  DELETE_INFRASTRUCTURE = 'DELETE_INFRASTRUCTURE',
  // Carnet numérique — observations enseignant (V2-22)
  CREATE_OBSERVATION = 'CREATE_OBSERVATION',
  VALIDATE_OBSERVATION = 'VALIDATE_OBSERVATION',
  DELETE_OBSERVATION = 'DELETE_OBSERVATION',
  // Cantine
  CREATE_CANTINE = 'CREATE_CANTINE',
  UPDATE_CANTINE = 'UPDATE_CANTINE',
  DELETE_CANTINE = 'DELETE_CANTINE',
  SAISIE_REPAS_CANTINE = 'SAISIE_REPAS_CANTINE',
}

export enum AuditCategorie {
  STANDARD = 'standard',
  DISI = 'disi',
  /**
   * Consultations (lectures GET) ordinaires. Volume élevé, valeur probante
   * faible → hors chaîne de hachage, purge Mongo à 90 jours. Les lectures
   * de données sensibles restent classées DISI via les actions ACCESS_*.
   */
  CONSULTATION = 'consultation',
}

/** Rétention Mongo des consultations, en jours. */
export const CONSULTATION_TTL_DAYS = 90;

// Actions sensibles classées DISI : accès à des données personnelles,
// révocations, suppressions et exports. Conservées sans TTL Mongo (la purge
// applicative gère la rétention longue exigée par la DISI, > 12 mois).
export const DISI_ACTIONS: ReadonlySet<ActionLog> = new Set<ActionLog>([
  ActionLog.LOGIN,
  ActionLog.LOGIN_FAILED,
  ActionLog.LOGOUT,
  ActionLog.ACCESS_SANTE,
  ActionLog.CREATE_SANTE,
  ActionLog.UPDATE_SANTE,
  ActionLog.ACCESS_FAMILLE,
  ActionLog.UPDATE_FAMILLE,
  ActionLog.ACCESS_CONSENTEMENT,
  ActionLog.CREATE_CONSENTEMENT,
  ActionLog.REVOKE_CONSENTEMENT,
  ActionLog.ACCESS_MESSAGE,
  ActionLog.EXPORT,
  ActionLog.MUTATION,
  ActionLog.DELETE,
  ActionLog.DELETE_ELEVE,
  ActionLog.DELETE_SECTION,
  ActionLog.DELETE_PRESENCE,
  ActionLog.UPDATE_UTILISATEUR,
  ActionLog.DELETE_ACQUIS,
  ActionLog.DELETE_UTILISATEUR,
  ActionLog.DELETE_INSCRIPTION,
  ActionLog.DELETE_MESSAGE,
  ActionLog.DELETE_AGENDA,
  ActionLog.DELETE_PORTFOLIO,
  ActionLog.DELETE_COMPETENCE,
  ActionLog.DELETE_GALERIE,
  ActionLog.DELETE_EMPLOI_DU_TEMPS,
  ActionLog.DELETE_INFRASTRUCTURE,
  // Carnet numérique — observations = données personnelles enfant
  ActionLog.CREATE_OBSERVATION,
  ActionLog.VALIDATE_OBSERVATION,
  ActionLog.DELETE_OBSERVATION,
]);

export function categorieOf(action: ActionLog): AuditCategorie {
  if (action === ActionLog.READ) return AuditCategorie.CONSULTATION;
  return DISI_ACTIONS.has(action)
    ? AuditCategorie.DISI
    : AuditCategorie.STANDARD;
}

/**
 * Verbe CRUD normalisé — sert aux statistiques d'usage (`LogsService.stats`)
 * sans avoir à énumérer les dizaines de valeurs d'`ActionLog` côté client.
 */
export type VerbeCrud =
  | 'creation'
  | 'lecture'
  | 'modification'
  | 'suppression'
  | 'autre';

export function verbeCrudOf(action: string): VerbeCrud {
  // `action` arrive d'une agrégation Mongo : c'est une chaîne, pas un membre
  // d'enum. On compare donc aux valeurs, élargies en `string`.
  const READ: string = ActionLog.READ;
  const CREATE_CONSENTEMENT: string = ActionLog.CREATE_CONSENTEMENT;
  const SAISIE_REPAS: string = ActionLog.SAISIE_REPAS_CANTINE;
  const REVOKE_CONSENTEMENT: string = ActionLog.REVOKE_CONSENTEMENT;

  if (action === READ || action.startsWith('ACCESS_')) return 'lecture';
  if (action.startsWith('CREATE_') || action === CREATE_CONSENTEMENT)
    return 'creation';
  if (action.startsWith('UPDATE_') || action === SAISIE_REPAS)
    return 'modification';
  if (action.startsWith('DELETE') || action === REVOKE_CONSENTEMENT)
    return 'suppression';
  return 'autre';
}

// Hash genesis (64 zéros) — première entrée d'une chaîne d'un tenant.
export const GENESIS_HASH = '0'.repeat(64);

@Schema({ collection: 'journal_acces' })
export class JournalAcces {
  /**
   * Tenant porteur de l'action. `null` uniquement pour les consultations
   * d'acteurs hors école (SUPER_ADMIN, profils institutionnels) : leurs
   * MUTATIONS sont tracées dans `admin_audit` (chaîne plateforme dédiée).
   */
  @Prop({ type: Types.ObjectId, default: null, index: true })
  ecoleId: Types.ObjectId | null;

  @Prop({ required: true })
  userId: string;

  @Prop({ type: String, default: null })
  userEmail: string | null;

  /** Snapshot des rôles de l'acteur au moment de l'action. */
  @Prop({ type: [String], default: [] })
  roles: string[];

  @Prop({ required: true, enum: ActionLog })
  action: ActionLog;

  @Prop({ required: true })
  ressource: string;

  @Prop({ type: String, default: null })
  resourceId: string | null;

  @Prop({ type: String, default: null })
  details: string | null;

  /** Verbe HTTP (GET/POST/PATCH/PUT/DELETE). */
  @Prop({ type: String, default: null })
  method: string | null;

  /** Code HTTP de la réponse — distingue une action refusée d'une réussie. */
  @Prop({ type: Number, default: null })
  statusCode: number | null;

  /**
   * `false` si la requête s'est soldée par une erreur (4xx/5xx).
   * Pas d'index dédié : cardinalité 2, et toute requête le filtre déjà
   * sous `ecoleId` + `timestamp`. Chaque index supplémentaire se paie à
   * l'écriture, et cette collection encaisse désormais toutes les lectures.
   */
  @Prop({ type: Boolean, default: true })
  success: boolean;

  /** Durée de traitement serveur en millisecondes. */
  @Prop({ type: Number, default: null })
  durationMs: number | null;

  /**
   * Module métier déduit du premier segment de l'URL (`eleves`, `bulletins`,
   * `messages`…). Sert aux statistiques « quels modules sont utilisés ».
   */
  @Prop({ type: String, default: null })
  module: string | null;

  @Prop({ type: String, default: null })
  ipAddress: string | null;

  @Prop({ type: String, default: null })
  userAgent: string | null;

  /**
   * Traçabilité des sessions d'incarnation : l'action métier reste portée
   * par le compte école incarné (`userId`) mais conserve le SUPER_ADMIN
   * qui a ouvert la session.
   */
  @Prop({ type: Boolean, default: false, index: true })
  impersonated: boolean;

  @Prop({ type: String, default: null, index: true })
  impersonationSessionId: string | null;

  @Prop({ type: String, default: null, index: true })
  impersonatedByUserId: string | null;

  @Prop({ type: String, default: null })
  impersonatedByEmail: string | null;

  @Prop({ type: [String], default: [] })
  impersonatedByRoles: string[];

  @Prop({ default: () => new Date() })
  timestamp: Date;

  @Prop({ default: false })
  alerteGeneree: boolean;

  // Classification rétention. `standard` (TTL Mongo 12 mois), `consultation`
  // (TTL Mongo 90 jours via `expiresAt`) vs `disi` (rétention longue, purge
  // applicative). Calculée à l'insertion via `categorieOf(action)`.
  @Prop({
    type: String,
    enum: AuditCategorie,
    default: AuditCategorie.STANDARD,
    index: true,
  })
  categorie: AuditCategorie;

  /**
   * Échéance de purge Mongo, positionnée UNIQUEMENT sur les consultations.
   * Champ dédié (plutôt qu'un second index TTL sur `timestamp`) car MongoDB
   * refuse deux index de même clé ne différant que par leurs options.
   * `null` ⇒ jamais purgé par ce mécanisme.
   */
  @Prop({ type: Date, default: null })
  expiresAt: Date | null;

  // Chaînage append-only. `prevHash` = currentHash de l'entrée précédente
  // du même tenant ; `currentHash` = SHA-256 du payload signifiant + prevHash.
  // Permet à `LogsService.verifyChain()` de détecter toute mutation a posteriori.
  // Les entrées pré-migration ont prevHash/currentHash = null (statut "legacy"),
  // tout comme les consultations (volontairement hors chaîne).
  @Prop({ type: String, default: null })
  prevHash: string | null;

  @Prop({ type: String, default: null, index: true })
  currentHash: string | null;
}

export const JournalAccesSchema = SchemaFactory.createForClass(JournalAcces);

// TTL partiel : purge automatique après 12 mois UNIQUEMENT pour les
// entrées catégorie `standard`. Les entrées DISI sont conservées
// indéfiniment côté Mongo (la purge applicative gérera les 5 ans).
JournalAccesSchema.index(
  { timestamp: 1 },
  {
    expireAfterSeconds: 31_536_000,
    partialFilterExpression: { categorie: AuditCategorie.STANDARD },
  },
);
// TTL des consultations : l'échéance est portée par le document lui-même
// (`expiresAt`), les autres catégories ayant `expiresAt: null` ne sont
// jamais concernées.
JournalAccesSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
// Index de lecture
JournalAccesSchema.index({ ecoleId: 1, userId: 1, timestamp: -1 });
JournalAccesSchema.index({ ecoleId: 1, action: 1, timestamp: -1 });
JournalAccesSchema.index({ ecoleId: 1, categorie: 1, timestamp: -1 });
// Index nécessaire au chaînage : récupérer la dernière entrée chaînée d'un
// tenant (la requête `findOne({ecoleId, categorie: {$ne: consultation}})
// .sort({timestamp: -1})` est consommée par `LogsService.getLastHash()`).
JournalAccesSchema.index({ ecoleId: 1, timestamp: -1 });
