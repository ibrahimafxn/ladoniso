import { IsMongoId, IsOptional, IsString } from 'class-validator';

export class InscrireEleveActiviteDto {
  @IsMongoId()
  eleveId: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
