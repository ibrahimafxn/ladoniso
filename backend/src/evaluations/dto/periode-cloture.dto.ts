import { IsEnum, Matches } from 'class-validator';
import { Trimestre } from '../evaluation.schema';

/**
 * Entrée validée pour clôturer/rouvrir/consulter le statut d'un trimestre.
 * Sans cette validation, un `anneeScol`/`trimestre` mal formé (casse, espace,
 * valeur hors enum) insère un document de clôture qui ne correspondra jamais
 * aux évaluations réelles — le verrou paraîtrait actif sans jamais bloquer
 * personne, ou inversement resterait injoignable pour être rouvert.
 */
export class PeriodeClotureDto {
  @Matches(/^\d{4}-\d{4}$/, {
    message: "L'année scolaire doit respecter le format AAAA-AAAA",
  })
  anneeScol: string;

  @IsEnum(Trimestre)
  trimestre: Trimestre;
}
