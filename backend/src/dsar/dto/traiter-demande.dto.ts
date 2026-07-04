import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { StatutDemandeDsar } from '../demande-dsar.schema';

export class TraiterDemandeDto {
  @IsIn(['TRAITEE', 'REFUSEE'])
  statut: Exclude<StatutDemandeDsar, 'EN_ATTENTE'>;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reponse?: string;
}
