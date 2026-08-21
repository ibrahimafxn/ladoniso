import {
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateFoyerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nomAffichage: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  eleveIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  responsableIds?: string[];

  @IsOptional()
  @IsMongoId()
  creeDepuisDossierId?: string;
}
