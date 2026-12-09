import { planLegacyAcquis } from './legacy-acquis-migration';
const row = {
  _id: 'a',
  ecoleId: 'école',
  eleveId: 'élève',
  competence: 'Lecture',
  periode: '2026-S1',
};
describe('Reprise vérifiée des anciennes périodes', () => {
  it('ne devine pas si S1 correspond au T1 ou au T3', () => {
    expect(planLegacyAcquis([row]).blocked).toHaveLength(1);
  });
  it('planifie automatiquement le seul S2 non ambigu', () => {
    expect(
      planLegacyAcquis([{ ...row, periode: '2026-S2' }]).ready[0].target,
    ).toBe('2026-2027-T2');
  });
  it('accepte une correspondance vérifiée et refuse une correspondance impossible', () => {
    expect(planLegacyAcquis([row], { a: '2025-2026-T3' }).ready).toHaveLength(
      1,
    );
    expect(() => planLegacyAcquis([row], { a: '2024-2025-T1' })).toThrow(
      'incompatible',
    );
  });
});
