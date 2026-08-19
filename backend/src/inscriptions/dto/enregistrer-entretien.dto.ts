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
 * Chaque réponse a TROIS états, et non deux : `true` (accordé), `false`
 * (refusé) et `null` (personne n'a encore répondu). Le deuxième état et le
 * troisième ne disent pas la même chose — un refus est une décision opposable,
 * une absence de réponse est une question en attente, et c'est elle qui doit
 * continuer d'apparaître dans la complétude du dossier.
 *
 * L'exigence ARTCI d'un registre opposable n'est pas relâchée pour autant :
 * elle se déplace au moment de la VALIDATION (`valide: true`), qui refuse de
 * s'exécuter tant qu'une réponse manque. Avant cela, l'écran enregistre un
 * brouillon — la direction peut recueillir en plusieurs fois sans que le
 * dossier prétende détenir des accords qu'elle n'a pas obtenus.
 */
export class EnregistrerEntretienDto {
  // ── Consentements ────────────────────────────────────────────────────

  @IsOptional()
  @IsBoolean()
  droitImage?: boolean | null;

  @IsOptional()
  @IsBoolean()
  initiationIslamique?: boolean | null;

  @IsOptional()
  @IsBoolean()
  activitesSorties?: boolean | null;

  @IsOptional()
  @IsBoolean()
  retraitParPersonnesAutorisees?: boolean | null;

  @IsOptional()
  @IsBoolean()
  reglementInterieurAccepte?: boolean | null;

  // ── Déclarations de santé ────────────────────────────────────────────
  //
  // Deux déclarations, pas une fiche médicale : la santé se constate sur
  // pièce et se tient à jour sur la fiche élève. Celles-ci engagent l'école,
  // donc elles sont recueillies devant témoin.

  @IsOptional()
  @IsBoolean()
  vaccinationsAJour?: boolean | null;

  @IsOptional()
  @IsBoolean()
  autorisationDoliprane?: boolean | null;

  // ── Engagement financier ─────────────────────────────────────────────

  @IsOptional()
  @IsIn(['mensuel', 'trimestriel', 'annuel'])
  modePaiement?: 'mensuel' | 'trimestriel' | 'annuel' | null;

  @IsOptional()
  @IsBoolean()
  engagementAccepte?: boolean | null;

  /**
   * `false` (défaut) enregistre un brouillon : les réponses obtenues sont
   * conservées, mais l'entretien n'est PAS attesté et l'inscription reste
   * fermée. `true` atteste l'entretien — et exige alors que tout soit
   * répondu.
   */
  @IsOptional()
  @IsBoolean()
  valide?: boolean;

  /**
   * Parent présent à l'entretien. Facultatif : à défaut, le registre retombe
   * sur le premier responsable du dossier, comme pour un dépôt en ligne.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  signataireNom?: string;
}
