import { assertSessionComplete } from './session-policy';
import { MfaGuard, isMfaMandatory, isMfaOptional } from './guards/mfa.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RECENT_AUTH } from './session-policy';
import { Role } from '../common/enums/roles.enum';

describe('Sessions supervision — protections serveur', () => {
  const context = (method: string, recent = false) => {
    const handler = () => {};
    if (recent) Reflect.defineMetadata(RECENT_AUTH, true, handler);
    return {
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ method }) }),
    } as never;
  };
  const guard = new JwtAuthGuard();
  it('refuse un ancien jeton superadmin qui déclarait la MFA facultative', () => {
    expect(() =>
      guard.handleRequest(
        null,
        { roles: [Role.SUPER_ADMIN], mfaRequired: false, mfaVerified: false },
        null,
        context('GET'),
      ),
    ).toThrow('double authentification');
  });
  it('une authentification ancienne ne permet pas une mutation sensible', () => {
    expect(() =>
      guard.handleRequest(
        null,
        {
          roles: [Role.SUPER_ADMIN],
          mfaVerified: true,
          authTime: Date.now() / 1000 - 1000,
        },
        null,
        context('POST', true),
      ),
    ).toThrow('15 minutes');
  });
  it('autorise une opération sensible après authentification récente et MFA', () => {
    const user = {
      roles: [Role.SUPER_ADMIN],
      mfaVerified: true,
      authTime: Math.floor(Date.now() / 1000),
    };
    expect(guard.handleRequest(null, user, null, context('POST', true))).toBe(
      user,
    );
  });
  it.each(['POST', 'PATCH', 'DELETE'])(
    'bloque %s en assistance lecture seule',
    (method) => {
      expect(() =>
        guard.handleRequest(
          null,
          {
            roles: [Role.ADMIN],
            mfaVerified: true,
            impersonationReadOnly: true,
          },
          null,
          context(method),
        ),
      ).toThrow('lecture seule');
    },
  );
  it('conserve les consultations en assistance lecture seule', () => {
    const user = {
      roles: [Role.ADMIN],
      mfaVerified: true,
      impersonationReadOnly: true,
    };
    expect(guard.handleRequest(null, user, null, context('GET'))).toBe(user);
  });
});

describe('Supervision — MFA configurable par opérateur', () => {
  const previous = process.env.SUPERVISION_MFA_REQUIRED;
  afterEach(() => {
    if (previous === undefined) delete process.env.SUPERVISION_MFA_REQUIRED;
    else process.env.SUPERVISION_MFA_REQUIRED = previous;
  });
  it('accepte une session email/mot de passe quand la MFA imposée est désactivée', () => {
    process.env.SUPERVISION_MFA_REQUIRED = 'false';
    expect(() =>
      assertSessionComplete({ roles: [Role.SUPER_ADMIN], mfaRequired: false }),
    ).not.toThrow();
    expect(isMfaMandatory([Role.SUPER_ADMIN])).toBe(false);
    expect(isMfaOptional([Role.SUPER_ADMIN])).toBe(true);
  });
  it('préserve une MFA volontaire déjà activée', () => {
    process.env.SUPERVISION_MFA_REQUIRED = 'false';
    expect(() =>
      assertSessionComplete({ roles: [Role.SUPER_ADMIN], mfaRequired: true }),
    ).toThrow();
  });
  it('bloque immédiatement les sessions sans MFA après réactivation', () => {
    process.env.SUPERVISION_MFA_REQUIRED = 'true';
    expect(() =>
      assertSessionComplete({
        roles: [Role.SUPER_ADMIN],
        mfaRequired: false,
        mfaVerified: true,
      }),
    ).toThrow();
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            roles: [Role.SUPER_ADMIN],
            mfaRequired: false,
            mfaVerified: true,
          },
        }),
      }),
    };
    expect(() => new MfaGuard().canActivate(context as never)).toThrow();
  });
});
