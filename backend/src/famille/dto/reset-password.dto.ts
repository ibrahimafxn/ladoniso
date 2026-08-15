import { IsString, IsNotEmpty } from 'class-validator';

/**
 * Volontairement PAS de contrôle de robustesse ici (`@IsStrongPassword`) :
 * le `ValidationPipe` global s'exécute avant le contrôleur, donc avant la
 * vérification d'autorisation faite dans `FamilleService.resetPassword()`.
 * Un appelant non habilité ne doit recevoir qu'un refus d'accès, jamais un
 * signal sur la validité du mot de passe qu'il a soumis — ce contrôle reste
 * dans le service, après `assertCanAdministerUser`.
 */
export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  password: string;
}
