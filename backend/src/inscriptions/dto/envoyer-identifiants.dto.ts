import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class IdentifiantParentDto {
  @IsEmail()
  @MaxLength(160)
  email: string;

  /**
   * Absent pour un compte préexistant : ses identifiants sont inchangés, et
   * le message le dira au lieu d'annoncer un mot de passe vide.
   */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  motDePasseTemporaire?: string;
}

/**
 * Envoi des identifiants d'accès aux parents, après une inscription.
 *
 * Le mot de passe provisoire n'est stocké NULLE PART : il n'existe que dans
 * la réponse de l'inscription, affichée une fois. C'est donc l'écran qui le
 * renvoie ici pour l'expédier — il vient du serveur, il y retourne, et rien
 * n'en garde trace ensuite. Le service vérifie que chaque adresse appartient
 * bien à un parent de cet enfant : une direction ne peut pas s'en servir pour
 * écrire à une adresse arbitraire.
 */
export class EnvoyerIdentifiantsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => IdentifiantParentDto)
  destinataires: IdentifiantParentDto[];
}
