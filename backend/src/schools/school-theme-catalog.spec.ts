import { privateThemesForSchool } from './school-theme-catalog';

describe('privateThemesForSchool', () => {
  it('attribue DS Dabo automatiquement à son tenant sans l’imposer aux autres', () => {
    expect(privateThemesForSchool('6b2e29bbfafeb67cf96d876b')).toContain(
      'ds-dabo',
    );
    expect(privateThemesForSchool('6b19e6a83e4bb8ed148fda2f')).not.toContain(
      'ds-dabo',
    );
    expect(privateThemesForSchool()).not.toContain('ds-dabo');
  });
});
