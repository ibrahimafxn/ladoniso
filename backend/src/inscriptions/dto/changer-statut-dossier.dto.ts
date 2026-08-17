import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { STATUTS_DOSSIER } from '../dossier-scolarite.schema';
import type { StatutDossier } from '../dossier-scolarite.schema';

/**
 * `INSCRIT` est volontairement absent : ce passage a des effets de bord
 * (création ou mise à jour de la fiche élève, affectation à une classe) et
 * s'effectue par la route dédiée `/:id/inscrire`.
 */
const STATUTS_PILOTABLES = STATUTS_DOSSIER.filter((s) => s !== 'INSCRIT');

export class ChangerStatutDossierDto {
  @IsIn(STATUTS_PILOTABLES)
  statut: StatutDossier;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motif?: string;
}
