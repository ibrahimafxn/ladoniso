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
 * Formules horaires servies par l'école.
 *
 * Extraites en constante parce que la direction peut désormais les rectifier
 * à l'instruction : deux listes littérales auraient fini par diverger, et
 * l'écart n'aurait été visible qu'au moment où le serveur refuse une valeur
 * que l'écran propose.
 */
export const FORMULES_HORAIRE = [
  'journee_complete_cantine',
  'demi_journee_sans_cantine',
  'journee_complete_sans_cantine_bebe',
] as const;

export type FormuleHoraireInscription = (typeof FORMULES_HORAIRE)[number];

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

/**
 * Rogne les espaces AVANT la validation.
 *
 * `@IsNotEmpty()` laisse passer « ␣␣␣ » : le service rognait ensuite, et
 * l'enfant se retrouvait enregistré sans prénom. Nettoyer d'abord fait
 * échouer la saisie au lieu de la vider en silence.
 */
const Rogner = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/**
 * Idem, pour un champ facultatif : une case laissée vide vaut ABSENTE.
 *
 * Le formulaire public envoie toujours l'objet complet — un père non
 * renseigné arrive en `{ prenom: '', telephone: '', email: '' }`. Sans cette
 * conversion, les contrôles de fond (téléphone, e-mail) s'appliqueraient à la
 * chaîne vide et refuseraient un dossier parfaitement valide. C'est aussi ce
 * qui évite de stocker des chaînes vides à la place d'un champ non rempli.
 */
const RognerOptionnel = () =>
  Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const net = value.trim();
    return net === '' ? undefined : net;
  });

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

  /**
   * Adresse réellement vérifiée, et non plus une simple chaîne : toute la
   * chaîne d'information de la famille repose dessus. Une adresse fautive ne
   * se découvrait qu'au premier envoi, tracé en échec.
   */
  @IsOptional()
  @RognerOptionnel()
  @IsEmail({}, { message: 'L’adresse e-mail saisie n’est pas valide' })
  @MaxLength(160)
  email?: string;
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

  /**
   * Contrôlée sur le fond, pas seulement sur la forme : cette date détermine
   * la classe proposée et sert de second facteur au suivi public du dossier.
   */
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

  @IsIn(FORMULES_HORAIRE)
  formuleHoraire: FormuleHoraireInscription;

  @ValidateNested()
  @Type(() => DossierEnfantDto)
  enfant: DossierEnfantDto;

  @ValidateNested()
  @Type(() => DossierParentsDto)
  parents: DossierParentsDto;

  /**
   * Absence du père DÉCLARÉE, et non subie.
   *
   * Le père est exigé au même titre que la mère depuis le 19/08/2026 — trop
   * de dossiers arrivaient avec un seul parent joignable, faute d'avoir posé
   * la question. Mais l'exiger sans échappatoire aurait fermé la porte aux
   * familles dont le père est inconnu, décédé ou injoignable. La case le dit
   * explicitement, et la déclaration est consignée dans l'historique : c'est
   * la différence entre « personne n'a demandé » et « la famille a répondu ».
   */
  @IsOptional()
  @IsBoolean()
  pereNonRenseigne?: boolean;

  /**
   * Même déclaration pour la mère lorsque le père connecté dépose son propre
   * bloc et que la mère n'est pas renseignée dans le formulaire.
   */
  @IsOptional()
  @IsBoolean()
  mereNonRenseignee?: boolean;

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
