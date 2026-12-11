import { IsIn, IsOptional } from 'class-validator';
import { EstAnneeScolaire } from '../../common/validators/annee-scolaire.validator';
import type { TypeDemande } from '../dossier-scolarite.schema';

export class RelancesPaiementDto {
  @IsOptional() @EstAnneeScolaire() anneeScol?: string;
  @IsOptional()
  @IsIn(['INSCRIPTION', 'REINSCRIPTION'])
  typeDemande?: TypeDemande;
}
