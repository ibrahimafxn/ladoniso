import { IsDateString, IsMongoId } from 'class-validator';

export class MarquerSectionMangeDto {
  @IsMongoId()
  sectionId: string;

  @IsDateString()
  date: string;
}
