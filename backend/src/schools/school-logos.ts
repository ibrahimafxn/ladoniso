/** Logos intégrés au client. Le serveur ne reçoit jamais d'URL arbitraire. */
export const SCHOOL_LOGOS = ['cossef'] as const;
export type SchoolLogo = (typeof SCHOOL_LOGOS)[number];

export function schoolLogoUrl(key?: string | null): string | null {
  return SCHOOL_LOGOS.find((id) => id === key)
    ? `/assets/schools/${key}.webp`
    : null;
}
