import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { EstTelephoneAfriqueOuest } from '../../common/validators/telephone-afrique-ouest.validator';
import { EstDateNaissancePlausible } from '../../common/validators/date-naissance.validator';
import { QUALITES_RESPONSABLE } from '../../auth/user.schema';
import type { QualiteResponsable } from '../../auth/user.schema';

export const NIVEAUX_INSCRIPTION = [
  'NIDO',
  'NIDO_PLUS',
  'TPS',
  'PS',
  'MS',
  'GS',
  'CP',
  'CE1',
  'CE2',
  'CM1',
  'CM2',
] as const;

export type NiveauInscription = (typeof NIVEAUX_INSCRIPTION)[number];

export const FORMULES_HORAIRE = [
  'journee_complete_cantine',
  'demi_journee_sans_cantine',
  'journee_complete_sans_cantine_bebe',
] as const;

export type FormuleHoraireInscription = (typeof FORMULES_HORAIRE)[number];

const Rogner = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

const RognerOptionnel = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const net = value.trim();
    return net === '' ? undefined : net;
  });

/**
 * Identité d'un responsable telle que la famille la déclare pour CE dossier.
 *
 * Elle est volontairement un snapshot : une modification ultérieure du profil
 * du compte ne réécrit pas un dossier administratif déjà déposé.
 */
export class DossierIdentiteDto {
  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(80)
  prenom?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(80)
  nom?: string;

  @IsOptional()
  @RognerOptionnel()
  @EstTelephoneAfriqueOuest()
  telephone?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(250)
  adresse?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(80)
  situationFamiliale?: string;

  @IsOptional()
  @IsBoolean()
  autoriteParentale?: boolean;
}

export class DossierContactUrgenceDto {
  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(120)
  nomComplet?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsString()
  @MaxLength(60)
  lien?: string;

  @IsOptional()
  @RognerOptionnel()
  @EstTelephoneAfriqueOuest()
  telephone?: string;

  @IsOptional()
  @RognerOptionnel()
  @IsEmail()
  @MaxLength(160)
  email?: string;
}

export class DossierEnfantDto {
  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  prenom: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  nom: string;

  @EstDateNaissancePlausible()
  dateNaissance: string;

  @IsIn(['Fille', 'Garçon'])
  genre: 'Fille' | 'Garçon';

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  villeNaissance: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  paysNaissance: string;

  @Rogner()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  nationalite: string;
}

export class DossierParentsDto {
  @ValidateNested()
  @Type(() => DossierIdentiteDto)
  pere: DossierIdentiteDto;

  @ValidateNested()
  @Type(() => DossierIdentiteDto)
  mere: DossierIdentiteDto;

  /**
   * Présent lorsque le déposant est tuteur/trice ou lorsqu'un tuteur doit
   * figurer en plus des parents. Facultatif pour préserver les anciens clients.
   */
  @IsOptional()
  @ValidateNested()
  @Type(() => DossierIdentiteDto)
  tuteur?: DossierIdentiteDto;
}

export class DossierAutorisationsDto {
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

  @IsBoolean()
  vaccinationsAJour: boolean;

  @IsBoolean()
  autorisationUrgenceDoliprane: boolean;
}

export class DossierFinancierDto {
  @IsIn(['mensuel', 'trimestriel', 'annuel'])
  modePaiement: 'mensuel' | 'trimestriel' | 'annuel';

  @IsBoolean()
  engagementAccepte: boolean;
}

export class DossierCrecheDto {
  @IsOptional()
  @IsString()
  nombreBiberons?: string;

  @IsOptional()
  @IsString()
  quantiteEauMl?: string;

  @IsOptional()
  @IsString()
  regimesParticuliers?: string;

  @IsOptional()
  @IsIn(['journee', 'sieste', 'non'])
  couches?: 'journee' | 'sieste' | 'non';

  @IsOptional()
  @IsIn(['seul', 'accompagne', 'sollicite'])
  toilettes?: 'seul' | 'accompagne' | 'sollicite';
}

export class DeposerDossierDto {
  @IsIn(NIVEAUX_INSCRIPTION)
  niveauDemande: NiveauInscription;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsIn(FORMULES_HORAIRE)
  formuleHoraire: FormuleHoraireInscription;

  @ValidateNested()
  @Type(() => DossierEnfantDto)
  enfant: DossierEnfantDto;

  @ValidateNested()
  @Type(() => DossierParentsDto)
  parents: DossierParentsDto;

  /**
   * Relation du compte qui remplit le dossier. Le serveur s'en sert pour
   * compléter les champs absents depuis le profil parent authentifié ; elle
   * reste propre au dossier afin de gérer les familles recomposées/tutelles.
   */
  @IsOptional()
  @IsIn(QUALITES_RESPONSABLE)
  qualiteDeclarant?: QualiteResponsable;

  @IsOptional()
  @IsBoolean()
  pereNonRenseigne?: boolean;

  @IsOptional()
  @IsBoolean()
  mereNonRenseignee?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DossierContactUrgenceDto)
  contactsUrgence: DossierContactUrgenceDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DossierAutorisationsDto)
  autorisations?: DossierAutorisationsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => DossierFinancierDto)
  financier?: DossierFinancierDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => DossierCrecheDto)
  creche?: DossierCrecheDto;
}
