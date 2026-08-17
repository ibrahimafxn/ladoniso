import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import type { TypeDemande } from '../dossier-scolarite.schema';

export class DefinirCampagneDto {
  @Matches(/^\d{4}-\d{4}$/, {
    message: 'anneeScol doit être au format AAAA-AAAA (ex. 2026-2027)',
  })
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

  /** Vide ou absent = tous les niveaux de l'école. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  niveauxOuverts?: string[];
}
