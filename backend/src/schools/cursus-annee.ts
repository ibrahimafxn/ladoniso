import type { Model } from 'mongoose';
import { scopedByEcole } from '../common/tenant-scope';
import {
  cursusCP,
  niveauCompatibleCP,
  NIVEAUX_INSCRIPTION,
} from '../common/niveaux-scolaires';
import type { CampagneInscriptionDocument } from '../inscriptions/campagne-inscription.schema';
import { contexteScolaire } from './annee-active';
import { niveauDansCycles } from './country-profile';
import type { SchoolDocument } from './school.schema';
import { ML_NIVEAUX_PAR_CYCLE } from './education-profile-ml';
import { NiveauSection } from '../sections/section.schema';
import type { CycleScolaire } from '../sections/section.schema';

/** Une campagne peut déroger au cursus de CP. Les autres niveaux restent
 * disponibles en interne même quand le dépôt public est fermé. */
export async function cursusAnnee(
  ecoles: Model<SchoolDocument>,
  campagnes: Model<CampagneInscriptionDocument>,
  ecoleId: string,
  annee?: string,
) {
  const contexte = await contexteScolaire(ecoles, ecoleId);
  if (contexte.pays === 'ML') {
    const niveauxProposes = contexte.cycles.flatMap((cycle) => {
      if (cycle === 'prescolaire')
        return ML_NIVEAUX_PAR_CYCLE.prescolaire;
      if (cycle === 'fondamental_1')
        return ML_NIVEAUX_PAR_CYCLE.fondamental_1;
      if (cycle === 'fondamental_2')
        return ML_NIVEAUX_PAR_CYCLE.fondamental_2;
      if (cycle === 'secondaire_general')
        return ML_NIVEAUX_PAR_CYCLE.secondaire_general;
      const mlCycle =
        cycle === 'maternelle'
          ? 'prescolaire'
          : cycle === 'primaire'
            ? 'fondamental_1'
            : cycle === 'college'
              ? 'fondamental_2'
              : cycle === 'lycee'
                ? 'secondaire_general'
                : null;
      return mlCycle ? ML_NIVEAUX_PAR_CYCLE[mlCycle] : [];
    });
    return {
      active: contexte.active,
      pays: contexte.pays,
      cycles: contexte.cycles,
      niveauxProposes: [...new Set(niveauxProposes)].map((niveau) => niveau as NiveauSection),
    };
  }
  const campagne = contexte.cycles.some((cycle) => cycle === 'primaire')
    ? await campagnes
        .findOne(
          scopedByEcole(ecoleId, { anneeScol: annee ?? contexte.active }),
        )
        .select('niveauxOuverts')
        .lean()
        .exec()
    : null;
  const deuxAns = cursusCP(
    campagne?.niveauxOuverts ?? [],
    contexte.cpEnDeuxAns,
  );
  const niveauxProposes = NIVEAUX_INSCRIPTION.filter(
    (niveau) =>
      niveauDansCycles(contexte.cycles as readonly CycleScolaire[], niveau) &&
      niveauCompatibleCP(niveau, deuxAns),
  );
  return {
    active: contexte.active,
    pays: contexte.pays,
    cycles: contexte.cycles,
    niveauxProposes,
  };
}
