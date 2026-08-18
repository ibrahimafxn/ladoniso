import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Les quatre champs de texte libre de la fiche santé.
 *
 * C'est le SEUL périmètre qu'un parent peut proposer : sa correction porte
 * sur ce qu'il constate chez son enfant, jamais sur ce que l'école atteste.
 */
export class UpdateSanteDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  allergies?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  pathologies?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  traitements?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  medecinContact?: string;
}

/**
 * Ce que la DIRECTION peut écrire en plus : les constats et les décisions
 * qui engagent l'école.
 *
 * Ils sont séparés du DTO parent à dessein. Fusionner les deux aurait suffi
 * à ce qu'un parent poste `vaccinationsAJour: true` sur la route de
 * proposition : la validation l'aurait accepté, le service l'aurait ignoré
 * en silence, et personne n'aurait vu passer la tentative. Ici, le champ est
 * refusé par le `ValidationPipe` (`forbidNonWhitelisted`), ce qui est la
 * bonne réponse à une écriture hors périmètre.
 *
 * Tous les champs restent optionnels : seuls ceux transmis sont écrits, et
 * `null` est une valeur légitime — « non renseigné » se distingue d'un
 * refus explicite.
 */
export class UpdateSanteDirectionDto extends UpdateSanteDto {
  @IsOptional()
  @IsBoolean()
  asthme?: boolean | null;

  @IsOptional()
  @IsBoolean()
  eczema?: boolean | null;

  /** Déclaration du responsable légal, recueillie à l'entretien. */
  @IsOptional()
  @IsBoolean()
  vaccinationsAJour?: boolean | null;

  @IsOptional()
  @IsBoolean()
  autorisationDoliprane?: boolean | null;

  /**
   * Seuil stocké AVEC l'autorisation, et non en constante de code : il figure
   * sur le document signé et doit rester opposable si l'école le fait varier.
   */
  @IsOptional()
  @IsNumber()
  @Min(35)
  @Max(42)
  seuilTemperatureDoliprane?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  numeroAssuranceMaladie?: string;

  /** Texte libre : les unités varient d'un carnet de santé à l'autre. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  poids?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  taille?: string;
}
