import {
  IsDateString,
  IsIn,
  IsMongoId,
  IsOptional,
  Matches,
} from 'class-validator';
import type { StatutFrais, TypeFrais } from '../frais.schema';
import type { FiltresRecouvrement } from '../recouvrement';
import { TYPES_FRAIS } from './create-frais.dto';

export class DashboardFraisDto implements FiltresRecouvrement {
  @Matches(/^\d{4}-\d{4}$/)
  anneeScol: string;

  @IsOptional()
  @IsMongoId()
  sectionId?: string;

  @IsOptional()
  @IsIn(TYPES_FRAIS)
  type?: TypeFrais;

  @IsOptional()
  @IsIn(['IMPAYE', 'PARTIEL', 'SOLDE'])
  statut?: StatutFrais;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  debut?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  fin?: string;
}
