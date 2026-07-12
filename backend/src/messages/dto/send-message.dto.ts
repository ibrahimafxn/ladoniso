import {
  ArrayMaxSize,
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

const normalizeDestinataireIds = (value: unknown): unknown => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    return trimmed
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }
  return value;
};

export class SendMessageDto {
  @IsMongoId()
  ecoleId: string;

  @IsMongoId()
  @IsOptional()
  destinataireId: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true })
  @IsOptional()
  @Transform(({ value }) => normalizeDestinataireIds(value))
  destinataireIds?: string[];

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  sujet: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  corps: string;
}

export class SendVoiceMessageDto extends SendMessageDto {
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true })
  @IsOptional()
  @Transform(({ value }) => normalizeDestinataireIds(value))
  declare destinataireIds?: string[];

  @IsString()
  @IsOptional()
  audioDurationSeconds?: string;
}
