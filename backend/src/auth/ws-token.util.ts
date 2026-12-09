import { JwtService } from '@nestjs/jwt';
import { JwtStrategy } from './strategies/jwt.strategy';
import type { JwtPayload } from './strategies/jwt.strategy';
import { assertSessionComplete } from './session-policy';

/** Même validation que HTTP : type, révocation, école et authentification complète. */
export async function verifyWsAccessToken(
  jwtService: JwtService,
  secret: string,
  strategy: JwtStrategy,
  token: string | undefined,
): Promise<JwtPayload | null> {
  if (!token) return null;
  try {
    const payload = jwtService.verify<JwtPayload>(token, { secret });
    const user = await strategy.validate(payload);
    assertSessionComplete(user);
    return payload;
  } catch {
    // Une panne du magasin de révocation ou de MongoDB ferme aussi l'accès.
    return null;
  }
}
