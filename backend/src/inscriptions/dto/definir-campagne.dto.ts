import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsNotEmpty,
  IsOptional,
} from 'class-validator';
import type { TypeDemande } from '../dossier-scolarite.schema';
import { NIVEAUX_INSCRIPTION } from './deposer-dossier.dto';
import { EstAnneeScolaire } from '../../common/validators/annee-scolaire.validator';

export class DefinirCampagneDto {
  /**
   * Deux années CONSÉCUTIVES, pas deux nombres.
   *
   * Le format seul acceptait « 2026-2030 » ou « 2027-2026 » : une campagne
   * ainsi enregistrée ne correspond à l'année d'aucun dossier, et le portail
   * public reste muet sans que rien ne le signale.
   */
  @EstAnneeScolaire()
  @IsNotEmpty()
  anneeScol: string;

  @IsOptional()
  @IsBoolean()
  ouverte?: boolean;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateOuverture?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateFermeture?: Date;

  /** Vide ou absent = les deux types d'entrée sont acceptés. */
  @IsOptional()
  @IsArray()
  @IsIn(['INSCRIPTION', 'REINSCRIPTION'], { each: true })
  typesDemandeOuverts?: TypeDemande[];

  /**
   * Vide ou absent = tous les niveaux de l'école.
   *
   * Contraint au référentiel : un niveau mal orthographié n'ouvrait aucune
   * inscription tout en affichant une campagne « ouverte ».
   */
  @IsOptional()
  @IsArray()
  @IsIn(NIVEAUX_INSCRIPTION, { each: true })
  niveauxOuverts?: string[];
}
