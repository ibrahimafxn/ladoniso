import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { EstTelephoneAfriqueOuest } from '../../common/validators/telephone-afrique-ouest.validator';
import { EstDateNaissancePlausible } from '../../common/validators/date-naissance.validator';
import {
  DossierCrecheDto,
  FORMULES_HORAIRE,
  NIVEAUX_INSCRIPTION,
  type FormuleHoraireInscription,
  type NiveauInscription,
} from './deposer-dossier.dto';

/**
 * Correction d'un dossier par la DIRECTION, à l'instruction.
 *
 * Le dépôt en ligne est un formulaire rempli par une famille, souvent depuis
 * un téléphone, parfois par quelqu'un qui lit mal le français : il arrive avec
 * un numéro à un chiffre près, une ville mal orthographiée, une mère
 * enregistrée comme père. Jusqu'ici la direction n'avait aucun moyen de le
 * corriger — elle instruisait ce qu'elle voyait, sans pouvoir y toucher, et
 * les erreurs se propageaient telles quelles jusqu'à la fiche élève.
 *
 * Toutes les clés sont optionnelles, et SEULES celles transmises sont
 * écrites. Envoyer un objet partiel n'efface donc jamais le reste : une
 * correction de téléphone ne doit pas faire disparaître un contact d'urgence
 * qui n'était pas à l'écran.
 *
 * Les LISTES, elles, se remplacent en entier : c'est le seul moyen d'en
 * retirer une entrée, et l'écran les envoie toujours complètes.
 */

/** Une chaîne vide est un effacement voulu, pas une valeur. */
const RognerVersNull = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const net = value.trim();
    return net === '' ? null : net;
  });

export class MajEnfantDto {
  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(80)
  prenom?: string;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(80)
  nom?: string;

  /**
   * Contrôlée sur le fond : cette date sert de second facteur au suivi public
   * du dossier. La corriger à la légère fermerait à la famille l'accès à son
   * propre dossier.
   */
  @IsOptional()
  @EstDateNaissancePlausible()
  dateNaissance?: string;

  @IsOptional()
  @IsIn(['Fille', 'Garçon'])
  genre?: 'Fille' | 'Garçon';

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(80)
  villeNaissance?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(60)
  paysNaissance?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(60)
  nationalite?: string | null;
}

/**
 * Un responsable légal. `type`, `prenom` et `nom` sont exigés : le schéma les
 * requiert, et une liste remplacée en bloc ne peut pas contenir d'entrée à
 * moitié vide sans corrompre le dossier.
 */
export class MajResponsableDto {
  @IsIn(['pere', 'mere', 'tuteur'])
  type: 'pere' | 'mere' | 'tuteur';

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(80)
  prenom: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(80)
  nom: string;

  @IsOptional()
  @RognerVersNull()
  @EstTelephoneAfriqueOuest()
  telephone?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(240)
  adresse?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(120)
  situationFamiliale?: string | null;

  @IsOptional()
  @IsBoolean()
  autoriteParentale?: boolean;
}

/** Contact d'urgence ou personne habilitée au retrait — même forme. */
export class MajPersonneDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(120)
  nomComplet: string;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(60)
  lien?: string | null;

  @IsOptional()
  @RognerVersNull()
  @EstTelephoneAfriqueOuest()
  telephone?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email?: string | null;
}

export class MettreAJourDossierDto {
  /**
   * Rectification de classe. Elle emporte la catégorie tarifaire et le
   * référentiel de pièces : le serveur la recalcule, il ne la reçoit pas.
   */
  @IsOptional()
  @IsIn(NIVEAUX_INSCRIPTION)
  niveauDemande?: NiveauInscription;

  @IsOptional()
  @IsIn(FORMULES_HORAIRE)
  formuleHoraire?: FormuleHoraireInscription;

  @IsOptional()
  @ValidateNested()
  @Type(() => MajEnfantDto)
  enfant?: MajEnfantDto;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MajResponsableDto)
  responsables?: MajResponsableDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MajPersonneDto)
  contactsUrgence?: MajPersonneDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MajPersonneDto)
  personnesAutorisees?: MajPersonneDto[];

  /** Biberons, eau, régimes, couches, toilettes. */
  @IsOptional()
  @ValidateNested()
  @Type(() => DossierCrecheDto)
  creche?: DossierCrecheDto;
}
