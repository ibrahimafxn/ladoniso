import { IsString, Matches } from 'class-validator';

/**
 * Désactivation du second facteur : le code TOTP courant fait office de
 * ré-authentification forte. Voir AuthService.disableMfa.
 */
export class MfaDisableDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Le code doit comporter 6 chiffres' })
  code: string;
}
