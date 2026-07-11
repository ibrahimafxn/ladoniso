import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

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
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  validate(payload: JwtPayload) {
    if (!payload.sub) {
      throw new UnauthorizedException();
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
    };
  }
}
