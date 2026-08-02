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
});
