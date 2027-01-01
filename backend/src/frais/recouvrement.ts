import { BadRequestException } from '@nestjs/common';
import { scopedByEcole } from '../common/tenant-scope';
import type { StatutFrais, TypeFrais } from './frais.schema';

export interface FiltresRecouvrement {
  sectionId?: string;
  type?: TypeFrais;
  statut?: StatutFrais;
  debut?: string;
  fin?: string;
}

export function periodeEcheances({ debut, fin }: FiltresRecouvrement) {
  if (debut && fin && debut > fin) {
    throw new BadRequestException(
      'La date de début doit précéder la date de fin.',
    );
  }
  // Journées civiles incluses à Bamako (UTC), y compris les heures après minuit.
  return {
    ...(debut && { $gte: new Date(debut) }),
    ...(fin && { $lt: new Date(Date.parse(fin) + 86_400_000) }),
  };
}

export function impayesExigibles(
  ecoleId: string,
  anneeScol: string,
  au = new Date(),
) {
  if (typeof anneeScol !== 'string' || !/^\d{4}-\d{4}$/.test(anneeScol)) {
    throw new BadRequestException('Année scolaire invalide');
  }
  return scopedByEcole(ecoleId, {
    anneeScol,
    statut: { $in: ['IMPAYE', 'PARTIEL'] satisfies StatutFrais[] },
    dateEcheance: { $lte: au },
    $expr: { $gt: ['$montantDu', '$montantPaye'] },
  });
}

export function tauxRecouvre(paye: number, du: number): number | null {
  return du > 0 ? Math.round((paye * 10_000) / du) / 100 : null;
}

// Les reçus historiques précèdent l’introduction du statut.
export function paiementsConfirmes() {
  return {
    $or: [{ statut: 'CONFIRME' as const }, { statut: { $exists: false } }],
  };
}
