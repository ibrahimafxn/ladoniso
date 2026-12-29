import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNumber,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class AnneeCoursDto {
  @Matches(/^\d{4}-\d{4}$/) anneeScol: string;
}

export class AffectationDto extends AnneeCoursDto {
  @IsMongoId() sectionId: string;
  @IsString() @MaxLength(90) @Matches(/\S/) libelle: string;
  @IsNumber() @Min(0.01) coefficient: number;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  enseignants: string[];
}

@Schema({ timestamps: true, collection: 'cours_matieres' })
export class Cours {
  @Prop({ type: Types.ObjectId, required: true }) ecoleId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) sectionId: Types.ObjectId;
  @Prop({ required: true }) anneeScol: string;
  @Prop({ required: true }) cle: string;
  @Prop({ required: true }) libelle: string;
  @Prop({ required: true, min: 0.01 }) coefficient: number;
  @Prop({ type: [Types.ObjectId] }) enseignants: Types.ObjectId[];
}
export const CoursSchema = SchemaFactory.createForClass(Cours);
CoursSchema.index(
  { ecoleId: 1, anneeScol: 1, sectionId: 1, cle: 1 },
  { unique: true },
);
CoursSchema.index({ ecoleId: 1, anneeScol: 1, enseignants: 1 });
