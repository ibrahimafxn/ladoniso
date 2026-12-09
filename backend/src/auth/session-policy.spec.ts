import 'reflect-metadata';
import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthController } from './auth.controller';
import { assertSessionComplete, AllowPendingAuth } from './session-policy';

describe('Authentification complète sur toutes les routes JwtAuthGuard', () => {
  const pending = {
    roles: ['DIRECTEUR'],
    mfaRequired: true,
    mfaVerified: false,
  };
  const context = (handler = () => {}) =>
    ({ getHandler: () => handler }) as ExecutionContext;
  const guard = new JwtAuthGuard();

  it('refuse le jeton avant MFA sur une route métier même sans MfaGuard', () => {
    expect(() => guard.handleRequest(null, pending, null, context())).toThrow(
      ForbiddenException,
    );
  });
  it('autorise un compte avec MFA désactivée ou déjà vérifiée', () => {
    expect(
      guard.handleRequest(
        null,
        { ...pending, mfaRequired: false },
        null,
        context(),
      ),
    ).toBeDefined();
    expect(
      guard.handleRequest(
        null,
        { ...pending, mfaVerified: true },
        null,
        context(),
      ),
    ).toBeDefined();
  });
  it('refuse aussi un mot de passe imposé sur une route métier', () => {
    expect(() =>
      assertSessionComplete({ mfaRequired: false, mustChangePassword: true }),
    ).toThrow(ForbiddenException);
  });
  it('ne permet pas de remplacer la MFA existante depuis le jeton avant MFA', () => {
    expect(() =>
      guard.handleRequest(
        null,
        pending,
        null,
        context(AuthController.prototype.enrollMfa),
      ),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.handleRequest(
        null,
        pending,
        null,
        context(AuthController.prototype.activateMfa),
      ),
    ).toThrow(ForbiddenException);
  });
  it('permet le parcours initial d’enrôlement si le jeton le demande', () => {
    expect(
      guard.handleRequest(
        null,
        { ...pending, mfaSetupRequired: true },
        null,
        context(AuthController.prototype.enrollMfa),
      ),
    ).toBeDefined();
  });
  it.each(['logout', 'changePassword', 'verifyMfa', 'getMfaStatus'] as const)(
    'préserve l’étape autorisée %s',
    (method) => {
      expect(
        guard.handleRequest(
          null,
          pending,
          null,
          context(AuthController.prototype[method]),
        ),
      ).toBeDefined();
    },
  );
  it('ne transforme pas une exception de parcours en accès anonyme', () => {
    expect(() =>
      guard.handleRequest(
        null,
        null,
        null,
        context(AuthController.prototype.verifyMfa),
      ),
    ).toThrow(UnauthorizedException);
  });
  it('un handler de métier ne possède aucune exception implicite', () => {
    const handler = () => {};
    AllowPendingAuth('logout')(handler);
    expect(
      guard.handleRequest(null, pending, null, context(handler)),
    ).toBeDefined();
  });
});
