import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { TokenBlocklistService } from '../token-blocklist.service';

export interface JwtPayload {
  sub: string;
  email: string;
  prenom?: string | null;
  nom?: string | null;
  realm_access?: { roles: string[] };
  mfa_verified?: boolean;
  ecole_id?: string;
  ecole_slug?: string | null;
  scope_iepp?: string | null;
  scope_region?: string | null;
  institutional_profile?: string | null;
  is_demo?: boolean;
  impersonated?: boolean;
  impersonation_session_id?: string | null;
  impersonated_by_user_id?: string | null;
  impersonated_by_email?: string | null;
  impersonated_by_roles?: string[];
  jti?: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private config: ConfigService,
    private blocklist: TokenBlocklistService,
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

    return {
      userId: payload.sub,
      email: payload.email,
      prenom: payload.prenom ?? null,
      nom: payload.nom ?? null,
      roles: payload.realm_access?.roles ?? [],
      mfaVerified: payload.mfa_verified ?? false,
      ecoleId: payload.ecole_id,
      ecoleSlug: payload.ecole_slug ?? null,
      scopeIepp: payload.scope_iepp ?? null,
      scopeRegion: payload.scope_region ?? null,
      institutionalProfileCode: payload.institutional_profile ?? null,
      isDemo: payload.is_demo ?? false,
      impersonated: payload.impersonated ?? false,
      impersonationSessionId: payload.impersonation_session_id ?? null,
      impersonatedByUserId: payload.impersonated_by_user_id ?? null,
      impersonatedByEmail: payload.impersonated_by_email ?? null,
      impersonatedByRoles: payload.impersonated_by_roles ?? [],
      // Conservés pour permettre au logout de révoquer précisément le token
      // d'accès présenté (et lui seul — les autres appareils restent connectés).
      tokenJti: payload.jti ?? null,
      tokenExp: payload.exp ?? null,
    };
  }
}
