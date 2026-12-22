import { IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';

export class TransfertClasseDto {
  @IsMongoId()
  sectionId: string;

  @IsMongoId()
  sourceId: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  motif?: string;
}
