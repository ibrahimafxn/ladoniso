import type { User } from './auth.models';

type MfaSession = Pick<User, 'mfaRequired' | 'mfaSetupRequired' | 'mfaVerified'>;

export function needsMfaChallenge(user: MfaSession | null | undefined): boolean {
  if (!user) return false;

  const required = user.mfaRequired === true || user.mfaSetupRequired === true;
  return required && user.mfaVerified !== true;
}
