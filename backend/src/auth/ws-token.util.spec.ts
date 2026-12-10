import { JwtService } from '@nestjs/jwt';
import { verifyWsAccessToken } from './ws-token.util';
import { JwtStrategy } from './strategies/jwt.strategy';

/**
 * SEC — le temps réel (WebSocket) doit appliquer LES MÊMES règles que l'API.
 *
 * Les gateways ne passent par aucun guard HTTP. Avant ce durcissement ils ne
 * vérifiaient que la signature : un refresh token ou un lien de partage de
 * galerie (public, même secret) ouvrait la socket, et un jeton révoqué
 * continuait d'alimenter le flux jusqu'à expiration.
 */
describe('verifyWsAccessToken (SEC — authentification WebSocket)', () => {
  const SECRET = 'ws-test-secret';
  const jwt = new JwtService({ secret: SECRET });

  function blocklistMock(over: Partial<Record<string, unknown>> = {}) {
    const blocklist = {
      isRevoked: jest.fn().mockResolvedValue(false),
      getUserRevocationCutoff: jest.fn().mockResolvedValue(0),
      ...over,
    };
    return new JwtStrategy(
      { getOrThrow: () => SECRET } as never,
      blocklist as never,
      {
        findById: () => ({
          select() {
            return this;
          },
          lean() {
            return this;
          },
          exec: async () => ({ statut: 'active' }),
        }),
      } as never,
      {} as never,
    );
  }

  it('ACCEPTE un véritable jeton d’accès', async () => {
    const token = jwt.sign({ sub: 'user-1', token_use: 'access', jti: 'j1' });

    const payload = await verifyWsAccessToken(
      jwt,
      SECRET,
      blocklistMock(),
      token,
    );

    expect(payload?.sub).toBe('user-1');
  });

  it('REFUSE un refresh token (écoute du flux temps réel d’autrui)', async () => {
    const refresh = jwt.sign({ sub: 'user-1', type: 'refresh', jti: 'r1' });

    const payload = await verifyWsAccessToken(
      jwt,
      SECRET,
      blocklistMock(),
      refresh,
    );

    expect(payload).toBeNull();
  });

  it('REFUSE un lien de partage de galerie (public, même secret)', async () => {
    const lien = jwt.sign({
      sub: 'ecole-1',
      album: 'sortie-zoo',
      type: 'galerie-partage',
    });

    const payload = await verifyWsAccessToken(
      jwt,
      SECRET,
      blocklistMock(),
      lien,
    );

    expect(payload).toBeNull();
  });

  it('REFUSE (fail-closed) un jeton sans revendication d’usage', async () => {
    const token = jwt.sign({ sub: 'user-1' });

    expect(
      await verifyWsAccessToken(jwt, SECRET, blocklistMock(), token),
    ).toBeNull();
  });

  it('REFUSE un jeton dont le JTI est révoqué (déconnexion)', async () => {
    const token = jwt.sign({ sub: 'user-1', token_use: 'access', jti: 'j1' });
    const blocklist = blocklistMock({
      isRevoked: jest.fn().mockResolvedValue(true),
    });

    expect(await verifyWsAccessToken(jwt, SECRET, blocklist, token)).toBeNull();
  });

  it('REFUSE un jeton antérieur à une révocation globale du compte', async () => {
    const iat = Math.floor(Date.now() / 1000) - 3600; // émis il y a 1 h
    const token = jwt.sign({ sub: 'user-1', token_use: 'access', iat });
    const blocklist = blocklistMock({
      // Coupure il y a 30 min (reset de mot de passe, changement de rôle…).
      getUserRevocationCutoff: jest
        .fn()
        .mockResolvedValue(Date.now() - 30 * 60 * 1000),
    });

    expect(await verifyWsAccessToken(jwt, SECRET, blocklist, token)).toBeNull();
  });

  it('REFUSE une signature invalide et un jeton absent', async () => {
    expect(
      await verifyWsAccessToken(jwt, SECRET, blocklistMock(), undefined),
    ).toBeNull();
    expect(
      await verifyWsAccessToken(jwt, SECRET, blocklistMock(), 'pas-un-jwt'),
    ).toBeNull();
  });

  it.each([
    { mfa_required: true, mfa_verified: false },
    { mfa_required: false, must_change_password: true },
  ])('refuse une session incomplète %j', async (claims) => {
    const token = jwt.sign({ sub: 'user-1', token_use: 'access', ...claims });
    expect(
      await verifyWsAccessToken(jwt, SECRET, blocklistMock(), token),
    ).toBeNull();
  });

  it('refuse une école suspendue, y compris lors de la revalidation d’un jeton', async () => {
    let statut = 'active';
    const strategy = new JwtStrategy(
      { getOrThrow: () => SECRET } as never,
      {
        isRevoked: async () => false,
        getUserRevocationCutoff: async () => 0,
      } as never,
      {
        findById: () => ({
          select() {
            return this;
          },
          lean() {
            return this;
          },
          exec: async () => ({ statut }),
        }),
      } as never,
      {} as never,
    );
    const token = jwt.sign({
      sub: 'user-1',
      token_use: 'access',
      ecole_id: 'school-a',
    });
    expect(
      await verifyWsAccessToken(jwt, SECRET, strategy, token),
    ).not.toBeNull();
    statut = 'suspended';
    expect(await verifyWsAccessToken(jwt, SECRET, strategy, token)).toBeNull();
  });
});
