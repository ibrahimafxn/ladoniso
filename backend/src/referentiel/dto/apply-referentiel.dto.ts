import { IsEnum, IsMongoId, IsString } from 'class-validator';
import { NiveauSection } from '../../sections/section.schema';

export class ApplyReferentielDto {
  @IsMongoId()
  ecoleId: string;

  @IsMongoId()
  eleveId: string;

  @IsEnum(NiveauSection)
  niveau: NiveauSection;

  @IsString()
  periode: string;
}
