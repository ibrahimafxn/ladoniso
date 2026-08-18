import { ExecutionContext } from '@nestjs/common';
import { extractCurrentEcole } from './current-ecole.decorator';
import type {
  AuthRequest,
  RequestUser,
} from '../interfaces/auth-request.interface';

function makeContext(user: Partial<RequestUser> | undefined): ExecutionContext {
  const req = { user } as AuthRequest;
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('extractCurrentEcole', () => {
  it("retourne l'ecoleId du user authentifié", () => {
    const ctx = makeContext({ ecoleId: '6a484582158064c46c4e30bf' });
    expect(extractCurrentEcole(undefined, ctx)).toBe(
      '6a484582158064c46c4e30bf',
    );
  });

  it('retourne une chaîne vide si ecoleId est absent', () => {
    const ctx = makeContext({ userId: 'u1', roles: ['PARENT'] });
    expect(extractCurrentEcole(undefined, ctx)).toBe('');
  });

  it('retourne une chaîne vide si user est absent (route publique mal gardée)', () => {
    const ctx = makeContext(undefined);
    expect(extractCurrentEcole(undefined, ctx)).toBe('');
  });
});
