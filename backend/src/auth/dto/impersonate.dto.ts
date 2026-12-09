import {
  IsOptional,
  IsBoolean,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Corps de POST /auth/impersonate/:ecoleId.
 *
 * L'incarnation donne au SUPER_ADMIN les droits d'un administrateur d'école.
 * Chaque accès exceptionnel doit donc porter un motif explicite, journalisé
 * dans l'audit append-only.
 */
export class ImpersonateDto {
  @IsString()
  @MinLength(10, {
    message:
      'Le motif doit contenir au moins 10 caractères (ex. « Ticket #42 — assistance saisie présences »).',
  })
  @MaxLength(500)
  motif: string;

  @IsOptional() @IsBoolean() readOnly?: boolean;
}
