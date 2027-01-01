import { verifierFonctionPersonnel } from '../schools/fonctions-personnel';
import { effectiveCycles } from '../schools/country-profile';
import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hash, compare } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { verifySync as totpVerify, generateSecret } from 'otplib';
import { MfaSecurityService } from './mfa-security.service';
import { schoolRequiresMfa } from './school-mfa-policy';
import { User, UserDocument } from './user.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { genererSlugUniqueUtil } from '../schools/slug.util';
import { assertSchoolNotSuspended } from '../schools/school-access';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { MfaVerifyDto } from './dto/mfa-verify.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { RegisterDto } from './dto/register.dto';
import { TokenBlocklistService } from './token-blocklist.service';
import { isMfaMandatory, isMfaOptional } from './guards/mfa.guard';
import { rolesNonAttribuables } from '../common/roles-policy';
import { TOKEN_USE_ACCESS } from './strategies/jwt.strategy';
import { Role } from '../common/enums/roles.enum';
import { LogsService } from '../logs/logs.service';
import { AdminAuditService } from '../admin/admin-audit.service';
import { ActionLog } from '../logs/journal-acces.schema';

/**
 * Contexte HTTP d'un évènement d'authentification. Transmis par le
 * contrôleur : le service n'a pas accès à la requête Express.
 */
export interface ActeurAuth {
  id: string;
  ecoleId: string | null;
  roles: string[];
}

export interface AuthRequestContext {
  ip?: string | null;
  userAgent?: string | null;
}

const SALT_ROUNDS = 12;
// Le token d'accès est désormais révocable (cf. JwtStrategy, qui consulte la
// blocklist à chaque requête), mais on garde une durée courte en défense en
// profondeur : c'est la fenêtre résiduelle si Redis est indisponible et que
// la blocklist retombe en fallback mémoire. Le renouvellement est
// transparent côté client via la rotation du refresh token (7 jours).
const ACCESS_EXPIRES = '15m';
const ACCESS_EXPIRES_SECONDS = 15 * 60;
const REFRESH_EXPIRES = '7d';
const REFRESH_EXPIRES_SECONDS = 7 * 24 * 60 * 60;
// Durée volontairement courte : un token d'incarnation donne les droits
// ADMIN d'une école à un SUPER_ADMIN sans ressaisie de mot de passe.
// SEC-FIX : TTL d'incarnation réduit de 2 h à 1 h — fenêtre d'accès limitée
// au strict nécessaire pour une intervention de support.
const IMPERSONATION_EXPIRES = '1h';
const IMPERSONATION_EXPIRES_SECONDS = 60 * 60;

/**
 * Durée de vie MAXIMALE d'une session d'incarnation, rotations comprises.
 *
 * Le token d'incarnation dure 1 h, mais un `refresh` en réémettait un autre
 * d'1 h, indéfiniment : le plafond était décoratif, une session de support
 * pouvait courir des semaines. On horodate donc le début de session dans le
 * token (`impersonation_started_at`) et on refuse tout rafraîchissement au-delà
 * de cette borne — le SUPER_ADMIN doit réincarner explicitement (ce qui
 * rejournalise un SCHOOL.IMPERSONATE).
 */
const IMPERSONATION_MAX_SESSION_SECONDS = 8 * 60 * 60;
const INSTITUTIONAL_ROLES = [
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.SUPERVISEUR_DRENA,
  Role.SUPERVISEUR_IEPP,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
  Role.DREN,
  Role.DRH,
  Role.DAFP,
  Role.DESPS,
  Role.DPFC,
  Role.DECO,
  Role.DELC,
  Role.DOB,
  Role.DMOSS,
  Role.DVS,
  Role.DTSI,
];
const SCHOOL_STAFF_ROLES = [
  Role.DIRECTEUR,
  Role.ADMIN,
  Role.ENSEIGNANT,
  Role.ATSEM,
  Role.SURVEILLANT,
  Role.GESTIONNAIRE_CANTINE,
  Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE,
];

export interface RegisterCaller {
  roles: string[];
  ecoleId?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface ImpersonationCaller {
  readOnly?: boolean;
  userId: string;
  email: string;
  roles: string[];
}

@Injectable()
export class AuthService {
  private readonly jwtSecret: string;

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private config: ConfigService,
    private jwtService: JwtService,
    private blocklist: TokenBlocklistService,
    private logs: LogsService,
    private adminAudit: AdminAuditService,
    private mfaSecurity: MfaSecurityService,
    private readonly liens: ResponsablesLiesService,
  ) {
    this.jwtSecret = this.config.getOrThrow<string>('JWT_SECRET');
  }

  // ── Inscription (ADMIN/DIRECTEUR d'école, ou SUPER_ADMIN) ────────────────
  /**
   * SEC-FIX : l'autorisation est appliquée ici, côté service, et non plus
   * seulement dans le contrôleur — deux garde-fous indépendants du DTO
   * fourni par le client :
   *   1. Un appelant non SUPER_ADMIN ne peut créer que des comptes rattachés
   *      à SA PROPRE école (ecoleId forcé, jamais celui du body).
   *   2. Un appelant non SUPER_ADMIN ne peut attribuer que des rôles école
   *      (PARENT/ENSEIGNANT/ATSEM/DIRECTEUR/ADMIN) — jamais SUPER_ADMIN ni
   *      un rôle institutionnel (tutelle), même si le body le demande.
   */
  async register(dto: RegisterDto, caller: RegisterCaller) {
    const callerIsSuperAdmin = caller.roles.includes(Role.SUPER_ADMIN);

    if (!callerIsSuperAdmin) {
      if (!caller.ecoleId) {
        throw new ForbiddenException('Aucune école associée à ce compte');
      }
      dto.ecoleId = caller.ecoleId;

      const disallowed = rolesNonAttribuables(dto.roles, false);
      if (disallowed.length > 0) {
        throw new ForbiddenException(
          `Rôle(s) non autorisé(s) pour cet appelant : ${disallowed.join(', ')}`,
        );
      }
    }

    if (dto.fonctionPersonnel != null) {
      await verifierFonctionPersonnel(this.schoolModel, dto.ecoleId, dto.roles, dto.fonctionPersonnel);
    }
    const exists = await this.userModel.findOne({
      email: dto.email.trim().toLowerCase(),
      ecoleId: dto.ecoleId ?? null,
    });
    if (exists)
      throw new ConflictException('Un compte existe déjà pour cet email');

    const passwordHash = await hash(dto.password, SALT_ROUNDS);
    const user = await this.userModel.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      roles: dto.roles,
      ...(dto.fonctionPersonnel && { fonctionPersonnel: dto.fonctionPersonnel }),
      ecoleId: dto.ecoleId,
      nom: dto.nom ?? null,
      prenom: dto.prenom ?? null,
      mfaSecret: null,
      // Le mot de passe est choisi par l'appelant (ADMIN/DIRECTEUR/SUPER_ADMIN),
      // pas par le titulaire du compte : changement forcé à la 1ère connexion.
      mustChangePassword: true,
    });

    return {
      userId: user._id.toString(),
      email: user.email,
      roles: user.roles,
    };
  }

  // ── Connexion ────────────────────────────────────────────────────────────
  async login(dto: LoginDto, ctx: AuthRequestContext = {}) {
    const email = dto.email.trim().toLowerCase();
    const filter: { email: string; ecoleId?: string | null } = { email };
    if (dto.portal === 'ecole') {
      if (!dto.schoolId)
        throw new UnauthorizedException('Portail école requis');
      filter.ecoleId = dto.schoolId;
    } else if (dto.portal === 'ministere') {
      filter.ecoleId = null;
    }
    // Une seule lecture pour le mode historique sans portail : ne jamais
    // choisir arbitrairement un compte si l'adresse désigne plusieurs écoles.
    const candidates = await this.userModel.find(filter).limit(2);
    if (candidates.length > 1) {
      throw new UnauthorizedException(
        'Connectez-vous depuis le portail de votre école ou de la plateforme.',
      );
    }
    const user = candidates[0];
    if (!user) {
      await this.journaliserAuth(ActionLog.LOGIN_FAILED, null, email, ctx, {
        motif: 'compte inconnu',
      });
      throw new UnauthorizedException('Identifiants invalides');
    }

    const valid = await compare(dto.password, user.passwordHash);
    if (!valid) {
      await this.journaliserAuth(
        ActionLog.LOGIN_FAILED,
        AuthService.acteurDe(user),
        email,
        ctx,
        { motif: 'mot de passe invalide' },
      );
      throw new UnauthorizedException('Identifiants invalides');
    }

    try {
      this.assertLoginPortal(user, dto);
    } catch (err) {
      await this.journaliserAuth(
        ActionLog.LOGIN_FAILED,
        AuthService.acteurDe(user),
        email,
        ctx,
        { motif: 'portail non autorisé', audience: dto.audience ?? null },
      );
      throw err;
    }

    const tokens = await this.issueTokens(user);
    await this.enregistrerConnexion(user, email, ctx);
    return tokens;
  }

  /**
   * Trace une connexion réussie : entrée d'audit (source probante) ET
   * dénormalisation sur le compte (`derniereConnexion`, `nbConnexions`) pour
   * répondre sans agrégation à « qui utilise l'application, et quand ? ».
   */
  private static acteurDe(user: UserDocument): ActeurAuth {
    return {
      id: user._id.toString(),
      ecoleId: user.ecoleId ?? null,
      roles: user.roles ?? [],
    };
  }

  private async enregistrerConnexion(
    user: UserDocument,
    email: string,
    ctx: AuthRequestContext,
  ): Promise<void> {
    await this.journaliserAuth(
      ActionLog.LOGIN,
      AuthService.acteurDe(user),
      email,
      ctx,
    );
    try {
      await this.userModel.updateOne(
        { _id: user._id },
        { $set: { derniereConnexion: new Date() }, $inc: { nbConnexions: 1 } },
      );
    } catch (err) {
      console.error('[AuthService] échec MAJ derniereConnexion :', err);
    }
  }

  /**
   * Journalise un évènement d'authentification. Les comptes rattachés à un
   * établissement alimentent la chaîne du tenant (`journal_acces`) ; les
   * acteurs hors école (SUPER_ADMIN, profils institutionnels) et les
   * tentatives sur un e-mail inconnu vont dans la chaîne plateforme
   * (`admin_audit`), seule capable de les accueillir sans `ecoleId`.
   *
   * N'échoue jamais : un défaut de journalisation ne doit pas empêcher
   * quelqu'un de se connecter, ni masquer la vraie cause d'un refus.
   */
  private async journaliserAuth(
    action: ActionLog.LOGIN | ActionLog.LOGIN_FAILED | ActionLog.LOGOUT,
    acteur: ActeurAuth | null,
    email: string,
    ctx: AuthRequestContext,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    try {
      const ecoleId = acteur?.ecoleId ?? null;
      if (acteur && ecoleId) {
        await this.logs.logAudit(action, `auth:${action.toLowerCase()}`, {
          userId: acteur.id,
          userEmail: email,
          roles: acteur.roles,
          ecoleId,
          resourceId: acteur.id,
          details: Object.keys(metadata).length
            ? JSON.stringify(metadata)
            : undefined,
          method: 'POST',
          success: action !== ActionLog.LOGIN_FAILED,
          module: 'auth',
          ipAddress: ctx.ip ?? undefined,
          userAgent: ctx.userAgent ?? undefined,
        });
        return;
      }
      await this.adminAudit.log({
        actorId: acteur?.id ?? 'inconnu',
        actorEmail: email,
        actorRoles: acteur?.roles ?? [],
        action: `AUTH.${action}`,
        targetId: acteur?.id ?? null,
        targetLabel: email,
        metadata,
        ip: ctx.ip ?? null,
        userAgent: ctx.userAgent ?? null,
      });
    } catch (err) {
      console.error('[AuthService] échec journalisation auth :', err);
    }
  }

  // ── Incarnation d'établissement (SUPER_ADMIN → ADMIN/DIRECTEUR) ─────────
  /**
   * Permet à un SUPER_ADMIN déjà authentifié d'accéder à un établissement
   * avec les droits de son compte administrateur réel, sans ressaisir de
   * mot de passe. Le token émis est scellé sur ce compte (traçabilité
   * inchangée pour les modules métier) et volontairement court (2h).
   * L'appelant (AuthController) journalise chaque incarnation.
   */
  async impersonateEcoleAdmin(
    ecoleId: string,
    caller?: ImpersonationCaller,
  ): Promise<{
    access_token: string;
    refresh_token: string;
    expires_in: number;
    impersonationSessionId: string;
    ecole: { id: string; nom: string };
    adminUser: {
      id: string;
      email: string;
      nom: string | null;
      prenom: string | null;
      roles: Role[];
    };
  }> {
    const school = await this.schoolModel.findById(ecoleId).lean().exec();
    if (!school) throw new NotFoundException('Établissement introuvable');

    const ecoleIdStr = school._id.toString();
    const schoolContext = await this.resolveSchoolContext(ecoleIdStr);
    const adminUser =
      (await this.userModel.findOne({
        ecoleId: ecoleIdStr,
        roles: Role.DIRECTEUR,
      })) ??
      (await this.userModel.findOne({
        ecoleId: ecoleIdStr,
        roles: Role.ADMIN,
      }));

    if (!adminUser) {
      throw new NotFoundException(
        "Aucun compte administrateur actif pour cet établissement — impossible d'y accéder en tant qu'admin.",
      );
    }

    const userId = adminUser._id.toString();
    const impersonationSessionId = randomUUID();
    const startedAt = Math.floor(Date.now() / 1000);
    const accessPayload = {
      sub: userId,
      email: adminUser.email,
      token_use: TOKEN_USE_ACCESS,
      prenom: adminUser.prenom ?? null,
      nom: adminUser.nom ?? null,
      realm_access: { roles: adminUser.roles },
      // Le SUPER_ADMIN qui incarne est déjà authentifié + habilité en amont ;
      // on ne réimpose pas un parcours MFA ni un changement de mot de passe
      // sur le compte incarné (session de support, transitoire).
      mfa_verified: true,
      mfa_setup_required: false,
      must_change_password: false,
      ecole_id: adminUser.ecoleId,
      ...schoolContext,
      scope_iepp: null,
      scope_region: null,
      institutional_profile: null,
      is_demo: adminUser.isDemo ?? false,
      impersonated: true,
      impersonation_session_id: impersonationSessionId,
      impersonated_by_user_id: caller?.userId ?? null,
      impersonated_by_email: caller?.email ?? null,
      impersonated_by_roles: caller?.roles ?? [],
      auth_time: startedAt,
      impersonation_started_at: startedAt,
      impersonation_read_only: caller?.readOnly ?? true,
      jti: randomUUID(),
    };

    const refreshPayload = {
      sub: userId,
      type: 'refresh',
      jti: randomUUID(),
      impersonated: true,
      impersonation_session_id: impersonationSessionId,
      impersonated_by_user_id: caller?.userId ?? null,
      impersonated_by_email: caller?.email ?? null,
      auth_time: startedAt,
      impersonation_started_at: startedAt,
      impersonation_read_only: caller?.readOnly ?? true,
    };

    const access_token = this.jwtService.sign(accessPayload, {
      expiresIn: IMPERSONATION_EXPIRES,
    });
    const refresh_token = this.jwtService.sign(refreshPayload, {
      secret: this.jwtSecret,
      expiresIn: IMPERSONATION_EXPIRES,
    });

    return {
      access_token,
      refresh_token,
      expires_in: IMPERSONATION_EXPIRES_SECONDS,
      impersonationSessionId,
      ecole: { id: ecoleIdStr, nom: school.nom },
      adminUser: {
        id: userId,
        email: adminUser.email,
        nom: adminUser.nom ?? null,
        prenom: adminUser.prenom ?? null,
        roles: adminUser.roles,
      },
    };
  }

  // ── Rafraîchissement du token ────────────────────────────────────────────
  async refresh(dto: RefreshTokenDto) {
    let payload: {
      sub: string;
      type?: string;
      jti?: string;
      auth_time?: number;
      impersonated?: boolean;
      impersonation_read_only?: boolean;
      impersonation_session_id?: string | null;
      impersonated_by_user_id?: string | null;
      impersonated_by_email?: string | null;
      impersonation_started_at?: number | null;
      iat?: number;
      exp?: number;
      mfa_verified?: boolean;
      mfa_required?: boolean;
    };
    try {
      payload = this.jwtService.verify(dto.refresh_token as string, {
        secret: this.jwtSecret,
      });
    } catch {
      throw new UnauthorizedException('Refresh token invalide ou expiré');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Token invalide');
    }

    // SEC-09 : refuser si le JTI est blocklisté (logout ou rotation précédente)
    if (payload.jti && (await this.blocklist.isRevoked(payload.jti))) {
      throw new UnauthorizedException('Refresh token révoqué');
    }

    // SEC-09 : refuser si tous les tokens du user ont été révoqués globalement
    const cutoffMs = await this.blocklist.getUserRevocationCutoff(payload.sub);
    if (cutoffMs > 0 && payload.iat && payload.iat * 1000 < cutoffMs) {
      throw new UnauthorizedException('Refresh token révoqué (compte)');
    }

    const user = await this.userModel.findById(payload.sub);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');

    // Rotation : on blocklist immédiatement l'ancien JTI pour qu'un attaquant
    // qui aurait intercepté le token ne puisse pas l'utiliser deux fois.
    if (payload.jti && payload.exp) {
      const ttl = Math.max(0, payload.exp - Math.floor(Date.now() / 1000));
      await this.blocklist.revoke(payload.jti, ttl);
    }

    if (payload.impersonated) {
      // L'habilitation de l'INCARNANT n'était vérifiée qu'à l'entrée en
      // incarnation. Un super-admin rétrogradé, suspendu ou parti gardait donc
      // la main sur l'établissement tant qu'il rafraîchissait. On la revalide à
      // chaque rotation, sur l'état RÉEL du compte en base.
      const incarnantId = payload.impersonated_by_user_id;
      if (!incarnantId) {
        throw new UnauthorizedException('Incarnation sans incarnant identifié');
      }
      const incarnant = await this.userModel.findById(incarnantId);
      if (!incarnant?.roles?.includes(Role.SUPER_ADMIN)) {
        throw new UnauthorizedException(
          "Incarnation révoquée : l'incarnant n'est plus super-administrateur.",
        );
      }

      // Borne dure : sans elle, le plafond d'1 h se repoussait à l'infini.
      const now = Math.floor(Date.now() / 1000);
      const debut = payload.impersonation_started_at ?? now;
      if (now - debut > IMPERSONATION_MAX_SESSION_SECONDS) {
        throw new UnauthorizedException(
          "Session d'incarnation expirée : ré-incarnez l'établissement.",
        );
      }

      return this.issueImpersonationTokens(user, {
        readOnly: payload.impersonation_read_only ?? true,
        sessionId: payload.impersonation_session_id ?? randomUUID(),
        impersonatedByUserId: incarnantId,
        impersonatedByEmail: payload.impersonated_by_email ?? null,
        // Rechargés depuis la base : la rotation perdait `impersonated_by_roles`
        // (absent du refresh token), ce qui dégradait la piste d'audit dès le
        // premier rafraîchissement.
        impersonatedByRoles: incarnant.roles ?? [],
        startedAt: debut,
      });
    }

    // Régime recalculé sur l'état RÉEL du compte : rôle actuel ET préférence
    // actuelle. Se contenter du rôle rendait `mfaVerified: false` à un ADMIN
    // ayant désactivé la MFA (son ancien refresh token porte
    // `mfa_required: false`), qui se retrouvait bloqué par MfaGuard dès la
    // première rotation de jeton.
    const { requiresMfa: currentRequiresMfa } =
      await this.resolveMfaRegime(user);
    const preserveVerifiedMfa =
      currentRequiresMfa &&
      payload.mfa_required === true &&
      payload.mfa_verified === true;

    return this.issueTokens(user, {
      mfaVerified: currentRequiresMfa ? preserveVerifiedMfa : undefined,
      authTime: payload.auth_time ?? 0,
    });
  }

  /**
   * Déconnexion : on blocklist le refresh token ET le token d'accès présenté.
   *
   * Ne révoquer que le refresh laissait l'accès ouvert jusqu'à l'expiration
   * du token courant — sur une tablette partagée, l'utilisateur suivant
   * pouvait rejouer le token de son prédécesseur. On ne révoque en revanche
   * que CETTE session : les autres appareils de l'utilisateur restent
   * connectés (c'est `revokeAllForUser` qui coupe tout).
   */
  async logout(
    refreshToken?: string,
    accessToken?: { jti: string | null; exp: number | null },
    acteur?: {
      userId?: string | null;
      email?: string | null;
      ecoleId?: string | null;
      roles?: string[];
    },
    ctx: AuthRequestContext = {},
  ): Promise<void> {
    const now = Math.floor(Date.now() / 1000);

    if (acteur?.userId) {
      await this.journaliserAuth(
        ActionLog.LOGOUT,
        {
          id: acteur.userId,
          ecoleId: acteur.ecoleId ?? null,
          roles: acteur.roles ?? [],
        },
        acteur.email ?? 'inconnu',
        ctx,
      );
    }

    if (accessToken?.jti && accessToken.exp) {
      await this.blocklist.revoke(
        accessToken.jti,
        Math.max(0, accessToken.exp - now),
      );
    }

    if (!refreshToken) return;
    try {
      const payload = this.jwtService.verify<{ jti?: string; exp?: number }>(
        refreshToken,
        {
          secret: this.jwtSecret,
        },
      );
      if (payload.jti && payload.exp) {
        await this.blocklist.revoke(
          payload.jti,
          Math.max(0, payload.exp - now),
        );
      }
    } catch {
      // Token déjà invalide → rien à faire côté serveur
    }
  }

  /**
   * Révoque l'ensemble des refresh tokens d'un utilisateur (compromission,
   * licenciement, désactivation de compte). Endpoint admin.
   *
   * SEC-FIX : seul le SUPER_ADMIN peut révoquer globalement les sessions.
   * Même un ADMIN d'école est refusé : la révocation globale est une action
   * plateforme qui peut interrompre l'accès d'utilisateurs hors périmètre.
   */
  async revokeAllForUser(
    userId: string,
    caller: RegisterCaller,
  ): Promise<void> {
    if (!caller.roles.includes(Role.SUPER_ADMIN)) {
      throw new ForbiddenException(
        'Seul le super-administrateur peut révoquer les sessions.',
      );
    }
    await this.blocklist.revokeAllForUser(userId);
  }

  // ── Vérification TOTP ────────────────────────────────────────────────────
  verifyTotp(dto: MfaVerifyDto, secret: string): { mfaVerified: boolean } {
    if (typeof dto.totp_code === 'string' && /^\d{6}$/.test(dto.totp_code)) {
      try {
        const result = totpVerify({
          token: dto.totp_code,
          secret,
          algorithm: 'sha1',
          digits: 6,
          period: 30,
          // Une tranche de part et d’autre pour la saisie et le décalage d’horloge.
          epochTolerance: 30,
        });
        if (result.valid === true) return { mfaVerified: true };
      } catch {
        // Secret ou jeton malformé : échec fermé, sans exposer de détail sensible.
      }
    }
    throw new BadRequestException('Code TOTP invalide');
  }

  async verifyMfaForUser(
    userId: string,
    dto: MfaVerifyDto,
  ): Promise<AuthTokenResponse> {
    if (dto.user_id && dto.user_id !== userId) {
      throw new ForbiddenException('Code MFA non valide pour ce compte');
    }

    const user = await this.userModel.findById(userId);
    if (!user?.mfaSecret) {
      throw new BadRequestException('MFA non configurée pour ce compte');
    }

    if (Boolean(dto.totp_code) === Boolean(dto.recovery_code))
      throw new BadRequestException(
        'Fournissez un code TOTP ou un code de récupération',
      );
    if (dto.recovery_code)
      await this.mfaSecurity.consumeRecoveryCode(userId, dto.recovery_code);
    else this.verifyTotp(dto, this.mfaSecurity.reveal(userId, user.mfaSecret));
    await this.revokePresentedRefreshToken(dto.refresh_token, userId);
    return this.issueTokens(user, { mfaVerified: true });
  }

  /**
   * POST /auth/change-password — self-service. Sert à la fois au changement
   * volontaire ET au parcours de réinitialisation forcée à la 1ère connexion
   * (`mustChangePassword`, cf. User.mustChangePassword) : c'est le SEUL
   * endpoint qui fait retomber ce flag à false.
   *
   * Le mot de passe actuel est revérifié ici même si l'appelant vient de
   * s'authentifier : défense en profondeur sur un appareil resté connecté.
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    context: { mfaVerified: boolean },
  ): Promise<AuthTokenResponse> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');

    const valid = await compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Mot de passe actuel incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new ConflictException(
        'Le nouveau mot de passe doit être différent de l’actuel.',
      );
    }

    user.passwordHash = await hash(dto.newPassword, SALT_ROUNDS);
    user.mustChangePassword = false;
    await user.save();

    // Rotation du refresh token présenté : la session en cours continue,
    // avec des jetons frais (must_change_password=false), sans nouvelle
    // saisie des identifiants.
    await this.revokePresentedRefreshToken(dto.refresh_token, userId);
    return this.issueTokens(user, { mfaVerified: context.mfaVerified });
  }

  private async revokePresentedRefreshToken(
    refreshToken: string | undefined,
    userId: string,
  ): Promise<void> {
    if (!refreshToken) return;

    let payload: { sub?: string; type?: string; jti?: string; exp?: number };
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.jwtSecret,
      });
    } catch {
      return;
    }

    if (payload.type !== 'refresh' || payload.sub !== userId) return;
    if (!payload.jti || !payload.exp) return;

    const ttl = Math.max(0, payload.exp - Math.floor(Date.now() / 1000));
    await this.blocklist.revoke(payload.jti, ttl);
  }

  generateTotpSecret(): { secret: string; otpauthUrl: string } {
    const secret = generateSecret();
    const otpauthUrl = `otpauth://totp/Doniso:user?secret=${secret}&issuer=Doniso`;
    return { secret, otpauthUrl };
  }

  /**
   * SEC-08 — Étape 1/2 : génère un secret TOTP éphémère et l'URL otpauth
   * à scanner par l'app authenticator. Le secret est stocké en attente
   * sur le user (champ `pendingMfaSecret`) ; il ne devient `mfaSecret`
   * effectif qu'après validation par `activateMfa`.
   */
  async enrollMfa(
    userId: string,
  ): Promise<{ otpauthUrl: string; manualKey: string }> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');
    if (user.mfaSecret)
      throw new ConflictException(
        'La MFA est déjà active. Utilisez votre entrée DONISO existante ou la procédure de récupération.',
      );
    let secret = user.pendingMfaSecret;
    if (!secret) {
      const proposed = this.mfaSecurity.protect(userId, generateSecret());
      // La première demande gagne : une seconde page ne remplace pas le QR déjà scanné.
      await this.userModel.updateOne(
        { _id: userId, pendingMfaSecret: null, mfaSecret: null },
        { $set: { pendingMfaSecret: proposed } },
      );
      const current = await this.userModel.findById(userId);
      secret = current?.pendingMfaSecret ?? null;
      if (!secret)
        throw new ConflictException(
          'L’enrôlement MFA a changé. Rechargez la page de sécurité.',
        );
    }
    secret = this.mfaSecurity.reveal(userId, secret);
    const space = user.ecoleId
      ? ((await this.resolveSchoolContext(user.ecoleId)).ecole_slug ?? user.ecoleId)
      : 'plateforme';
    const label = encodeURIComponent(`${space} - ${user.email}`);
    const otpauthUrl = `otpauth://totp/Doniso:${label}?secret=${secret}&issuer=Doniso&algorithm=SHA1&digits=6&period=30`;
    return { otpauthUrl, manualKey: secret };
  }

  /**
   * SEC-08 — Étape 2/2 : l'utilisateur a scanné le QR, fournit un code
   * TOTP. Si valide, on déplace pendingMfaSecret → mfaSecret.
   */
  async activateMfa(
    userId: string,
    code: string,
  ): Promise<{ activated: true; recoveryCodes: string[] }> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');
    if (user.mfaSecret) throw new ConflictException('La MFA est déjà active');
    const pending = user.pendingMfaSecret;
    if (!pending)
      throw new BadRequestException('Aucun enrôlement MFA en cours');

    const secret = this.mfaSecurity.reveal(userId, pending);
    this.verifyTotp({ totp_code: code }, secret);
    const recovery = this.mfaSecurity.newRecoveryCodes(userId);

    const activation = await this.userModel.updateOne(
      { _id: userId, pendingMfaSecret: pending, mfaSecret: null },
      {
        // `mfaEnabled` grave le choix : pour un rôle où la MFA est facultative,
        // activer un secret VAUT opt-in, et l'opt-in survit à la déconnexion.
        $set: {
          mfaSecret: this.mfaSecurity.protect(userId, secret),
          mfaEnabled: true,
          mfaRecoveryHashes: recovery.hashes,
        },
        $unset: { pendingMfaSecret: '' },
      },
    );
    if (activation.modifiedCount !== 1)
      throw new ConflictException(
        'L’enrôlement MFA a changé. Rechargez la page de sécurité.',
      );
    await this.blocklist.revokeAllForUser(userId);
    return { activated: true, recoveryCodes: recovery.codes };
  }

  /**
   * Désactivation du second facteur — refusée aux rôles où la MFA est
   * obligatoire, et conditionnée à un code TOTP valide : une session déjà
   * ouverte (poste non verrouillé, jeton dérobé) ne doit pas suffire à
   * retirer la protection du compte.
   *
   * Le secret est effacé en même temps que la préférence : une réactivation
   * repasse par un enrôlement complet, plutôt que de laisser dormir en base
   * un secret inutilisé mais toujours valide.
   */
  async disableMfa(userId: string, code: string): Promise<{ disabled: true }> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');

    const { mandatory, configured } = await this.resolveMfaRegime(user);
    if (mandatory) {
      throw new ForbiddenException(
        'La double authentification est obligatoire pour votre rôle : elle ne peut pas être désactivée.',
      );
    }
    if (!configured || !user.mfaSecret) {
      throw new BadRequestException(
        "La double authentification n'est pas active sur ce compte",
      );
    }

    this.verifyTotp(
      { totp_code: code },
      this.mfaSecurity.reveal(userId, user.mfaSecret),
    );

    await this.userModel.updateOne(
      { _id: userId },
      {
        $set: { mfaEnabled: false, mfaSecret: null, mfaRecoveryHashes: [] },
        $unset: { pendingMfaSecret: '' },
      },
    );
    await this.blocklist.revokeAllForUser(userId);
    return { disabled: true };
  }

  /**
   * État du second facteur pour l'écran de profil. Le JWT porte bien
   * `mfa_verified` et `mfa_setup_required`, mais ni l'un ni l'autre ne dit si
   * la MFA est imposée par le rôle ou laissée au choix — c'est pourtant ce
   * qui détermine si la case est cochable ou verrouillée.
   */
  async getMfaStatus(userId: string): Promise<{
    enabled: boolean;
    mandatory: boolean;
    canChoose: boolean;
    canDisable: boolean;
  }> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable');

    const { mandatory, optional, configured } =
      await this.resolveMfaRegime(user);
    return {
      enabled: configured,
      mandatory,
      canChoose: optional,
      canDisable: !mandatory && configured,
    };
  }

  async regenerateMfaRecoveryCodes(
    userId: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.userModel.findById(userId);
    if (!user?.mfaSecret)
      throw new BadRequestException('MFA non configurée pour ce compte');
    this.verifyTotp(
      { totp_code: code },
      this.mfaSecurity.reveal(userId, user.mfaSecret),
    );
    const recovery = this.mfaSecurity.newRecoveryCodes(userId);
    const result = await this.userModel.updateOne(
      { _id: userId, mfaSecret: user.mfaSecret },
      { $set: { mfaRecoveryHashes: recovery.hashes } },
    );
    if (result.modifiedCount !== 1)
      throw new ConflictException('La configuration MFA a changé');
    return { recoveryCodes: recovery.codes };
  }

  /**
   * Résout le slug d'URL de l'école d'un utilisateur, en le générant à la
   * volée (backfill paresseux) si l'établissement n'en a pas encore —
   * cas des écoles créées avant l'introduction du module de redirection
   * multi-tenant (`ladoniso.ci/:slug/logiciel/**`).
   */
  private async resolveSchoolContext(ecoleId: string | null) {
    const empty = { ecole_slug: null, ecole_pays: null, annee_scolaire_active: null };
    if (!ecoleId) return empty;
    const school = await this.schoolModel.findById(ecoleId).exec();
    assertSchoolNotSuspended(school);
    if (!school) return empty;
    if (!school.slug) {
      school.slug = await genererSlugUniqueUtil(this.schoolModel, school.nom);
      await school.save();
    }
    return {
      ecole_slug: school.slug,
      ecole_pays: school.pays ?? null,
      ecole_cycles: effectiveCycles(school),
      cp_en_deux_ans: school.cpEnDeuxAns === true,
      annee_scolaire_active: school.anneeScolaireActive ?? null,
    };
  }

  /**
   * Régime MFA effectif d'un compte : croise le rôle (imposé / au choix) avec
   * la préférence conservée. Source unique de vérité — l'émission des jetons
   * ET le rafraîchissement doivent en dépendre, faute de quoi un compte ayant
   * renoncé à la MFA se voyait refuser `mfaVerified` au premier refresh et
   * restait bloqué sur toutes les routes protégées par MfaGuard.
   */
  private async resolveMfaRegime(user: UserDocument): Promise<{
    mandatory: boolean;
    optional: boolean;
    configured: boolean;
    requiresMfa: boolean;
    setupRequired: boolean;
  }> {
    const roles = user.roles ?? [];
    const school = user.ecoleId
      ? await this.schoolModel.findById(user.ecoleId).exec()
      : null;
    const mandatory =
      isMfaMandatory(roles) ||
      schoolRequiresMfa(roles, school?.mfaRequiredRoles);
    const optional = !mandatory && isMfaOptional(roles);
    const configured = !!user.mfaSecret;

    // Deux garde-fous sur la branche « au choix » :
    //  - `configured` est exigé : une préférence restée à true alors que le
    //    secret a disparu (incident, restauration partielle) rendrait le
    //    compte inutilisable — MFA exigée sans moyen de produire un code.
    //  - `!== false` et non `=== true` : les comptes enrôlés AVANT
    //    l'introduction du champ n'ont pas d'attribut `mfaEnabled`. Les lire
    //    comme un refus désactiverait silencieusement la MFA de tous les
    //    administrateurs déjà protégés. Seule une désactivation explicite,
    //    qui écrit `false` et efface le secret, éteint la contrainte.
    const optedIn = optional && configured && user.mfaEnabled !== false;

    return {
      mandatory,
      optional,
      configured,
      requiresMfa: mandatory || optedIn,
      // L'onboarding n'est forcé que là où la MFA est obligatoire : un rôle
      // au choix ne doit jamais être redirigé d'office vers l'enrôlement.
      setupRequired: mandatory && !configured,
    };
  }

  // ── Méthode privée — émission des tokens ─────────────────────────────────
  private async issueTokens(
    user: UserDocument,
    options: { mfaVerified?: boolean; authTime?: number } = {},
  ): Promise<AuthTokenResponse> {
    const userId = user._id.toString();

    // SEC-08 : si le rôle exige MFA et que le secret n'est PAS configuré,
    // le JWT indique explicitement que l'onboarding MFA est requis. Les
    // endpoints sensibles protégés par MfaGuard restent bloqués tant que
    // l'enrôlement et la vérification TOTP ne sont pas terminés.
    const rolesArr = user.roles ?? [];
    const { requiresMfa, setupRequired: mfaSetupRequired } =
      await this.resolveMfaRegime(user);
    const mfaVerified = options.mfaVerified ?? !requiresMfa;
    const schoolContext = await this.resolveSchoolContext(user.ecoleId);

    const accessPayload = {
      sub: userId,
      email: user.email,
      // Revendication d'usage : seul un jeton `access` ouvre l'API. Sans elle,
      // un refresh token ou un lien de partage public (mêmes secret et `sub`)
      // était accepté comme jeton d'accès (cf. JwtStrategy).
      token_use: TOKEN_USE_ACCESS,
      prenom: user.prenom ?? null,
      nom: user.nom ?? null,
      realm_access: { roles: rolesArr },
      /*
       * Le RÉGIME voyage avec le jeton, plutôt que d'être redéduit des rôles
       * par le garde. Depuis que la MFA est un choix ouvert à tous, le rôle ne
       * dit plus si elle s'applique : seul le compte le sait, et c'est ici
       * qu'on le fige.
       */
      auth_time: options.authTime ?? Math.floor(Date.now() / 1000),
      supervision_console_password_required:
        this.config.get<string>('SUPERVISION_CONSOLE_PASSWORD_REQUIRED') !==
        'false',
      mfa_required: requiresMfa,
      mfa_verified: mfaVerified,
      mfa_setup_required: mfaSetupRequired, // flag pour le frontend
      must_change_password: user.mustChangePassword ?? false,
      ecole_id: user.ecoleId,
      ...schoolContext,
      scope_iepp: user.scopeIepp ?? null,
      scope_region: user.scopeRegion ?? null,
      institutional_profile: user.institutionalProfileCode ?? null,
      is_demo: user.isDemo ?? false,
      // Un JTI sur le token d'ACCÈS aussi : sans lui, le logout ne pouvait
      // révoquer que le refresh token et l'accès restait ouvert jusqu'à
      // expiration.
      jti: randomUUID(),
    };

    // SEC-09 : un JTI unique par refresh token autorise la révocation ciblée.
    // `randomUUID` est natif Node (Web Crypto) — pas de dépendance ESM.
    const refreshPayload = {
      sub: userId,
      type: 'refresh',
      // mfa_verified n'est réutilisable au refresh que si ce token a été
      // émis dans une session où le MFA était réellement requis. Sinon un
      // compte non sensible promu ensuite vers un rôle sensible pourrait
      // hériter d'un ancien verified purement UX.
      auth_time: options.authTime ?? Math.floor(Date.now() / 1000),
      supervision_console_password_required:
        this.config.get<string>('SUPERVISION_CONSOLE_PASSWORD_REQUIRED') !==
        'false',
      mfa_required: requiresMfa,
      mfa_verified: mfaVerified,
      jti: randomUUID(),
    };

    const access_token = this.jwtService.sign(accessPayload, {
      expiresIn: ACCESS_EXPIRES,
    });
    const refresh_token = this.jwtService.sign(refreshPayload, {
      secret: this.jwtSecret,
      expiresIn: REFRESH_EXPIRES,
    });

    return { access_token, refresh_token, expires_in: ACCESS_EXPIRES_SECONDS };
  }

  private async issueImpersonationTokens(
    adminUser: UserDocument,
    ctx: {
      readOnly?: boolean;
      sessionId: string;
      impersonatedByUserId: string | null;
      impersonatedByEmail: string | null;
      impersonatedByRoles?: string[];
      /** Début de la session d'incarnation (epoch s) — borne la durée totale. */
      startedAt: number;
    },
  ) {
    const userId = adminUser._id.toString();
    const schoolContext = await this.resolveSchoolContext(adminUser.ecoleId);
    const accessPayload = {
      sub: userId,
      email: adminUser.email,
      token_use: TOKEN_USE_ACCESS,
      prenom: adminUser.prenom ?? null,
      nom: adminUser.nom ?? null,
      realm_access: { roles: adminUser.roles },
      mfa_verified: true,
      mfa_setup_required: false,
      must_change_password: false,
      ecole_id: adminUser.ecoleId,
      ...schoolContext,
      scope_iepp: null,
      scope_region: null,
      institutional_profile: null,
      is_demo: adminUser.isDemo ?? false,
      impersonated: true,
      impersonation_session_id: ctx.sessionId,
      impersonated_by_user_id: ctx.impersonatedByUserId,
      impersonated_by_email: ctx.impersonatedByEmail,
      impersonated_by_roles: ctx.impersonatedByRoles ?? [],
      auth_time: ctx.startedAt,
      impersonation_started_at: ctx.startedAt,
      impersonation_read_only: ctx.readOnly ?? true,
      jti: randomUUID(),
    };
    const refreshPayload = {
      sub: userId,
      type: 'refresh',
      jti: randomUUID(),
      impersonated: true,
      impersonation_session_id: ctx.sessionId,
      impersonated_by_user_id: ctx.impersonatedByUserId,
      impersonated_by_email: ctx.impersonatedByEmail,
      // Sans cette date dans le REFRESH token, la borne de session serait
      // repartie de zéro à chaque rotation.
      auth_time: ctx.startedAt,
      impersonation_started_at: ctx.startedAt,
      impersonation_read_only: ctx.readOnly ?? true,
    };
    return {
      access_token: this.jwtService.sign(accessPayload, {
        expiresIn: IMPERSONATION_EXPIRES,
      }),
      refresh_token: this.jwtService.sign(refreshPayload, {
        secret: this.jwtSecret,
        expiresIn: IMPERSONATION_EXPIRES,
      }),
      expires_in: IMPERSONATION_EXPIRES_SECONDS,
    };
  }

  private assertLoginPortal(user: UserDocument, dto: LoginDto): void {
    if (!dto.portal) return;

    const roles = user.roles ?? [];
    const isInstitutional = roles.some((role) =>
      INSTITUTIONAL_ROLES.includes(role),
    );

    if (dto.portal === 'ministere') {
      if (!isInstitutional) {
        throw new ForbiddenException(
          'Ce compte appartient à un établissement. Utilisez le portail école dédié.',
        );
      }
      return;
    }

    if (!dto.schoolId) {
      throw new BadRequestException(
        'École manquante pour le portail établissement.',
      );
    }

    if (isInstitutional) {
      throw new ForbiddenException(
        'Ce compte utilise le portail ministère / supervision.',
      );
    }

    if (!user.ecoleId || user.ecoleId.toString() !== dto.schoolId) {
      throw new ForbiddenException('Ce compte n’appartient pas à cette école.');
    }

    this.assertSchoolLoginAudience(roles, dto);
  }

  private assertSchoolLoginAudience(roles: string[], dto: LoginDto): void {
    if (!dto.audience) return;

    const isParent = roles.includes(Role.PARENT);
    const isSchoolStaff = roles.some((role) =>
      SCHOOL_STAFF_ROLES.includes(role as Role),
    );

    if (dto.audience === 'family') {
      if (isSchoolStaff || !isParent) {
        throw new ForbiddenException(
          'Ce compte doit se connecter depuis l’espace équipe école.',
        );
      }
      return;
    }

    if (isParent || !isSchoolStaff) {
      throw new ForbiddenException(
        'Ce compte doit se connecter depuis l’espace parents et élèves.',
      );
    }
  }

  /** Exposé pour les tests : durée de validité d'un refresh en secondes. */
  static readonly REFRESH_TTL_SECONDS = REFRESH_EXPIRES_SECONDS;

  async contact(userId: string) {
    const user = await this.userModel.findById(userId)
      .select('telephone smsOptIn smsOptInAt whatsappOptInAt +contactOptInPhone').lean().exec();
    if (!user) throw new UnauthorizedException();
    const confirmed = !!user.telephone && user.contactOptInPhone === user.telephone;
    return {
      telephone: user.telephone,
      smsOptIn: confirmed && user.smsOptIn === true && !!user.smsOptInAt,
      whatsappOptIn: confirmed && !!user.whatsappOptInAt,
    };
  }

  async updateMe(
    userId: string,
    patch: { telephone?: string; smsOptIn?: boolean; whatsappOptIn?: boolean },
  ) {
    const allowed: Record<string, unknown> = {};
    if (patch.telephone !== undefined) {
      if (patch.telephone !== null && typeof patch.telephone !== 'string')
        throw new BadRequestException('Téléphone invalide.');
      allowed.telephone = patch.telephone?.trim() || null;
    }
    for (const choice of [patch.smsOptIn, patch.whatsappOptIn]) {
      if (choice !== undefined && typeof choice !== 'boolean') {
        throw new BadRequestException('Préférence de contact invalide.');
      }
      if (choice && !allowed.telephone) {
        throw new BadRequestException('Confirmez votre numéro pour activer ce canal.');
      }
    }
    if (patch.smsOptIn !== undefined || patch.telephone !== undefined) {
      allowed.smsOptIn = patch.smsOptIn === true;
      allowed.smsOptInAt = patch.smsOptIn ? new Date() : null;
    }
    if (patch.whatsappOptIn !== undefined || patch.telephone !== undefined) {
      allowed.whatsappOptInAt = patch.whatsappOptIn ? new Date() : null;
    }
    if (patch.telephone !== undefined) {
      allowed.contactOptInPhone = patch.smsOptIn || patch.whatsappOptIn ? allowed.telephone : null;
    }
    const enregistrer = async (session?: ClientSession) => {
      const compte = await this.userModel
        .findByIdAndUpdate(
          userId,
          { $set: allowed },
          { returnDocument: 'after', ...(session ? { session } : {}) },
        )
        .select('email telephone smsOptIn nom prenom roles ecoleId')
        .lean()
        .exec();
      if (!compte) return null;
      const { ecoleId, ...profil } = compte;
      if (session && ecoleId && profil.roles.includes(Role.PARENT)) {
        await this.liens.diffuser(
          ecoleId,
          profil._id,
          { telephone: profil.telephone },
          session,
        );
      }
      return profil;
    };
    return patch.telephone === undefined
      ? enregistrer()
      : this.userModel.db.transaction(enregistrer);
  }
}
