import { JwtService } from '@nestjs/jwt';
import { TokenBlocklistService } from './token-blocklist.service';
import { TOKEN_USE_ACCESS } from './strategies/jwt.strategy';

export interface WsTokenPayload {
  sub: string;
  token_use?: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

/**
 * Authentification d'une connexion WebSocket — MÊMES règles que `JwtStrategy`.
 *
 * Les gateways temps réel (messages, notifications) ne passent PAS par les
 * guards HTTP : ils vérifiaient seulement la signature du jeton. Deux
 * durcissements posés côté HTTP étaient donc intégralement contournables en
 * WebSocket :
 *
 *  1. `token_use` — un refresh token (7 jours, en localStorage) ou un lien de
 *     partage de galerie (public, signé du même secret) permettait d'ouvrir la
 *     socket. Avec un refresh token, `sub` est un vrai userId : l'attaquant
 *     rejoignait la room `user:<id>` et écoutait messages et notifications en
 *     direct.
 *  2. Blocklist — un jeton révoqué (déconnexion, réinitialisation de mot de
 *     passe, changement de rôle, suppression de compte) continuait d'alimenter
 *     le flux temps réel jusqu'à son expiration naturelle.
 *
 * Renvoie le payload si le jeton est un jeton d'ACCÈS valide et non révoqué,
 * `null` sinon (l'appelant doit alors fermer la socket).
 */
export async function verifyWsAccessToken(
  jwtService: JwtService,
  secret: string,
  blocklist: TokenBlocklistService,
  token: string | undefined,
): Promise<WsTokenPayload | null> {
  if (!token) return null;

  let payload: WsTokenPayload;
  try {
    payload = jwtService.verify<WsTokenPayload>(token, { secret });
  } catch {
    return null;
  }

  if (!payload.sub) return null;

  // Liste blanche fail-closed : seul un jeton d'accès ouvre le temps réel.
  if (payload.token_use !== TOKEN_USE_ACCESS) return null;

  // Révocation ciblée de ce jeton (déconnexion de cet appareil).
  if (payload.jti && (await blocklist.isRevoked(payload.jti))) return null;

  // Coupure globale du compte (mot de passe, rôles, suppression, revoke-all).
  const cutoffMs = await blocklist.getUserRevocationCutoff(payload.sub);
  if (cutoffMs > 0 && payload.iat && payload.iat * 1000 < cutoffMs) return null;

  return payload;
}
