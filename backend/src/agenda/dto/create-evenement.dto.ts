import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { Destinataires, TypeEvenement } from '../evenement.schema';

export class CreateEvenementDto {
  @IsOptional()
  @IsMongoId()
  ecoleId?: string;

  @IsString()
  @IsNotEmpty()
  titre: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsDateString()
  dateDebut: string;

  @IsDateString()
  dateFin: string;

  @IsEnum(TypeEvenement)
  type: TypeEvenement;

  @IsOptional()
  @IsEnum(Destinataires)
  destinataires?: Destinataires;

  @IsOptional()
  @IsMongoId()
  sectionId?: string;

  @IsOptional()
  @IsString()
  coverMinioPath?: string;

  @IsOptional()
  @IsBoolean()
  visibleParents?: boolean;
}
