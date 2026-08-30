import { formatDateNumerique } from './date-format';

describe('formatDateNumerique', () => {
  it('affiche les dates en dd-MM-yyyy', () => {
    expect(formatDateNumerique('2026-05-22')).toBe('22-05-2026');
    expect(formatDateNumerique(new Date(2026, 4, 22))).toBe('22-05-2026');
  });

  it('retourne le fallback pour une date absente ou invalide', () => {
    expect(formatDateNumerique(null)).toBe('—');
    expect(formatDateNumerique('pas-une-date', 'date inconnue')).toBe('date inconnue');
  });
});
