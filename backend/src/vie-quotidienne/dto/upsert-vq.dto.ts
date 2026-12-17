import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { Repas, Sieste, Humeur } from '../vie-quotidienne.schema';

export class UpsertVqDto {
  @IsOptional() @IsMongoId() ecoleId: string;
  @IsMongoId() eleveId: string;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @IsOptional() @IsEnum(Repas) repas?: Repas | null;
  @IsOptional() @IsArray() @IsString({ each: true }) menuCantine?: string[];
  @IsOptional() @IsString() platPrincipal?: string | null;
  @IsOptional() @IsString() accompagnement?: string | null;
  @IsOptional() @IsString() dessert?: string | null;
  @IsOptional() @IsString() boisson?: string | null;
  @IsOptional() @IsEnum(Sieste) sieste?: Sieste | null;
  @IsOptional() @IsEnum(Humeur) humeur?: Humeur | null;
  @IsOptional() @IsArray() @IsString({ each: true }) activites?: string[];
  @IsOptional() @IsString() commentaire?: string | null;
  @IsOptional() @IsBoolean() medicamentAdministre?: boolean;
  @IsOptional() @IsString() noteMedicament?: string | null;
}
