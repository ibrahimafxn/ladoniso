import { MfaGuard } from './mfa.guard';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';

const mockContext = (
  roles: string[],
  mfaVerified: boolean,
  mfaSetupRequired = false,
) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: { roles, mfaVerified, mfaSetupRequired } }),
    }),
  }) as unknown as ExecutionContext;

describe('MfaGuard', () => {
  let guard: MfaGuard;

  beforeEach(() => {
    guard = new MfaGuard();
  });

  it('autorise PARENT sans MFA', () => {
    expect(guard.canActivate(mockContext(['PARENT'], false))).toBe(true);
  });

  it('autorise ENSEIGNANT avec MFA vérifié', () => {
    expect(guard.canActivate(mockContext(['ENSEIGNANT'], true))).toBe(true);
  });

  it('refuse ENSEIGNANT sans MFA vérifié', () => {
    expect(() => guard.canActivate(mockContext(['ENSEIGNANT'], false))).toThrow(
      ForbiddenException,
    );
  });

  it('refuse un rôle MFA dont l’enrôlement TOTP est encore requis', () => {
    expect(() =>
      guard.canActivate(mockContext(['ENSEIGNANT'], true, true)),
    ).toThrow(ForbiddenException);
  });

  it('refuse DIRECTEUR sans MFA vérifié', () => {
    expect(() => guard.canActivate(mockContext(['DIRECTEUR'], false))).toThrow(
      ForbiddenException,
    );
  });

  it('refuse ADMIN sans MFA vérifié', () => {
    expect(() => guard.canActivate(mockContext(['ADMIN'], false))).toThrow(
      ForbiddenException,
    );
  });

  it('message distinct si l’enrôlement MFA n’a jamais été fait', () => {
    expect(() =>
      guard.canActivate(mockContext(['DIRECTEUR'], false, true)),
    ).toThrow(
      'Configurez la double authentification de votre compte avant de continuer.',
    );
  });

  it('message distinct si MFA enrôlée mais pas vérifiée sur cette session (pas de re-login après activation)', () => {
    expect(() =>
      guard.canActivate(mockContext(['DIRECTEUR'], false, false)),
    ).toThrow(
      'Reconnectez-vous et saisissez votre code de double authentification pour continuer.',
    );
  });
});
