import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { QUALITES_RESPONSABLE } from '../../auth/user.schema';
import type { QualiteResponsable } from '../../auth/user.schema';
import { EstTelephoneAfriqueOuest } from '../../common/validators/telephone-afrique-ouest.validator';

const Rogner = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

const RognerOptionnel = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const net = value.trim();
    return net === '' ? undefined : net;
  });

/**
 * Données réutilisables d'un responsable de famille.
 *
 * Les prénom/nom/e-mail restent sur `User`, car ils appartiennent à l'identité
 * du compte. Ce DTO ne contient que ce qui est spécifique au rôle de parent.
 */
export class ParentProfileDto {
  @IsIn(QUALITES_RESPONSABLE)
  qualite: QualiteResponsable;

  @Rogner()
  @IsString()
  @EstTelephoneAfriqueOuest()
  telephone: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(250)
  adresse?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(80)
  situationFamiliale?: string;

  /** Valeur explicite : `false` est une réponse valide, pas une absence. */
  @IsBoolean()
  autoriteParentale: boolean;
}

/**
 * Mise à jour ultérieure du profil. Tous les champs sont optionnels afin que
 * l'API puisse évoluer sans forcer le client à renvoyer le document entier.
 */
export class UpdateParentProfileDto {
  @IsOptional()
  @IsIn(QUALITES_RESPONSABLE)
  qualite?: QualiteResponsable;

  @IsOptional()
  @RognerOptionnel()
  @EstTelephoneAfriqueOuest()
  telephone?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(250)
  adresse?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(80)
  situationFamiliale?: string;

  @IsOptional()
  @IsBoolean()
  autoriteParentale?: boolean;
}
