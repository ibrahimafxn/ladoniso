import { ForbiddenException, SetMetadata } from '@nestjs/common';
import { isMfaMandatory, MFA_REQUIRED_ROLES } from './guards/mfa.guard';

export type PendingAuthStep = 'logout' | 'password' | 'mfa' | 'mfa-setup';
export const RECENT_AUTH = 'recent-auth';
export const RequireRecentAuth = () => SetMetadata(RECENT_AUTH, true);
export const PENDING_AUTH_STEP = 'pending-auth-step';
export const AllowPendingAuth = (step: PendingAuthStep) =>
  SetMetadata(PENDING_AUTH_STEP, step);

export interface SessionState {
  roles?: string[];
  mfaRequired?: boolean;
  mfaVerified?: boolean;
  mfaSetupRequired?: boolean;
  mustChangePassword?: boolean;
}

export function assertSessionComplete(
  user: SessionState,
  step?: PendingAuthStep,
): void {
  if (step === 'logout' || step === 'password') return;
  if (user.mustChangePassword) {
    throw new ForbiddenException(
      'Changez votre mot de passe avant de continuer.',
    );
  }
  const needsMfa =
    isMfaMandatory(user.roles) ||
    (user.mfaRequired ??
      user.roles?.some((role) => MFA_REQUIRED_ROLES.includes(role)));
  // Une session sans MFA marque aussi mfaVerified=true pour son parcours.
  // Elle ne prouve pas un second facteur après réactivation de l’obligation.
  const verified =
    user.mfaVerified &&
    !(isMfaMandatory(user.roles) && user.mfaRequired === false);
  if (!needsMfa || verified) return;
  if (step === 'mfa' || (step === 'mfa-setup' && user.mfaSetupRequired)) return;
  throw new ForbiddenException(
    'Validez la double authentification avant de continuer.',
  );
}
