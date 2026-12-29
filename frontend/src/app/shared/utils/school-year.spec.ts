import {
  currentSchoolYearForContext,
  currentSchoolYear,
  schoolYearOptionsForContext,
} from './school-year';

describe('school-year utilities', () => {
  it('utilise la configuration indépendamment du nom et du domaine', () => {
    const school = { ecoleSlug: 'ladoniso', anneeScolaireActive: '2030-2031' };
    expect(currentSchoolYearForContext(school)).toBe('2030-2031');
    expect(schoolYearOptionsForContext(school)).toEqual(['2029-2030', '2030-2031', '2031-2032']);
    expect(currentSchoolYearForContext({ email: 'admin@ladoniso.test' })).toBe(currentSchoolYear());
    expect(currentSchoolYearForContext({ anneeScolaireActive: '2030-2033' })).toBe(
      currentSchoolYear(),
    );
  });
});
