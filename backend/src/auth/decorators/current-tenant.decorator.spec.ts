import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { extractCurrentTenant } from './current-tenant.decorator';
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

describe('extractCurrentTenant', () => {
  it("expose l'école courante sous forme string et ObjectId", () => {
    const ecoleId = new Types.ObjectId().toHexString();
    const tenant = extractCurrentTenant(
      undefined,
      makeContext({ ecoleId, roles: ['DIRECTEUR'], userId: 'u1' }),
    );

    expect(tenant.requireEcoleId()).toBe(ecoleId);
    expect(tenant.requireEcoleObjectId().toHexString()).toBe(ecoleId);
    expect(tenant.ecoleFilter({ actif: true })).toMatchObject({
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    });
    expect(tenant.isInstitution).toBe(false);
  });

  it('refuse explicitement un contexte école absent', () => {
    const tenant = extractCurrentTenant(
      undefined,
      makeContext({ roles: ['PARENT'], userId: 'u1' }),
    );

    expect(() => tenant.requireEcoleId()).toThrow(ForbiddenException);
  });

  it('identifie les rôles institutionnels', () => {
    const tenant = extractCurrentTenant(
      undefined,
      makeContext({ roles: ['SUPER_ADMIN'], userId: 'u1' }),
    );

    expect(tenant.isPlatform).toBe(true);
    expect(tenant.isInstitution).toBe(true);
  });
});
