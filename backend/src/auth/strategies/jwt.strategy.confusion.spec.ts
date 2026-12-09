import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import type { JwtPayload } from './jwt.strategy';

/**
 * CONFUSION DE TYPE DE JETON.
 *
 * Tous les jetons de l'application sont signés avec le MÊME secret :
 *   - le jeton d'accès      (`realm_access.roles`, `ecole_id`…)
 *   - le refresh token      (`type: 'refresh'`)
 *   - le lien de partage    (`type: 'galerie-partage'`) — DIFFUSÉ PUBLIQUEMENT
 *
 * `JwtStrategy.validate()` n'exigeait que la présence de `sub`. Or ces trois
 * jetons en ont un. N'importe lequel était donc accepté comme jeton d'accès :
 * il suffisait de présenter en `Authorization: Bearer …` le lien de partage
 * d'un album — public par construction — pour obtenir une session authentifiée
 * (avec `roles: []`) et atteindre toutes les routes protégées par le seul
 * `JwtAuthGuard` (logout, push, devices, policies, mfa/enroll…).
 *
 * Un jeton n'est légitime que pour l'usage pour lequel il a été émis : on
 * exige donc explicitement `token_use: 'access'` (liste blanche, fail-closed —
 * un jeton sans revendication d'usage est refusé, il ne passe pas par défaut).
 */
describe('JwtStrategy — confusion de type de jeton (SEC)', () => {
  const blocklist = {
    isRevoked: jest.fn().mockResolvedValue(false),
    getUserRevocationCutoff: jest.fn().mockResolvedValue(0),
  };

  const strategy = new JwtStrategy(
    { getOrThrow: () => 'jwt-secret' } as unknown as ConfigService,
    blocklist as never,
    {
      findById: () => ({
        select: () => ({
          lean: () => ({
            exec: async () => ({ statut: 'active' }),
          }),
        }),
      }),
    } as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('accepte un véritable jeton d’ACCÈS', async () => {
    const payload: JwtPayload = {
      sub: 'user-1',
      email: 'dir@ecole.ci',
      token_use: 'access',
      realm_access: { roles: ['DIRECTEUR'] },
      ecole_id: 'ecole-1',
    };

    const user = await strategy.validate(payload);

    expect(user.userId).toBe('user-1');
    expect(user.roles).toEqual(['DIRECTEUR']);
  });

  it('REFUSE un lien de partage de galerie présenté comme jeton d’accès', async () => {
    // Payload réellement émis par GalerieService.genererLienPartage.
    const lienPublic = {
      sub: 'ecole-1', // ← l'école, pas un utilisateur
      album: 'sortie-zoo',
      type: 'galerie-partage',
    } as unknown as JwtPayload;

    await expect(strategy.validate(lienPublic)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('REFUSE un refresh token présenté comme jeton d’accès', async () => {
    const refresh = {
      sub: 'user-1',
      type: 'refresh',
      jti: 'jti-1',
    } as unknown as JwtPayload;

    await expect(strategy.validate(refresh)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('REFUSE (fail-closed) un jeton sans revendication d’usage', async () => {
    const sansUsage = {
      sub: 'user-1',
      realm_access: { roles: ['SUPER_ADMIN'] },
    } as unknown as JwtPayload;

    await expect(strategy.validate(sansUsage)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
