import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsMongoId,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Types } from 'mongoose';

@Schema({ _id: false })
export class Groupe {
  @Prop({ required: true })
  @IsString()
  @Matches(/\S/)
  @MaxLength(48)
  nom: string;
  @Prop({ type: String, enum: ['fixe', 'besoin'], required: true })
  @IsIn(['fixe', 'besoin'])
  type: 'fixe' | 'besoin';
  @Prop({ type: [String] })
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  membres: string[];
}

export class SauverGroupesDto {
  @IsInt() @Min(0) revision: number;
  @Matches(/^\d{4}-\d{4}$/) anneeScol: string;
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => Groupe)
  groupes: Groupe[];
}

@Schema({ timestamps: true, collection: 'groupes_classe' })
export class GroupesClasse {
  @Prop({ type: Types.ObjectId, required: true }) ecoleId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) sectionId: Types.ObjectId;
  @Prop({ required: true }) anneeScol: string;
  @Prop({ required: true }) revision: number;
  @Prop({ type: [SchemaFactory.createForClass(Groupe)] }) groupes: Groupe[];
}
export const GroupesSchema = SchemaFactory.createForClass(GroupesClasse);
GroupesSchema.index(
  { ecoleId: 1, sectionId: 1, anneeScol: 1 },
  { unique: true },
);
