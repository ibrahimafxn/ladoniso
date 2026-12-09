import { acquisPeriodesAnnee } from './acquis-periode';

describe('Périodes des acquis', () => {
  it('distingue le dernier trimestre d’une année du premier trimestre de la suivante', () => {
    const previous = acquisPeriodesAnnee('2025-2026');
    const next = acquisPeriodesAnnee('2026-2027');
    expect(previous).toEqual(['2025-2026-T1', '2025-2026-T2', '2025-2026-T3']);
    expect(new Set([...previous, ...next]).size).toBe(6);
  });
});
