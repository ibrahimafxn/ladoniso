import { IsMongoId, IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class ClotureAnneeDto {
  /**
   * Conservé pour compatibilité avec les anciens clients : l'école effective
   * est TOUJOURS celle du JWT (@CurrentEcole). S'il est fourni, le
   * TenantGuard vérifie qu'il correspond à l'école de l'utilisateur.
   */
  @IsOptional()
  @IsMongoId()
  ecoleId?: string;

  @IsString()
  @IsNotEmpty()
  anneeScol: string; // année à clôturer, ex: "2025-2026"
}
