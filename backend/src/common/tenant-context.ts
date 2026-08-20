import { Types } from 'mongoose';
import type { RequestUser } from '../auth/interfaces/auth-request.interface';
import { Role } from './enums/roles.enum';
import {
  ecoleObjectId,
  requireEcoleId,
  scopedByEcole,
  type EcoleScope,
} from './tenant-scope';

const INSTITUTION_ROLES = new Set<string>([
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.SUPERVISEUR_DRENA,
  Role.SUPERVISEUR_IEPP,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
  Role.DREN,
  Role.DRH,
  Role.DAFP,
  Role.DESPS,
  Role.DPFC,
  Role.DECO,
  Role.DELC,
  Role.DOB,
  Role.DMOSS,
  Role.DVS,
  Role.DTSI,
]);

export class TenantContext {
  constructor(private readonly user: RequestUser | undefined) {}

  get userId(): string {
    return this.user?.userId ?? '';
  }

  get roles(): string[] {
    return this.user?.roles ?? [];
  }

  get ecoleId(): string | null {
    return this.user?.ecoleId ?? null;
  }

  get hasEcole(): boolean {
    return !!this.ecoleId?.trim();
  }

  get isPlatform(): boolean {
    return this.roles.includes(Role.SUPER_ADMIN);
  }

  get isInstitution(): boolean {
    return this.roles.some((role) => INSTITUTION_ROLES.has(role));
  }

  hasRole(role: Role | string): boolean {
    return this.roles.includes(role);
  }

  hasAnyRole(roles: ReadonlyArray<Role | string>): boolean {
    return roles.some((role) => this.hasRole(role));
  }

  requireEcoleId(): string {
    return requireEcoleId(this.ecoleId);
  }

  requireEcoleObjectId(): Types.ObjectId {
    return ecoleObjectId(this.ecoleId);
  }

  ecoleFilter<T extends Record<string, unknown>>(filter?: T): T & EcoleScope {
    return scopedByEcole(this.ecoleId, filter);
  }
}
