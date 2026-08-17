import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * Ce que la direction recueille pendant l'entretien de présentation.
 *
 * La fiche en ligne ne collecte plus ni consentements ni engagement financier
 * (décision direction du 2026-08-18) : ce sont des données qui se valident
 * ensemble, en présence de la famille. Ce DTO est leur unique porte d'entrée.
 *
 * Chaque consentement est un booléen EXPLICITE et obligatoire : « non coché »
 * doit vouloir dire « refusé », pas « oublié ». C'est ce qui distingue un
 * registre opposable d'une collection de cases vides — et c'est le point
 * regardé de près par l'ARTCI.
 */
export class EnregistrerEntretienDto {
  // ── Consentements ────────────────────────────────────────────────────

  @IsBoolean()
  droitImage: boolean;

  @IsBoolean()
  initiationIslamique: boolean;

  @IsBoolean()
  activitesSorties: boolean;

  @IsBoolean()
  retraitParPersonnesAutorisees: boolean;

  @IsBoolean()
  reglementInterieurAccepte: boolean;

  // ── Déclarations de santé ────────────────────────────────────────────
  //
  // Deux déclarations, pas une fiche médicale : la santé se constate sur
  // pièce et se tient à jour sur la fiche élève. Celles-ci engagent l'école,
  // donc elles sont recueillies devant témoin.

  @IsBoolean()
  vaccinationsAJour: boolean;

  @IsBoolean()
  autorisationDoliprane: boolean;

  // ── Engagement financier ─────────────────────────────────────────────

  @IsIn(['mensuel', 'trimestriel', 'annuel'])
  modePaiement: 'mensuel' | 'trimestriel' | 'annuel';

  @IsBoolean()
  engagementAccepte: boolean;

  /**
   * Parent présent à l'entretien. Facultatif : à défaut, le registre retombe
   * sur le premier responsable du dossier, comme pour un dépôt en ligne.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  signataireNom?: string;
}
