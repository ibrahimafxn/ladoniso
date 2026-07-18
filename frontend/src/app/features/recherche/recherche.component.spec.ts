import { matchesSearch, normalizeSearch } from './recherche.component';

describe('RechercheComponent search helpers', () => {
  it('normalise les espaces, la casse et les accents', () => {
    expect(normalizeSearch('  Awa   Koné  ')).toBe('awa kone');
  });

  it('matche un nom complet saisi avec un espace', () => {
    expect(matchesSearch('Awa Diallo', ['Awa', 'Diallo'])).toBe(true);
  });

  it('matche aussi dans l’ordre nom prénom', () => {
    expect(matchesSearch('Diallo Awa', ['Awa', 'Diallo'])).toBe(true);
  });

  it('matche un parent par prénom, nom ou email', () => {
    expect(matchesSearch('fatou kone', ['Fatou', 'Koné', 'fatou.kone@example.test'])).toBe(
      true,
    );
    expect(matchesSearch('example.test', ['Fatou', 'Koné', 'fatou.kone@example.test'])).toBe(true);
  });
});
