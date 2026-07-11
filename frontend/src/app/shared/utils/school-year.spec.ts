import {
  currentSchoolYearForContext,
  isLadonisoContext,
  LADONISO_RENTREE_SCHOOL_YEAR,
  schoolYearOptionsForContext,
} from './school-year';

describe('school-year utilities', () => {
  it('detects Ladonisô contexts from normalized school identity', () => {
    expect(isLadonisoContext({ ecoleSlug: 'ecole-ladoniso-bamako' })).toBe(true);
    expect(isLadonisoContext({ ecoleSlug: 'la-donisô-junior' })).toBe(true);
    expect(isLadonisoContext({ email: 'direction@ladoniso.test' })).toBe(true);
    expect(isLadonisoContext({ ecoleSlug: 'hills-view-international-school' })).toBe(false);
  });

  it('uses the 2026-2027 rentrée year for Ladonisô before the generic September switch', () => {
    expect(currentSchoolYearForContext({ ecoleSlug: 'ladoniso-bamako' })).toBe(
      LADONISO_RENTREE_SCHOOL_YEAR,
    );
  });

  it('centers selector options around the Ladonisô rentrée year', () => {
    expect(schoolYearOptionsForContext({ ecoleSlug: 'ladoniso-bamako' })).toEqual([
      '2025-2026',
      '2026-2027',
      '2027-2028',
    ]);
  });
});
