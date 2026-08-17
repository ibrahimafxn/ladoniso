import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Tous les niveaux servis par l'école, de la crèche au CM2.
 *
 * Il n'y a plus qu'UNE fiche d'inscription : le niveau demandé la fait varier
 * (les habitudes de crèche ne sont posées qu'à la crèche), il ne la duplique
 * plus. La catégorie tarifaire s'en déduit côté serveur.
 */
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

/**
 * Dossier tel que la FAMILLE le remplit sur le portail public.
 *
 * Volontairement plus pauvre que `CreateReinscriptionDto`, qui sert encore
 * l'ancienne route `/reinscriptions-public` : chaque champ retiré ici est un
 * champ que l'école n'a plus à vérifier.
 *
 *  - le parcours n'est plus déclaré : il se déduit du niveau demandé ;
 *  - la fiche médicale disparaît : la santé se constate sur pièce (carnet de
 *    santé, carnet de vaccination) et se tient à jour sur la fiche élève,
 *    pas sur une déclaration annuelle ;
 *  - contacts d'urgence et personnes autorisées fusionnent en une seule
 *    liste ;
 *  - le redoublement, l'âge à l'entrée, la fratrie, les attentes de l'année
 *    et le responsable financier ne sont plus demandés ;
 *  - le jeton nominatif de réinscription est retiré, et le portail ne dépose
 *    plus que des PREMIÈRES INSCRIPTIONS : la politique de réinscription
 *    reste à définir.
 *
 * Depuis le 2026-08-18 (décision direction), la fiche ne collecte plus NI
 * consentements NI engagement financier : ils sont recueillis hors ligne, au
 * guichet. Les deux blocs restent acceptés — d'anciens clients peuvent encore
 * les envoyer, et la réinscription pourra les réintroduire — mais ils sont
 * désormais FACULTATIFS.
 *
 * Conséquences assumées, à retenir : le registre de consentements ARTCI ne
 * reçoit plus rien à l'inscription, le droit à l'image n'est pas accordé, et
 * la fiche élève naît sans déclaration de vaccination ni autorisation
 * Doliprane. C'est au guichet de les recueillir.
 */

export class DossierIdentiteDto {
  @IsOptional()
  @IsString()
  prenom?: string;

  @IsOptional()
  @IsString()
  nom?: string;

  @IsOptional()
  @IsString()
  telephone?: string;

  @IsOptional()
  @IsString()
  email?: string;
}

export class DossierContactUrgenceDto {
  @IsOptional()
  @IsString()
  nomComplet?: string;

  @IsOptional()
  @IsString()
  lien?: string;

  @IsOptional()
  @IsString()
  telephone?: string;

  @IsOptional()
  @IsString()
  email?: string;
}

export class DossierEnfantDto {
  @IsString()
  @IsNotEmpty()
  prenom: string;

  @IsString()
  @IsNotEmpty()
  nom: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateNaissance: string;

  @IsIn(['Fille', 'Garçon'])
  genre: 'Fille' | 'Garçon';

  @IsString()
  @IsNotEmpty()
  villeNaissance: string;

  @IsString()
  @IsNotEmpty()
  paysNaissance: string;

  @IsString()
  @IsNotEmpty()
  nationalite: string;
}

export class DossierParentsDto {
  @ValidateNested()
  @Type(() => DossierIdentiteDto)
  pere: DossierIdentiteDto;

  @ValidateNested()
  @Type(() => DossierIdentiteDto)
  mere: DossierIdentiteDto;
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

  /**
   * Déclaration du responsable légal, pas un fait médical : la vérification
   * se fait sur le carnet de vaccination déposé en pièce justificative.
   */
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
  /**
   * Premier choix de la famille : c'est lui qui adapte la suite du formulaire
   * et qui détermine catégorie tarifaire, calendrier et pièces attendues.
   *
   * Aucune cohérence avec la date de naissance n'est imposée ici. L'âge n'est
   * qu'un indice — un redoublement ou une dérogation le contredisent
   * légitimement — et refuser le dépôt renverrait la famille corriger une
   * date qui est juste. La direction rectifie le niveau à l'instruction.
   */
  @IsIn(NIVEAUX_INSCRIPTION)
  niveauDemande: NiveauInscription;

  /**
   * Clé anti-double-soumission fournie par le client. Sur réseau mobile,
   * un double clic ou une reprise de connexion créait deux dossiers.
   */
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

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
  @Type(() => DossierEnfantDto)
  enfant: DossierEnfantDto;

  @ValidateNested()
  @Type(() => DossierParentsDto)
  parents: DossierParentsDto;

  /** Contacts joignables en plus des parents, personnes habilitées incluses. */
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
