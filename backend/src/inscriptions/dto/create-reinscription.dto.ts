import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { ReinscriptionParcours } from '../reinscription.schema';

const NIVEAUX_CRECHE = ['NIDO', 'NIDO_PLUS', 'TPS'] as const;
const NIVEAUX_MATERNELLE_ELEMENTAIRE = [
  'PS',
  'MS',
  'GS',
  'CP',
  'CE1',
  'CE2',
  'CM1',
  'CM2',
] as const;
const TOUS_NIVEAUX = [
  ...NIVEAUX_CRECHE,
  ...NIVEAUX_MATERNELLE_ELEMENTAIRE,
] as const;

export class ReinscriptionPersonneDto {
  @IsOptional()
  @IsString()
  nomComplet?: string;

  @IsOptional()
  @IsString()
  telephone?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  lien?: string;
}

export class ReinscriptionEnfantDto {
  @IsString()
  @IsNotEmpty()
  nomComplet: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateNaissance: string;

  @IsIn(['Fille', 'Garçon'])
  genre: 'Fille' | 'Garçon';

  @IsString()
  @IsNotEmpty()
  lieuNaissance: string;

  @IsString()
  @IsNotEmpty()
  nationalite: string;

  @IsOptional()
  @IsString()
  ageEntree?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20)
  nombreFreresSoeurs?: number;
}

export class ReinscriptionParentsDto {
  @ValidateNested()
  @Type(() => ReinscriptionPersonneDto)
  pere: ReinscriptionPersonneDto;

  @ValidateNested()
  @Type(() => ReinscriptionPersonneDto)
  mere: ReinscriptionPersonneDto;
}

export class ReinscriptionMedicalDto {
  @IsOptional()
  @IsString()
  poids?: string;

  @IsOptional()
  @IsString()
  taille?: string;

  @IsOptional()
  @IsString()
  numeroAssuranceMaladie?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ReinscriptionPersonneDto)
  medecinTraitant?: ReinscriptionPersonneDto;

  @IsOptional()
  @IsString()
  adresseMedecin?: string;

  @IsOptional()
  @IsString()
  allergies?: string;

  @IsOptional()
  @IsBoolean()
  asthme?: boolean;

  @IsOptional()
  @IsBoolean()
  eczema?: boolean;

  @IsOptional()
  @IsString()
  autresProblemes?: string;

  @IsOptional()
  @IsString()
  antecedentsMedicaux?: string;

  @IsOptional()
  @IsString()
  traitementsEnCours?: string;

  @IsBoolean()
  vaccinationsAJour: boolean;

  @IsBoolean()
  autorisationUrgenceDoliprane: boolean;
}

export class ReinscriptionAutorisationsDto {
  @IsBoolean()
  initiationIslamique: boolean;

  @IsBoolean()
  activitesSorties: boolean;

  @IsBoolean()
  droitImage: boolean;

  @IsBoolean()
  retraitParPersonnesAutorisees: boolean;

  @IsBoolean()
  reglementInterieurAccepte: boolean;
}

export class ReinscriptionFinancierDto {
  @IsString()
  @IsNotEmpty()
  responsableNom: string;

  @IsIn(['mensuel', 'trimestriel', 'annuel'])
  modePaiement: 'mensuel' | 'trimestriel' | 'annuel';

  @IsBoolean()
  engagementAccepte: boolean;
}

export class ReinscriptionCrecheDto {
  @IsOptional()
  @IsString()
  nombreBiberons?: string;

  @IsOptional()
  @IsString()
  quantiteEauMl?: string;

  @IsOptional()
  @IsString()
  temperatureBiberon?: string;

  @IsOptional()
  @IsIn(['mixe', 'morceaux', 'non_concerne'])
  textureRepas?: 'mixe' | 'morceaux' | 'non_concerne';

  @IsOptional()
  @IsBoolean()
  mangeDeTout?: boolean;

  @IsOptional()
  @IsString()
  alimentsNonIntroduits?: string;

  @IsOptional()
  @IsString()
  regimesParticuliers?: string;

  @IsOptional()
  @IsIn(['journee', 'sieste', 'non'])
  couches?: 'journee' | 'sieste' | 'non';

  @IsOptional()
  @IsString()
  cremeFesses?: string;

  @IsOptional()
  @IsIn(['seul', 'accompagne', 'sollicite'])
  toilettes?: 'seul' | 'accompagne' | 'sollicite';
}

export class CreateReinscriptionDto {
  @IsIn(['creche', 'maternelle-elementaire'])
  parcours: ReinscriptionParcours;

  /**
   * Première inscription ou réinscription. Par défaut REINSCRIPTION pour
   * rester compatible avec le formulaire public existant, qui ne connaît
   * que ce cas.
   */
  @IsOptional()
  @IsIn(['INSCRIPTION', 'REINSCRIPTION'])
  typeDemande?: 'INSCRIPTION' | 'REINSCRIPTION';

  /**
   * Jeton nominatif remis par l'école. Obligatoire en réinscription : il
   * remplace le rapprochement par nom, qui pouvait écrire les données d'un
   * enfant sur la fiche d'un autre.
   */
  @IsOptional()
  @IsString()
  jeton?: string;

  /**
   * Clé anti-double-soumission fournie par le client. Sur réseau mobile,
   * un double clic ou une reprise de connexion créait deux dossiers.
   */
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  redoublant?: boolean;

  @IsIn(TOUS_NIVEAUX)
  niveauDemande: (typeof TOUS_NIVEAUX)[number];

  @IsIn([
    'journee_complete_cantine',
    'demi_journee_sans_cantine',
    'journee_complete_sans_cantine_bebe',
  ])
  formuleHoraire:
    | 'journee_complete_cantine'
    | 'demi_journee_sans_cantine'
    | 'journee_complete_sans_cantine_bebe';

  @ValidateNested()
  @Type(() => ReinscriptionEnfantDto)
  enfant: ReinscriptionEnfantDto;

  @ValidateNested()
  @Type(() => ReinscriptionParentsDto)
  parents: ReinscriptionParentsDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReinscriptionPersonneDto)
  urgences: ReinscriptionPersonneDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReinscriptionPersonneDto)
  personnesAutorisees: ReinscriptionPersonneDto[];

  @IsOptional()
  @IsString()
  attentesObjectifs?: string;

  @ValidateNested()
  @Type(() => ReinscriptionMedicalDto)
  medical: ReinscriptionMedicalDto;

  @ValidateNested()
  @Type(() => ReinscriptionAutorisationsDto)
  autorisations: ReinscriptionAutorisationsDto;

  @ValidateNested()
  @Type(() => ReinscriptionFinancierDto)
  financier: ReinscriptionFinancierDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ReinscriptionCrecheDto)
  creche?: ReinscriptionCrecheDto;
}
