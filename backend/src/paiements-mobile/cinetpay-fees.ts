export interface CinetpayFeeBreakdown {
  montantEcole: number;
  fraisPaiement: number;
  totalParent: number;
  tauxCommission: number;
  fraisSupportesParParents: boolean;
}

export function calculerTotalCinetPay(
  montantEcole: number,
  tauxCommission: number,
  fraisSupportesParParents = true,
): CinetpayFeeBreakdown {
  if (!Number.isFinite(montantEcole) || montantEcole <= 0) {
    throw new Error('montantEcole doit être strictement positif');
  }
  if (
    !Number.isFinite(tauxCommission) ||
    tauxCommission < 0 ||
    tauxCommission >= 100
  ) {
    throw new Error('tauxCommission doit être compris entre 0 et 100');
  }

  // Sans majoration, le parent doit payer EXACTEMENT montantEcole : arrondir
  // au multiple de 5 supérieur ici créait un écart (jusqu'à 4 XOF) encaissé
  // par le provider mais jamais crédité sur les frais ni reflété dans
  // fraisPaiement (figé à 0) — de l'argent réellement prélevé au parent,
  // introuvable dans la comptabilité de l'app.
  if (!fraisSupportesParParents || tauxCommission === 0) {
    return {
      montantEcole,
      fraisPaiement: 0,
      totalParent: montantEcole,
      tauxCommission,
      fraisSupportesParParents,
    };
  }

  const totalBrut = montantEcole / (1 - tauxCommission / 100);
  const totalParent = roundUpToMultipleOfFive(totalBrut);

  return {
    montantEcole,
    fraisPaiement: totalParent - montantEcole,
    totalParent,
    tauxCommission,
    fraisSupportesParParents,
  };
}

export function roundUpToMultipleOfFive(amount: number): number {
  return Math.ceil(amount / 5) * 5;
}
