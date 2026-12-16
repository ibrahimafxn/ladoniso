import {
  IsDefined,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ParentProfileDto } from '../../famille/dto/parent-profile.dto';
import { EstTelephoneAfriqueOuest } from '../../common/validators/telephone-afrique-ouest.validator';

const Rogner = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class AcceptParentInvitationDto {
  @IsOptional()
  @Rogner()
  @IsString()
  token?: string;

  @IsOptional()
  @Rogner()
  @IsString()
  code?: string;

  @IsOptional()
  @Rogner()
  @IsString()
  schoolSlug?: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName: string;

  @Rogner()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @EstTelephoneAfriqueOuest()
  telephone: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ParentProfileDto)
  parentProfile: ParentProfileDto;
}
