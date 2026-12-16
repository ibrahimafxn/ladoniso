import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

/**
 * Fiche élève tenue par la direction.
 *
 * Ce que ce DTO NE couvre pas est aussi important que ce qu'il couvre :
 *
 *  - la SANTÉ passe par `PUT /eleves/:id/sante`, qui chiffre les champs
 *    libres et journalise chaque lecture comme chaque écriture (ACCESS_SANTE
 *    / UPDATE_SANTE). La rapatrier ici aurait contourné cette traçabilité
 *    sans que rien ne le signale — exactement le genre de régression que le
 *    dossier ARTCI ne pardonne pas ;
 *  - la VULNÉRABILITÉ passe par `PATCH /eleves/:id/vulnerabilite`, qui
 *    horodate l'examen ;
 *  - la SECTION et les PARENTS relèvent de l'affectation et du
 *    cloisonnement, pas de la tenue de fiche.
 *
 * Tout est optionnel : seules les clés transmises sont écrites.
 */

/** Une chaîne vide vaut effacement — c'est la seule façon de revenir en arrière. */
const RognerVersNull = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const net = value.trim();
    return net === '' ? null : net;
  });

const Rogner = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/**
 * Un responsable légal.
 *
 * `_id` est TRANSMIS par l'écran et n'est pas décoratif : le sous-document
 * porte `userId`, le lien vers le compte famille. Une liste remplacée sans
 * lui ré-attribuerait des identifiants neufs et couperait l'accès des parents
 * à leur propre enfant — le cloisonnement s'appuie sur ce lien.
 */
export class FicheResponsableDto {
  @IsOptional()
  @IsString()
  versionCompte?: string;

  @IsOptional()
  @IsMongoId()
  _id?: string;

  @IsIn(['pere', 'mere', 'tuteur'])
  type: 'pere' | 'mere' | 'tuteur';

  @Rogner()
  @IsString()
  @MaxLength(80)
  prenom: string;

  @Rogner()
  @IsString()
  @MaxLength(80)
  nom: string;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(30)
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

/** Contact à joindre dans l'urgence — lisible sans déchiffrer quoi que ce soit. */
export class FicheContactUrgenceDto {
  @IsOptional()
  @IsMongoId()
  _id?: string;

  @Rogner()
  @IsString()
  @MaxLength(120)
  nomComplet: string;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(60)
  lien?: string | null;
}

/**
 * Personne habilitée à récupérer l'enfant.
 *
 * `_id` sert ici à préserver `photoMinioPath` : la photo est déposée par une
 * route séparée, et une liste remplacée en bloc la ferait disparaître sans
 * que personne ne s'en aperçoive avant la sortie de l'école.
 */
export class FichePersonneAutoriseeDto {
  @IsOptional()
  @IsMongoId()
  _id?: string;

  @Rogner()
  @IsString()
  @MaxLength(80)
  prenom: string;

  @Rogner()
  @IsString()
  @MaxLength(80)
  nom: string;

  @Rogner()
  @IsString()
  @MaxLength(60)
  lienAvecEnfant: string;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(30)
  telephone?: string | null;
}

/**
 * Habitudes de crèche, VIVANTES.
 *
 * Elles quittent le dossier — figé après décision — pour la fiche : un enfant
 * passe des biberons au verre en cours d'année, et c'est l'équipe qui le
 * constate.
 */
export class FicheCrecheDto {
  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(120)
  nombreBiberons?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(120)
  quantiteEauMl?: string | null;

  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(500)
  regimesParticuliers?: string | null;

  @IsOptional()
  @IsIn(['journee', 'sieste', 'non'])
  couches?: 'journee' | 'sieste' | 'non' | null;

  @IsOptional()
  @IsIn(['seul', 'accompagne', 'sollicite'])
  toilettes?: 'seul' | 'accompagne' | 'sollicite' | null;
}

/**
 * Autorisations diverses.
 *
 * `null` reste distinct de `false` : un parent qui REFUSE l'initiation
 * religieuse n'est pas dans la même situation qu'un parent à qui personne
 * n'a posé la question, et le registre ARTCI doit pouvoir les distinguer.
 */
export class FicheAutorisationsDto {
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
}

export class MettreAJourFicheDto {
  @IsOptional()
  @Rogner()
  @IsString()
  @MaxLength(80)
  prenom?: string;

  @IsOptional()
  @Rogner()
  @IsString()
  @MaxLength(80)
  nom?: string;

  @IsOptional()
  @IsIn(['Garçon', 'Fille'])
  genre?: 'Garçon' | 'Fille';

  /**
   * Corrigeable après l'admission : un acte de naissance produit en cours
   * d'année contredit régulièrement la date déclarée au dépôt, et c'est
   * l'acte qui fait foi.
   */
  @IsOptional()
  @IsDateString()
  dateNaissance?: string;

  /** Ville de naissance — la fiche garde le nom historique du champ. */
  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(80)
  lieuNaissance?: string | null;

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

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  nombreFreresSoeurs?: number | null;

  /** Attentes formulées par la famille, destinées à l'équipe pédagogique. */
  @IsOptional()
  @RognerVersNull()
  @IsString()
  @MaxLength(2000)
  attentesObjectifs?: string | null;

  @IsOptional()
  @IsBoolean()
  inscritCantine?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FicheResponsableDto)
  responsablesLegaux?: FicheResponsableDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FicheContactUrgenceDto)
  contactsUrgence?: FicheContactUrgenceDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FichePersonneAutoriseeDto)
  personnesAutorisees?: FichePersonneAutoriseeDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => FicheCrecheDto)
  creche?: FicheCrecheDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => FicheAutorisationsDto)
  autorisations?: FicheAutorisationsDto;
}
