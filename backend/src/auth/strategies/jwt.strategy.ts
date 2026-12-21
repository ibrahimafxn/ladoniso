import { Role } from '../../common/enums/roles.enum';
import { User, UserDocument } from '../user.schema';
import { schoolRequiresMfa } from '../school-mfa-policy';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { TokenBlocklistService } from '../token-blocklist.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { School, SchoolDocument } from '../../schools/school.schema';
import { assertSchoolNotSuspended } from '../../schools/school-access';

/** Usage pour lequel un jeton a été émis. Seul `access` ouvre l'API. */
export const TOKEN_USE_ACCESS = 'access';

export interface JwtPayload {
  sub: string;
  email: string;
  /** Revendication d'usage — cf. `TOKEN_USE_ACCESS`. */
  token_use?: string;
  /** Présent sur les jetons NON destinés à l'API (`refresh`, `galerie-partage`). */
  type?: string;
  prenom?: string | null;
  nom?: string | null;
  realm_access?: { roles: string[] };
  mfa_verified?: boolean;
  mfa_required?: boolean;
  mfa_setup_required?: boolean;
  must_change_password?: boolean;
  ecole_id?: string;
  ecole_slug?: string | null;
  scope_iepp?: string | null;
  scope_region?: string | null;
  institutional_profile?: string | null;
  is_demo?: boolean;
  impersonated?: boolean;
  impersonation_read_only?: boolean;
  impersonation_session_id?: string | null;
  impersonated_by_user_id?: string | null;
  impersonated_by_email?: string | null;
  impersonated_by_roles?: string[];
  jti?: string;
  iat?: number;
  auth_time?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private blocklist: TokenBlocklistService,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /**
   * La validation ne se contente PAS de faire confiance aux claims : elle
   * consulte la blocklist à chaque requête. Sans cela, un token d'accès
   * restait valide jusqu'à son expiration quoi qu'il arrive — ni le logout,
   * ni une réinitialisation de mot de passe, ni une rétrogradation de rôle,
   * ni une suppression de compte, ni même `/auth/revoke-all` ne pouvaient
   * l'invalider (SEC-09 ne couvrait que les refresh tokens).
   */
  async validate(payload: JwtPayload) {
    if (!payload.sub) {
      throw new UnauthorizedException();
    }

    // ── Confusion de type de jeton ────────────────────────────────────────
    // Tous les jetons de l'application sont signés avec le MÊME secret : jeton
    // d'accès, refresh token (`type: 'refresh'`) et lien de partage d'album
    // (`type: 'galerie-partage'`) — ce dernier étant PUBLIC par construction.
    // N'exiger que la présence de `sub` — qu'ils possèdent tous — revenait à
    // accepter n'importe lequel comme jeton d'accès : il suffisait de coller le
    // lien public d'un album dans un en-tête `Authorization: Bearer` pour
    // obtenir une session authentifiée et atteindre toutes les routes protégées
    // par le seul JwtAuthGuard (logout, push, devices, policies, mfa/enroll…).
    //
    // Liste BLANCHE, fail-closed : un jeton sans revendication d'usage est
    // refusé. Un jeton n'est légitime que pour l'usage qui l'a fait naître.
    if (payload.token_use !== TOKEN_USE_ACCESS) {
      throw new UnauthorizedException("Jeton non valide pour l'accès à l'API");
    }

    // Révocation ciblée de CE token d'accès (déconnexion de cet appareil).
    if (payload.jti && (await this.blocklist.isRevoked(payload.jti))) {
      throw new UnauthorizedException('Session révoquée');
    }

    // Coupure globale du compte (mot de passe réinitialisé, rôles modifiés,
    // compte supprimé, révocation admin) : tout token émis AVANT le cutoff
    // tombe, sur tous les appareils.
    const cutoffMs = await this.blocklist.getUserRevocationCutoff(payload.sub);
    if (cutoffMs > 0 && payload.iat && payload.iat * 1000 < cutoffMs) {
      throw new UnauthorizedException('Session révoquée (compte)');
    }

    // Une session déjà ouverte perd aussi l'accès dès la suspension.
    // Les comptes plateforme sans école restent utilisables pour réactiver.
    let policyRequiresMfa = false;
    let policySetupRequired = false;
    let planningActif = true;
    let pointageActif = true;
    if (payload.ecole_id) {
      const school = await this.schoolModel
        .findById(payload.ecole_id)
        .select('statut provisioningStatus archivedAt mfaRequiredRoles planningActif pointageActif')
        .lean()
        .exec();
      assertSchoolNotSuspended(school);
      planningActif = school?.planningActif !== false;
      pointageActif = school?.pointageActif !== false;
      // Une session d’assistance signée suit la politique plateforme du superadmin,
      // sans réclamer le téléphone personnel du directeur incarné.
      const supportSession =
        payload.impersonated === true &&
        !!payload.impersonated_by_user_id &&
        payload.impersonated_by_roles?.includes(Role.SUPER_ADMIN);
      policyRequiresMfa =
        !supportSession &&
        schoolRequiresMfa(
          payload.realm_access?.roles ?? [],
          school?.mfaRequiredRoles,
        );
      if (policyRequiresMfa) {
        const account = await this.userModel
          .findById(payload.sub)
          .select('ecoleId mfaSecret')
          .lean()
          .exec();
        if (!account || String(account.ecoleId) !== String(payload.ecole_id))
          throw new UnauthorizedException('Compte non valide pour cette école');
        policySetupRequired = !account.mfaSecret;
      }
    }

    return {
      planningActif,
      pointageActif,
      userId: payload.sub,
      email: payload.email,
      prenom: payload.prenom ?? null,
      nom: payload.nom ?? null,
      roles: payload.realm_access?.roles ?? [],
      mfaVerified: policyRequiresMfa
        ? payload.mfa_required === true &&
          payload.mfa_verified === true &&
          !policySetupRequired
        : (payload.mfa_verified ?? false),
      mfaRequired: policyRequiresMfa || payload.mfa_required,
      mfaSetupRequired: policyRequiresMfa
        ? policySetupRequired
        : (payload.mfa_setup_required ?? false),
      mustChangePassword: payload.must_change_password ?? false,
      ecoleId: payload.ecole_id,
      ecoleSlug: payload.ecole_slug ?? null,
      scopeIepp: payload.scope_iepp ?? null,
      scopeRegion: payload.scope_region ?? null,
      institutionalProfileCode: payload.institutional_profile ?? null,
      isDemo: payload.is_demo ?? false,
      impersonated: payload.impersonated ?? false,
      impersonationReadOnly: payload.impersonated
        ? payload.impersonation_read_only !== false
        : false,
      impersonationSessionId: payload.impersonation_session_id ?? null,
      impersonatedByUserId: payload.impersonated_by_user_id ?? null,
      impersonatedByEmail: payload.impersonated_by_email ?? null,
      impersonatedByRoles: payload.impersonated_by_roles ?? [],
      // Conservés pour permettre au logout de révoquer précisément le token
      // d'accès présenté (et lui seul — les autres appareils restent connectés).
      authTime: payload.auth_time ?? 0,
      tokenJti: payload.jti ?? null,
      tokenExp: payload.exp ?? null,
    };
  }
}
