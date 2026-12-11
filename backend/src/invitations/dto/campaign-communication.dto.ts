import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { TypeDemande } from '../../inscriptions/dossier-scolarite.schema';

export class CampaignCommunicationQueryDto {
  @IsOptional()
  @IsIn(['INSCRIPTION', 'REINSCRIPTION'])
  typeDemande?: TypeDemande;
}

export class SendCampaignEmailDto extends CampaignCommunicationQueryDto {
  @IsEmail()
  @MaxLength(160)
  email: string;

  @IsOptional() @IsString() @MaxLength(80) firstName?: string;
  @IsOptional() @IsString() @MaxLength(80) lastName?: string;
}
