import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class CreerGrilleLadonisoDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{4}$/)
  anneeScol: string;

  @IsOptional()
  @IsBoolean()
  publier?: boolean;

  @IsOptional()
  @IsBoolean()
  nouvelleVersion?: boolean;
}
