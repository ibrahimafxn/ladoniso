import {
  dateAbidjan,
  dateLimiteDepassee,
  repartirCredit,
} from './plan-paiement-lifecycle.service';

describe('PlanPaiementLifecycleService — règles pures', () => {
  it('conserve le tarif pendant toute la journée du 5 à Abidjan', () => {
    const limite = new Date('2026-10-05T00:00:00.000Z');
    expect(
      dateLimiteDepassee(limite, new Date('2026-10-05T23:59:59.000Z')),
    ).toBe(false);
    expect(
      dateLimiteDepassee(limite, new Date('2026-10-06T00:00:00.000Z')),
    ).toBe(true);
  });

  it('calcule la date métier dans le fuseau Africa/Abidjan', () => {
    expect(dateAbidjan(new Date('2026-10-06T00:00:00.000Z'))).toBe(
      '2026-10-06',
    );
  });

  it('reprend le crédit sans créer de montant négatif', () => {
    const r = repartirCredit(
      [
        { code: 'MOIS_JUIN', montantNet: 90_000 },
        { code: 'M10', montantNet: 95_000 },
        { code: 'M11', montantNet: 95_000 },
      ],
      200_000,
    );
    expect(
      r.lignes.map((l) => [l.code, l.creditReprise, l.montantAPayer]),
    ).toEqual([
      ['MOIS_JUIN', 90_000, 0],
      ['M10', 95_000, 0],
      ['M11', 15_000, 80_000],
    ]);
    expect(r.creditRepris).toBe(200_000);
    expect(r.creditRestant).toBe(0);
  });

  it('conserve un crédit excédentaire', () => {
    const r = repartirCredit([{ code: 'M10', montantNet: 50_000 }], 80_000);
    expect(r.lignes[0].montantAPayer).toBe(0);
    expect(r.creditRestant).toBe(30_000);
  });
});
