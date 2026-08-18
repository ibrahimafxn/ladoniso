import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewAbsenceJustificationDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  decisionNote?: string;
}
