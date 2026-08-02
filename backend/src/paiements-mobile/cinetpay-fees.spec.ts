import { calculerTotalCinetPay } from './cinetpay-fees';

describe('calculerTotalCinetPay', () => {
  it('grossit le montant pour préserver le net école et arrondit au multiple de 5 supérieur', () => {
    expect(calculerTotalCinetPay(100000, 3)).toEqual({
      montantEcole: 100000,
      totalParent: 103095,
      fraisPaiement: 3095,
      tauxCommission: 3,
      fraisSupportesParParents: true,
    });
  });

  it.each([
    [10000, 10310, 310],
    [25000, 25775, 775],
    [50000, 51550, 1550],
    [100000, 103095, 3095],
  ])('calcule le barème de référence pour %i FCFA', (montant, total, frais) => {
    expect(calculerTotalCinetPay(montant, 3)).toEqual(
      expect.objectContaining({
        montantEcole: montant,
        totalParent: total,
        fraisPaiement: frais,
      }),
    );
  });

  it("ne majore pas le parent quand l'établissement supporte les frais", () => {
    expect(calculerTotalCinetPay(100000, 3, false)).toEqual({
      montantEcole: 100000,
      totalParent: 100000,
      fraisPaiement: 0,
      tauxCommission: 3,
      fraisSupportesParParents: false,
    });
  });

  it("ne crée pas d'écart d'arrondi non tracé quand le montant n'est pas un multiple de 5 et que l'établissement absorbe les frais", () => {
    // Bug corrigé : arrondir totalParent au multiple de 5 supérieur ici
    // faisait payer au parent jusqu'à 4 XOF de plus que montantEcole, sans
    // que fraisPaiement (figé à 0) ne le reflète — un écart encaissé par le
    // provider mais jamais crédité sur les frais ni tracé nulle part.
    expect(calculerTotalCinetPay(3072, 3, false)).toEqual({
      montantEcole: 3072,
      totalParent: 3072,
      fraisPaiement: 0,
      tauxCommission: 3,
      fraisSupportesParParents: false,
    });
  });

  it("ne crée pas d'écart d'arrondi non tracé quand tauxCommission=0, même avec fraisSupportesParParents=true", () => {
    expect(calculerTotalCinetPay(3072, 0, true)).toEqual({
      montantEcole: 3072,
      totalParent: 3072,
      fraisPaiement: 0,
      tauxCommission: 0,
      fraisSupportesParParents: true,
    });
  });
});
