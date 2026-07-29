import { IsNotEmpty, IsString } from 'class-validator';

export class ClotureBreachDto {
  @IsString()
  @IsNotEmpty()
  mesuresCorrectives: string;
}
