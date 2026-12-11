import { assertSchoolNotSuspended } from '../schools/school-access';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { compare } from 'bcryptjs';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import {
  NiveauSection,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { Counter, CounterDocument } from '../frais/counter.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { FraisService } from '../frais/frais.service';
import {
  FormuleTarifaire,
  MoyenPaiementFinancier,
  NiveauLadoniso,
  NIVEAUX_LADONISO,
  PlanPaiement,
} from '../frais/tarification.types';
import { CryptoService } from '../crypto/crypto.service';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from './campagne-inscription.schema';
import {
  CategorieScolarite,
  DossierScolarite,
  DossierScolariteDocument,
  JustificatifVersement,
  StatutDossier,
  TypeDemande,
  transitionAutorisee,
} from './dossier-scolarite.schema';
import {
  CHAMPS_RESUME_DOSSIER,
  chiffrerDossier,
  dechiffrerDossier,
} from './dossier-chiffrement';
import {
  construireElevePatch,
  construireSanteInitiale,
  construireSantePatch,
  nomAffichage,
} from './dossier-eleve.mapper';
import { PiecesService, MIMES_PIECE_ACCEPTES } from './pieces.service';
import { ComptesParentsService } from './comptes-parents.service';
import { NotificationsFamilleService } from './notifications-famille.service';
import { CompletudeService } from '../completude/completude.service';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';
import { UploadService } from '../upload/upload.service';
import { DeposerDossierDto } from './dto/deposer-dossier.dto';
import { DeposerFratrieDto } from './dto/deposer-fratrie.dto';
import { EnregistrerEntretienDto } from './dto/enregistrer-entretien.dto';
import { EnregistrerVersementDto } from './dto/enregistrer-versement.dto';
import {
  MajPersonneDto,
  MajResponsableDto,
  MettreAJourDossierDto,
} from './dto/mettre-a-jour-dossier.dto';
import { categorieDuNiveau } from './reinscription-niveaux.rules';

/**
 * Seuil au-delà duquel le personnel peut administrer du Doliprane après avoir
 * joint le responsable légal. Il figure sur le document signé : il est stocké
 * avec l'autorisation pour rester opposable, et n'est ici qu'une valeur par
 * défaut.
 */
const SEUIL_TEMPERATURE_DOLIPRANE = 38.5;

/**
 * Ce que la projection famille lit du dossier déchiffré. Déclaré plutôt que
 * traversé en `any` : la liste blanche n'a de valeur que si le compilateur
 * sait ce qu'elle laisse passer.
 */
/** Compte connecté à l'origine d'un dépôt, quand il y en a un. */
interface CompteDeposant {
  userId: string;
  ecoleId?: string;
}

interface ResponsableStocke {
  type: 'pere' | 'mere' | 'tuteur';
  prenom: string;
  nom: string;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  situationFamiliale?: string | null;
  autoriteParentale?: boolean;
}

interface VueClaireDossier {
  numeroDossier: string;
  anneeScol: string;
  typeDemande: TypeDemande;
  niveauDemande: string;
  categorie: CategorieScolarite;
  formuleHoraire?: string | null;
  statut: StatutDossier;
  motifDecision?: string | null;
  enfant: Record<string, unknown>;
  responsables?: unknown[];
  contactsUrgence?: unknown[];
  personnesAutorisees?: unknown[];
  creche?: Record<string, unknown> | null;
  financier?: {
    modePaiement?: string | null;
    engagementAccepte?: boolean | null;
    premierVersement?: Record<string, unknown> | null;
  } | null;
  entretien?: { faitLe?: Date | null } | null;
  updatedAt?: Date | null;
}

@Injectable()
export class DossiersService {
  private readonly logger = new Logger(DossiersService.name);

  constructor(
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(CampagneInscription.name)
    private campagneModel: Model<CampagneInscriptionDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Counter.name) private counterModel: Model<CounterDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    private crypto: CryptoService,
    private pieces: PiecesService,
    private consentements: RegistreConsentementsService,
    private notificationRules: NotificationRulesService,
    private comptesParents: ComptesParentsService,
    private notificationsFamille: NotificationsFamilleService,
    private completude: CompletudeService,
    private upload: UploadService,
    private fraisService: FraisService,
  ) {}

  // ── Dépôt public ─────────────────────────────────────────────────────

  /**
   * Dépôt d'un dossier depuis le portail public.
   *
   * L'ordre est défensif : tout ce qui peut refuser la demande est évalué
   * avant la moindre écriture — campagne ouverte, type ouvert, niveau ouvert.
   * Le numéro de dossier n'est consommé qu'une fois la demande acceptée.
   *
   * La route publique dépose uniquement les premières inscriptions. Une
   * réinscription exige une route famille authentifiée et un enfant dont
   * parentIds contient le compte appelant ; le type ne vient jamais du DTO.
   */
  async enfantsReinscription(slug: string, compte: CompteDeposant) {
    const school = await this.findSchoolBySlug(slug);
    if (
      !compte.ecoleId ||
      compte.ecoleId !== String(school._id) ||
      !Types.ObjectId.isValid(compte.userId)
    )
      throw new NotFoundException('Établissement introuvable pour ce compte');
    const campaign = await this.assertCampagneOuverte(school._id);
    this.assertTypeOuvert(campaign, 'REINSCRIPTION');
    const enfants = await this.eleveModel
      .find({
        ecoleId: school._id,
        parentIds: new Types.ObjectId(compte.userId),
      })
      .select('_id prenom nom dateNaissance genre nationalite')
      .sort({ prenom: 1 })
      .lean()
      .exec();
    return {
      anneeScol: campaign.anneeScol,
      enfants: enfants.map((enfant) => ({
        _id: String(enfant._id),
        prenom: enfant.prenom,
        nom: enfant.nom,
        dateNaissance: new Date(enfant.dateNaissance)
          .toISOString()
          .slice(0, 10),
        genre: enfant.genre,
        nationalite: enfant.nationalite,
      })),
    };
  }

  async deposer(
    slug: string,
    dto: DeposerDossierDto,
    compte?: CompteDeposant,
    reinscriptionEleveId?: string,
  ) {
    const school = await this.findSchoolBySlug(slug);
    const ecoleId = new Types.ObjectId(school._id.toString());

    /*
     * Dépôt connecté : l'école visée par le slug doit être celle du compte.
     * Sans ce contrôle, un parent pouvait s'attacher un dossier déposé dans
     * un AUTRE établissement — un dossier bien à lui, donc sans fuite, mais
     * invisible de sa liste (filtrée par école) et pourtant modifiable par
     * identifiant. Un état que rien ne permettait ensuite de rattraper.
     */
    if (compte?.ecoleId && compte.ecoleId !== ecoleId.toString()) {
      throw new BadRequestException(
        'Votre compte est rattaché à un autre établissement : déposez ce dossier depuis le portail de l’école concernée.',
      );
    }
    const userIdStr = compte?.userId;
    const campagne = await this.assertCampagneOuverte(ecoleId);

    const typeDemande: TypeDemande = reinscriptionEleveId
      ? 'REINSCRIPTION'
      : 'INSCRIPTION';
    this.assertTypeOuvert(campagne, typeDemande);

    let reinscriptionKey: string | undefined;
    if (reinscriptionEleveId) {
      if (
        !compte?.userId ||
        !Types.ObjectId.isValid(compte.userId) ||
        !Types.ObjectId.isValid(reinscriptionEleveId)
      )
        throw new NotFoundException('Enfant introuvable pour ce compte');
      const enfant = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(reinscriptionEleveId),
          ecoleId,
          parentIds: new Types.ObjectId(compte.userId),
        })
        .lean()
        .exec();
      if (!enfant)
        throw new NotFoundException('Enfant introuvable pour ce compte');
      reinscriptionKey = `${String(ecoleId)}:${campagne.anneeScol}:${String(enfant._id)}`;
      const precedent = await this.dossierModel
        .findOne({ ecoleId, reinscriptionKey })
        .exec();
      if (precedent) {
        await this.rattacherCompteAuDossier(precedent._id, compte.userId);
        return this.reponseDepot(precedent, true);
      }
      if (enfant.sectionId) {
        const section = await this.sectionModel
          .findOne({
            _id: enfant.sectionId,
            ecoleId,
            anneeScol: campagne.anneeScol,
          })
          .lean()
          .exec();
        if (section)
          throw new BadRequestException(
            'Cet enfant est déjà inscrit pour l’année de cette campagne.',
          );
      }
      // L’identité vient de la fiche existante, jamais d’un identifiant et d’un nom forgés dans le navigateur.
      dto = {
        ...dto,
        enfant: {
          ...dto.enfant,
          prenom: enfant.prenom,
          nom: enfant.nom,
          dateNaissance: new Date(enfant.dateNaissance)
            .toISOString()
            .slice(0, 10),
          genre: enfant.genre,
        },
      };
    }

    const niveauDemande = dto.niveauDemande;
    this.assertNiveauOuvert(campagne, niveauDemande);
    DossiersService.assertParentsRenseignes(dto);

    // Rejouer une soumission identique doit rendre le même dossier, pas en
    // créer un second.
    const existant = await this.retrouverParIdempotence(ecoleId, dto);
    if (existant) {
      if (reinscriptionKey && existant.reinscriptionKey !== reinscriptionKey)
        throw new ConflictException(
          'Cette clé de soumission appartient à un autre dossier.',
        );
      // Un dépôt rejoué depuis une session connectée doit tout de même
      // rattacher le compte : c'est le cas du parent qui recharge la page.
      await this.rattacherCompteAuDossier(existant._id, userIdStr);
      return this.reponseDepot(existant, true);
    }

    const categorie = categorieDuNiveau(niveauDemande);
    const numeroDossier = await this.genererNumeroDossier(
      ecoleId.toString(),
      campagne.anneeScol,
      typeDemande,
      school.slug?.includes('mali') ? 'ML' : undefined,
    );

    const dossier = chiffrerDossier(
      {
        ecoleId,
        anneeScol: campagne.anneeScol,
        campagneId: campagne._id,
        numeroDossier,
        typeDemande,
        categorie,
        niveauDemande,
        formuleHoraire: dto.formuleHoraire,
        enfant: {
          prenom: dto.enfant.prenom.trim(),
          nom: dto.enfant.nom.trim(),
          dateNaissance: dto.enfant.dateNaissance,
          genre: dto.enfant.genre,
          villeNaissance: dto.enfant.villeNaissance?.trim() || null,
          paysNaissance:
            dto.enfant.paysNaissance?.trim() ||
            (school.slug?.includes('mali') ? 'Mali' : null),
          nationalite:
            dto.enfant.nationalite?.trim() ||
            (school.slug?.includes('mali') ? 'Mali' : null),
        },
        responsables: this.construireResponsables(dto),
        contactsUrgence: (dto.contactsUrgence ?? [])
          .filter((u) => u.nomComplet?.trim())
          .map((u) => ({
            nomComplet: u.nomComplet!.trim(),
            lien: u.lien?.trim() || null,
            telephone: u.telephone ?? null,
            email: u.email ?? null,
          })),
        // Renseignées par la direction sur la fiche élève, plus par la
        // famille au dépôt : le dossier naît donc avec une liste vide.
        personnesAutorisees: [],
        autorisations: this.construireAutorisations(dto),
        financier: dto.financier ?? null,
        // Les habitudes de petite enfance (biberon, sieste, couches) s'appliquent
        // en crèche et en maternelle.
        creche:
          categorie === 'CRECHE' || categorie === 'MATERNELLE'
            ? (dto.creche ?? null)
            : null,
        statut: 'SOUMIS' as StatutDossier,
        historique: [
          ...(dto.pereNonRenseigne === true
            ? [
                {
                  de: 'BROUILLON' as StatutDossier,
                  vers: 'BROUILLON' as StatutDossier,
                  par: 'portail-public',
                  motif:
                    'La famille a déclaré le père non connu ou non joignable',
                  le: new Date(),
                },
              ]
            : []),
          ...(dto.mereNonRenseignee === true
            ? [
                {
                  de: 'BROUILLON' as StatutDossier,
                  vers: 'BROUILLON' as StatutDossier,
                  par: 'portail-public',
                  motif:
                    'La famille a déclaré la mère non connue ou non joignable',
                  le: new Date(),
                },
              ]
            : []),
          {
            de: 'BROUILLON',
            vers: 'SOUMIS',
            par: 'portail-public',
            motif: null,
            le: new Date(),
          },
        ],
        // eleveId marque l’admission ; la référence de réinscription séparée
        // ne transforme pas un dossier encore soumis en enfant déjà admis.
        eleveId: null,
        eleveReinscriptionId: reinscriptionEleveId
          ? new Types.ObjectId(reinscriptionEleveId)
          : null,
        ...(reinscriptionKey ? { reinscriptionKey } : {}),
        idempotencyKey: dto.idempotencyKey?.trim() || null,
      },
      this.crypto,
    );

    let created: DossierScolariteDocument;
    try {
      created = await this.dossierModel.create(dossier);
    } catch (erreur) {
      // Course entre deux soumissions concurrentes portant la même clé :
      // l'index unique tranche, on renvoie le dossier gagnant.
      const rejoue = reinscriptionKey
        ? await this.dossierModel.findOne({ ecoleId, reinscriptionKey }).exec()
        : await this.retrouverParIdempotence(ecoleId, dto);
      if (rejoue) {
        await this.rattacherCompteAuDossier(rejoue._id, userIdStr);
        return this.reponseDepot(rejoue, true);
      }
      throw erreur;
    }

    // Le référentiel de pièces est instancié tout de suite : la famille doit
    // savoir dès l'écran de confirmation ce qu'il lui reste à fournir. Le
    // service ne lève pas — un incident sur les pièces ne fait pas perdre un
    // dossier déjà accepté.
    await this.pieces.genererPourDossier({
      _id: created._id,
      ecoleId,
      anneeScol: created.anneeScol,
      campagneId: created.campagneId,
      typeDemande: created.typeDemande,
      categorie: created.categorie,
      eleveId: created.eleveId,
      // Les noms sont en clair dans le dossier (seules les coordonnées sont
      // chiffrées) : la démultiplication des pièces d'identité nominatives
      // n'a donc rien à déchiffrer.
      responsables: created.responsables,
      personnesAutorisees: created.personnesAutorisees,
    });

    // Dépôt depuis une session parent : le dossier lui appartient d'emblée,
    // sans passer par le rattachement manuel.
    await this.rattacherCompteAuDossier(created._id, userIdStr);

    await this.notifierDepotALaDirection(created);
    await this.accuserReceptionALaFamille(created);

    return this.reponseDepot(created, false);
  }

  // ── Dépôt fratrie ────────────────────────────────────────────────────

  /**
   * Dépôt groupé de dossiers pour plusieurs enfants d'une même famille.
   *
   * Chaque enfant est déposé individuellement via `deposer()`. Le lot est
   * relié par un `groupeFratrieId` commun construit côté serveur — le
   * client ne le fournit jamais.
   */
  async deposerFratrie(
    slug: string,
    dto: DeposerFratrieDto,
    compte: CompteDeposant,
  ) {
    const cles = dto.dossiers.map((d) => d.idempotencyKey?.trim());
    if (new Set(cles).size !== cles.length) {
      throw new BadRequestException(
        "Chaque enfant du lot doit porter une clé d'idempotence distincte.",
      );
    }

    const groupeFratrieId = `FRT-${new Types.ObjectId().toHexString()}`;

    const resultats = [];
    for (const enfantDto of dto.dossiers) {
      const reponse = await this.deposer(slug, enfantDto, compte);
      resultats.push(reponse);
    }

    // Rattacher le groupe fratrie sur tous les dossiers créés.
    const ids = resultats.map((r) => new Types.ObjectId(r.id));
    await this.dossierModel.updateMany(
      { _id: { $in: ids } },
      { $set: { groupeFratrieId } },
    );

    return {
      groupeFratrieId,
      dossiers: resultats,
    };
  }

  /**
   * Ouvre la ligne de frais d'inscription de l'élève, versement inclus.
   *
   * Le premier versement vivait sur le DOSSIER — il le fallait bien, la
   * collection `frais` exige un `eleveId` qui n'existe pas avant l'admission.
   * Mais rien ne le reprenait ensuite : la comptabilité de l'école repartait
   * de zéro, et une famille ayant déjà versé 20 000 F apparaissait comme
   * n'ayant rien payé.
   *
   * Désormais, quand un versement existe sur le dossier, un document
   * `Paiement` est créé en miroir pour que le paiement apparaisse dans
   * l'historique de l'écran `/frais` et que le contrôle d'intégrité reste
   * cohérent.
   *
   * Ne lève jamais : une inscription qui a créé l'élève et consommé une place
   * en classe ne doit pas échouer sur une écriture comptable. Idempotent —
   * réinscrire deux fois ne crée pas deux lignes.
   */
  private async ouvrirFraisInscription(
    dossier: {
      _id: Types.ObjectId;
      ecoleId: Types.ObjectId;
      anneeScol: string;
      typeDemande: TypeDemande;
      campagneId?: Types.ObjectId | null;
      financier?: {
        premierVersement?: {
          montant?: number;
          moyen?: 'especes' | 'mobile_money' | 'virement' | 'cheque';
          reference?: string | null;
          encaissePar?: string;
        } | null;
      } | null;
    },
    eleveId: Types.ObjectId,
    acteur: string,
  ): Promise<void> {
    try {
      const attendu = await this.montantAttendu(dossier);
      const versement = dossier.financier?.premierVersement;
      const verse = versement?.montant ?? 0;

      // Ni barème ni versement : il n'y a rien à écrire, et une ligne à zéro
      // polluerait les impayés de l'école.
      if (!attendu && !verse) return;

      const dejaOuverte = await this.fraisModel
        .exists({
          ecoleId: dossier.ecoleId,
          eleveId,
          type: 'INSCRIPTION',
          anneeScol: dossier.anneeScol,
        })
        .exec();
      if (dejaOuverte) return;

      const montantDu = attendu ?? verse;
      const montantPaye = Math.min(verse, montantDu);
      const fraisCree = await this.fraisModel.create({
        ecoleId: dossier.ecoleId,
        eleveId,
        libelle:
          dossier.typeDemande === 'INSCRIPTION'
            ? 'Frais de première inscription'
            : 'Frais de réinscription',
        type: 'INSCRIPTION',
        montantDu,
        montantPaye,
        statut:
          montantPaye >= montantDu
            ? 'SOLDE'
            : montantPaye > 0
              ? 'PARTIEL'
              : 'IMPAYE',
        anneeScol: dossier.anneeScol,
        dateEcheance: null,
        dossierId: dossier._id,
      });

      // Créer le document Paiement correspondant pour que le versement
      // apparaisse dans l'historique /frais et dans les reçus PDF.
      if (montantPaye > 0) {
        const modePaiement =
          this.moyenPaiementDepuisVersement(versement?.moyen) ?? 'ESPECES';
        await this.fraisService.enregistrerPaiementInterne(
          dossier.ecoleId.toString(),
          fraisCree._id.toString(),
          eleveId.toString(),
          montantPaye,
          modePaiement,
          this.referencePremierVersement(
            dossier._id,
            versement?.reference ?? null,
          ),
          versement?.encaissePar ?? acteur,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Frais d'inscription non ouverts pour l'élève ${eleveId.toString()}: ${message}`,
      );
    }
  }

  /**
   * Crée un élève provisoire + une ligne de frais IMPAYE dès l'acceptation
   * sous réserve de paiement, pour que le montant dû apparaisse dans /frais
   * sans attendre l'inscription définitive.
   *
   * L'élève provisoire est `actif: false` et sans classe : il ne sera
   * comptabilisé dans aucun effectif. `inscrireDepuisDossier` le mettra
   * à jour normalement (branche `if (eleveId)` existante).
   *
   * La ligne de frais porte `source: 'DOSSIER_ACCEPTATION'` pour pouvoir
   * être identifiée et nettoyée (annulation, remplacement par l'engagement).
   *
   * Ne lève jamais : la décision de statut est déjà enregistrée.
   */
  private async ouvrirFraisAAcceptation(
    dossier: {
      _id: Types.ObjectId;
      ecoleId: Types.ObjectId;
      anneeScol: string;
      typeDemande: TypeDemande;
      campagneId?: Types.ObjectId | null;
      niveauDemande?: string;
      enfant: {
        prenom: string;
        nom: string;
        dateNaissance: string;
        genre: string;
      };
      eleveId?: Types.ObjectId | null;
      eleveReinscriptionId?: Types.ObjectId | null;
    },
    _acteur: string,
  ): Promise<boolean> {
    try {
      let eleveId = dossier.eleveId ?? dossier.eleveReinscriptionId;

      // Créer un élève provisoire si aucun n'existe encore.
      if (!eleveId) {
        const provisoire = (await this.eleveModel.create({
          ecoleId: dossier.ecoleId,
          prenom: dossier.enfant.prenom,
          nom: dossier.enfant.nom,
          dateNaissance: new Date(
            `${dossier.enfant.dateNaissance}T00:00:00.000Z`,
          ),
          genre: dossier.enfant.genre as 'Fille' | 'Garçon',
          actif: false,
        })) as EleveDocument;
        eleveId = provisoire._id;

        // Poser l'eleveId sur le dossier pour que inscrireDepuisDossier
        // le retrouve et le mette à jour au lieu d'en créer un nouveau.
        await this.dossierModel
          .updateOne(
            { _id: dossier._id, ecoleId: dossier.ecoleId },
            { $set: { eleveId } },
          )
          .exec();
      }

      // Ne pas créer de doublon si la ligne existe déjà.
      const dejaOuverte = await this.fraisModel
        .exists({
          ecoleId: dossier.ecoleId,
          eleveId,
          type: 'INSCRIPTION',
          anneeScol: dossier.anneeScol,
        })
        .exec();
      if (dejaOuverte) return true;

      const attendu = await this.montantAttendu(dossier);
      const montantDu = attendu ?? 0;
      if (montantDu <= 0) return false;

      await this.fraisModel.create({
        ecoleId: dossier.ecoleId,
        eleveId,
        libelle:
          dossier.typeDemande === 'INSCRIPTION'
            ? 'Frais de première inscription'
            : 'Frais de réinscription',
        type: 'INSCRIPTION',
        montantDu,
        montantPaye: 0,
        statut: 'IMPAYE',
        anneeScol: dossier.anneeScol,
        dateEcheance: null,
        dossierId: dossier._id,
        source: 'DOSSIER_ACCEPTATION',
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Dossier ${dossier._id.toString()} : frais d'inscription non ouverts à l'acceptation — ${message}`,
      );
      return false;
    }
  }

  /**
   * Retire la ligne de frais provisoire créée à l'acceptation quand le
   * dossier est annulé ou remis en liste d'attente — un frais sans
   * inscription serait un faux impayé.
   *
   * Seules les lignes `DOSSIER_ACCEPTATION` SANS paiement sont retirées.
   * Si un paiement a déjà été enregistré dessus (via le guichet ou Mobile
   * Money), la ligne reste : elle sera rapprochée manuellement.
   */
  private async retirerFraisProvisoire(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    anneeScol: string;
  }): Promise<void> {
    try {
      await this.fraisModel
        .deleteMany({
          ecoleId: dossier.ecoleId,
          dossierId: dossier._id,
          anneeScol: dossier.anneeScol,
          type: 'INSCRIPTION',
          source: 'DOSSIER_ACCEPTATION',
          montantPaye: 0,
        })
        .exec();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Dossier ${dossier._id.toString()} : nettoyage frais provisoire échoué — ${message}`,
      );
    }
  }

  private async dossierAPaiementInscription(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    financier?: {
      premierVersement?: {
        montant?: number | null;
      } | null;
    } | null;
    justificatifsVersement?: unknown[] | null;
  }): Promise<boolean> {
    const versement = dossier.financier?.premierVersement;
    if (typeof versement?.montant === 'number' && versement.montant > 0) {
      return true;
    }
    if ((dossier.justificatifsVersement?.length ?? 0) > 0) return true;

    const fraisPaye = await this.fraisModel
      .exists({
        ecoleId: dossier.ecoleId,
        dossierId: dossier._id,
        type: 'INSCRIPTION',
        montantPaye: { $gt: 0 },
      })
      .exec();
    return !!fraisPaye;
  }

  private async assertConfigurationFinanciere(
    dossier: {
      ecoleId: Types.ObjectId;
      anneeScol: string;
      typeDemande: TypeDemande;
      formuleHoraire: string;
      financier?: {
        modePaiement?: 'mensuel' | 'trimestriel' | 'annuel' | null;
        engagementAccepte?: boolean | null;
      } | null;
    },
    niveauRetenu: string,
  ): Promise<void> {
    if (dossier.financier?.engagementAccepte !== true) return;
    const plan = this.planPaiementDepuisDossier(dossier.financier.modePaiement);
    if (!plan)
      throw new BadRequestException(
        'Le mode de paiement de l’engagement financier est invalide.',
      );
    const niveau = this.niveauTarifaire(niveauRetenu);
    const categorie = this.categorieTarifaireDepuisNiveau(niveau);
    const formule = this.formuleTarifaireDepuisDossier(
      categorie,
      dossier.formuleHoraire,
    );
    if (!formule) {
      throw new BadRequestException(
        `La formule "${dossier.formuleHoraire}" n'est pas tarifée pour ${categorie}. Corrigez la formule avant l'inscription.`,
      );
    }
    const droit = await this.fraisService.getDroitEntreeAttendu(
      dossier.ecoleId.toString(),
      dossier.anneeScol,
      niveau,
      dossier.typeDemande,
    );
    if (!droit)
      throw new BadRequestException(
        `Aucune grille tarifaire publiée pour ${dossier.anneeScol}. Publiez la grille avant d'inscrire.`,
      );
  }

  private async genererEngagementFinancierSiPossible(
    dossier: {
      _id: Types.ObjectId;
      ecoleId: Types.ObjectId;
      anneeScol: string;
      typeDemande: TypeDemande;
      categorie: CategorieScolarite;
      formuleHoraire: string;
      financier?: {
        modePaiement?: 'mensuel' | 'trimestriel' | 'annuel' | null;
        engagementAccepte?: boolean | null;
        premierVersement?: {
          montant?: number;
          moyen?: 'especes' | 'mobile_money' | 'virement' | 'cheque';
          reference?: string | null;
        } | null;
      } | null;
    },
    eleveId: Types.ObjectId,
    acteur: string,
    niveauRetenu: string,
  ): Promise<boolean> {
    if (dossier.financier?.engagementAccepte !== true) return false;

    try {
      const planPaiement = this.planPaiementDepuisDossier(
        dossier.financier?.modePaiement,
      );
      const niveauCode = this.niveauTarifaire(niveauRetenu);
      const categorie = this.categorieTarifaireDepuisNiveau(niveauCode);
      const formule = this.formuleTarifaireDepuisDossier(
        categorie,
        dossier.formuleHoraire,
      );
      if (!planPaiement || !formule) return false;

      const engagement = await this.fraisService.genererEngagementFinancier(
        dossier.ecoleId.toString(),
        acteur,
        {
          eleveId: eleveId.toString(),
          anneeScol: dossier.anneeScol,
          typeDemande: dossier.typeDemande,
          niveauCode,
          formule,
          planPaiement,
          dossierId: dossier._id.toString(),
          moyenPaiementPrefere: this.moyenPaiementDepuisVersement(
            dossier.financier?.premierVersement?.moyen,
          ),
        },
      );

      await this.appliquerPremierVersementSurEngagement(
        dossier,
        engagement as {
          _id?: Types.ObjectId | string | null;
        } | null,
        acteur,
      );

      await this.dossierModel
        .updateOne(
          { _id: dossier._id },
          { $set: { 'financier.synchronisationFinanciereRequise': false } },
        )
        .exec();

      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Dossier ${dossier._id.toString()} : engagement financier non généré, repli frais d'inscription — ${message}`,
      );
      return false;
    }
  }

  private async appliquerPremierVersementSurEngagement(
    dossier: {
      _id: Types.ObjectId;
      ecoleId: Types.ObjectId;
      financier?: {
        premierVersement?: {
          montant?: number;
          moyen?: 'especes' | 'mobile_money' | 'virement' | 'cheque';
          reference?: string | null;
        } | null;
      } | null;
    },
    engagement: { _id?: Types.ObjectId | string | null } | null,
    acteur: string,
  ): Promise<void> {
    const versement = dossier.financier?.premierVersement;
    const engagementId = engagement?._id?.toString();
    if (!versement?.montant || versement.montant <= 0 || !engagementId) return;
    const reference = this.referencePremierVersement(
      dossier._id,
      versement.reference,
    );
    const mode =
      this.moyenPaiementDepuisVersement(versement.moyen) ?? 'ESPECES';
    await this.fraisService.imputerPremierVersementEngagement(
      dossier.ecoleId.toString(),
      acteur,
      engagementId,
      versement.montant,
      mode,
      reference,
    );
  }

  private referencePremierVersement(
    dossierId: Types.ObjectId,
    reference: string | null | undefined,
  ): string {
    const suffixe = reference?.trim();
    return suffixe
      ? `PV-DOSSIER-${dossierId.toString()} / ${suffixe}`
      : `PV-DOSSIER-${dossierId.toString()}`;
  }

  private planPaiementDepuisDossier(
    modePaiement: 'mensuel' | 'trimestriel' | 'annuel' | null | undefined,
  ): PlanPaiement | null {
    const map: Record<string, PlanPaiement> = {
      mensuel: 'MENSUEL',
      trimestriel: 'TRIMESTRIEL',
      annuel: 'ANNUEL',
    };
    return modePaiement ? (map[modePaiement] ?? null) : null;
  }

  private moyenPaiementDepuisVersement(
    moyen:
      | 'especes'
      | 'mobile_money'
      | 'virement'
      | 'cheque'
      | null
      | undefined,
  ): MoyenPaiementFinancier | undefined {
    const map: Record<string, MoyenPaiementFinancier> = {
      especes: 'ESPECES',
      mobile_money: 'MOBILE_MONEY',
      virement: 'VIREMENT',
      cheque: 'CHEQUE',
    };
    return moyen ? map[moyen] : undefined;
  }

  private niveauTarifaire(niveau: string): NiveauLadoniso {
    if ((NIVEAUX_LADONISO as readonly string[]).includes(niveau)) {
      return niveau as NiveauLadoniso;
    }
    throw new BadRequestException(`Niveau non tarifable : ${niveau}`);
  }

  private categorieTarifaireDepuisNiveau(
    niveau: NiveauLadoniso,
  ): CategorieScolarite {
    if (['NIDO', 'NIDO_PLUS', 'TPS'].includes(niveau)) return 'CRECHE';
    if (['PS', 'MS', 'GS'].includes(niveau)) return 'MATERNELLE';
    return 'ELEMENTAIRE';
  }

  private formuleTarifaireDepuisDossier(
    categorie: CategorieScolarite,
    formuleHoraire: string,
  ): FormuleTarifaire | null {
    if (categorie === 'CRECHE') {
      if (formuleHoraire === 'journee_complete_sans_cantine_bebe') {
        return 'BEBE_MOINS_12_MOIS_SANS_CANTINE';
      }
      if (formuleHoraire === 'journee_complete_cantine') {
        return 'BEBE_12_MOIS_PLUS_AVEC_CANTINE';
      }
      return null;
    }
    if (formuleHoraire === 'demi_journee_sans_cantine') {
      return 'DEMI_JOURNEE_SANS_CANTINE';
    }
    if (formuleHoraire === 'journee_complete_cantine') {
      return 'JOURNEE_COMPLETE_CANTINE';
    }
    return null;
  }

  /** Ajoute un compte aux suiveurs d'un dossier, si un compte est connu. */
  private async rattacherCompteAuDossier(
    dossierId: Types.ObjectId,
    userIdStr?: string,
  ): Promise<void> {
    if (!userIdStr || !Types.ObjectId.isValid(userIdStr)) return;
    await this.dossierModel
      .updateOne(
        { _id: dossierId },
        { $addToSet: { comptesFamille: new Types.ObjectId(userIdStr) } },
      )
      .exec();
  }

  /**
   * Accusé de réception à la famille.
   *
   * Le numéro de dossier n'était transmis nulle part : il s'affichait une
   * fois, sur l'écran de confirmation. Une famille qui fermait l'onglet
   * perdait l'accès au suivi de sa propre demande et devait appeler l'école.
   *
   * Appelé UNIQUEMENT sur une création réelle : la reprise d'une soumission
   * rejouée sort plus haut, donc un double clic ne produit pas un second
   * accusé.
   */
  private async accuserReceptionALaFamille(
    created: DossierScolariteDocument,
  ): Promise<void> {
    try {
      // Le référentiel vient d'être instancié : tout y est encore attendu,
      // et c'est précisément la liste de ce que la famille doit apporter.
      const { manquantes } = await this.pieces.completude(created._id);
      await this.notificationsFamille.surTransition(
        created._id,
        'RECU',
        manquantes,
      );
    } catch (erreur) {
      // Le dossier est déjà enregistré et la famille tient son numéro à
      // l'écran : un incident d'envoi ne peut pas faire échouer le dépôt.
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Accusé de réception non envoyé pour le dossier ${created.numeroDossier} : ${message}`,
      );
    }
  }

  /**
   * Prévient directeur et admins qu'un dossier vient d'arriver.
   *
   * Sans cela, le dépôt était silencieux : le dossier n'existait pour la
   * direction que le jour où quelqu'un pensait à ouvrir l'écran « Dossiers ».
   * Le titre porte le nom de l'enfant et le numéro, pour que la notification
   * soit actionnable telle quelle.
   *
   * Ne lève jamais : un incident de notification ne peut pas faire perdre un
   * dossier que la famille a déjà validé et dont elle tient le numéro.
   */
  private async notifierDepotALaDirection(
    dossier: DossierScolariteDocument,
  ): Promise<void> {
    try {
      const direction = await this.userModel
        .find({
          ecoleId: dossier.ecoleId.toString(),
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      if (direction.length === 0) return;

      const enfant = nomAffichage(dossier.enfant);
      const type =
        dossier.typeDemande === 'INSCRIPTION' ? 'inscription' : 'réinscription';
      await this.notificationRules.dispatch({
        ecoleId: dossier.ecoleId.toString(),
        // Le numéro de dossier est unique et stable : rejouer le même dépôt
        // ne peut pas produire une seconde notification.
        eventId: `dossier-depose:${dossier.numeroDossier}`,
        type: NotificationBusinessEventType.DOSSIER_DEPOSE,
        recipients: { directionAdmins: direction.map((u) => u._id.toString()) },
        ressourceId: dossier._id.toString(),
        message: `Nouveau dossier de ${type} — ${enfant} (${dossier.niveauDemande}), dossier ${dossier.numeroDossier}, à instruire.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification de dépôt non envoyée pour le dossier ${dossier.numeroDossier}: ${message}`,
      );
    }
  }

  /**
   * Campagne en cours d'une école, pour le portail public.
   *
   * Le formulaire en a besoin AVANT toute saisie : l'année détermine les
   * règles de niveau, et les types d'entrée ouverts déterminent si le
   * parent peut demander une première inscription ou seulement une
   * réinscription. Rien de sensible n'y transite.
   */
  async campagnePublique(slug: string) {
    const school = await this.findSchoolBySlug(slug);
    const campagne = await this.assertCampagneOuverte(
      new Types.ObjectId(school._id.toString()),
    );
    return {
      slug,
      pays: school.pays ?? null,
      anneeScol: campagne.anneeScol,
      typesDemandeOuverts: campagne.typesDemandeOuverts?.length
        ? campagne.typesDemandeOuverts
        : (['INSCRIPTION', 'REINSCRIPTION'] as TypeDemande[]),
      niveauxOuverts: campagne.niveauxOuverts ?? [],
      dateFermeture: campagne.dateFermeture ?? null,
      /*
       * Montants annoncés avant la saisie : une famille doit savoir ce que
       * coûte l'inscription avant de remplir vingt champs, pas après. Absents,
       * ils valent « à voir avec la direction » — jamais zéro, qui passerait
       * pour la gratuité.
       */
      fraisInscription: {
        INSCRIPTION: campagne.fraisInscription?.INSCRIPTION ?? null,
        REINSCRIPTION: campagne.fraisInscription?.REINSCRIPTION ?? null,
      },
    };
  }

  /**
   * Suivi par la famille : numéro de dossier + date de naissance de
   * l'enfant. Le couple évite l'énumération — connaître un numéro ne suffit
   * pas. Aucune donnée sensible n'est renvoyée, seulement l'avancement.
   */
  async suivre(slug: string, numeroDossier: string, dateNaissance: string) {
    // Paramètres de requête : absents, ils valaient `undefined` et
    // `.trim()` levait une TypeError rendue en 500 au lieu d'un refus net.
    const numero = numeroDossier?.trim().toUpperCase();
    const naissance = dateNaissance?.trim();
    if (!numero || !naissance) {
      throw new BadRequestException(
        'Le numéro de dossier et la date de naissance de l’enfant sont requis.',
      );
    }
    const school = await this.findSchoolBySlug(slug);
    const dossier = await this.dossierModel
      .findOne({
        ecoleId: new Types.ObjectId(school._id.toString()),
        numeroDossier: numero,
        'enfant.dateNaissance': naissance,
      })
      .select(
        'numeroDossier statut typeDemande niveauDemande anneeScol enfant motifDecision updatedAt',
      )
      .lean()
      .exec();
    if (!dossier) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }
    // Libellés et états seulement : la famille voit ce qu'elle doit fournir,
    // pas le contenu de son dossier.
    const pieces = await this.pieces.manquantesPourFamille(dossier._id);
    return {
      pieces,
      numeroDossier: dossier.numeroDossier,
      anneeScol: dossier.anneeScol,
      typeDemande: dossier.typeDemande,
      niveauDemande: dossier.niveauDemande,
      enfantNomComplet: dossier.enfant ? nomAffichage(dossier.enfant) : null,
      statut: dossier.statut,
      motifDecision: dossier.motifDecision ?? null,
      misAJourLe: dossier.updatedAt ?? null,
    };
  }

  /**
   * Encaissement du premier versement des frais d'inscription.
   *
   * Saisi par la direction, jamais par la famille : un paiement qu'on
   * déclare soi-même n'atteste rien. Le montant attendu n'est pas contrôlé
   * ici — les écoles pratiquent des arrangements (versement partiel, report
   * d'une partie) que le logiciel n'a pas à trancher ; ce qui compte est
   * qu'un premier versement ait eu lieu.
   *
   * Ce versement pèse sur le score de complétude comme point BLOQUANT, mais
   * n'empêche jamais `inscrireDepuisDossier` d'aboutir : il incite, il
   * n'interdit pas. Cf. le test « n'empêche pas l'inscription ».
   */
  async enregistrerVersement(
    ecoleIdStr: string,
    id: string,
    dto: EnregistrerVersementDto,
    acteur: string,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);

    if (brut.statut === 'REFUSE' || brut.statut === 'ANNULE') {
      throw new BadRequestException(
        `Ce dossier est ${brut.statut === 'REFUSE' ? 'refusé' : 'annulé'} : aucun versement ne peut y être enregistré.`,
      );
    }

    // Un second appel écrasait le premier encaissement sans laisser de trace :
    // le champ est unique par construction. Le refus est explicite plutôt que
    // silencieux — c'est une somme reçue, pas un brouillon.
    if (brut.financier?.premierVersement) {
      throw new ConflictException(
        'Un premier versement est déjà enregistré sur ce dossier. ' +
          'Les versements suivants se saisissent sur l’échéancier de l’élève.',
      );
    }

    const versement = {
      montant: dto.montant,
      moyen: dto.moyen,
      reference: dto.reference?.trim() || null,
      recuLe: dto.recuLe ? new Date(dto.recuLe) : new Date(),
      encaissePar: acteur,
    };

    await this.dossierModel
      .updateOne(
        { _id: brut._id, ecoleId: brut.ecoleId, financier: null },
        { $set: { financier: {} } },
      )
      .exec();

    await this.dossierModel
      .updateOne(
        { _id: brut._id, ecoleId: brut.ecoleId },
        {
          $set: { 'financier.premierVersement': versement },
          $push: {
            historique: {
              de: brut.statut,
              vers: brut.statut,
              par: acteur,
              motif: `Premier versement encaissé : ${dto.montant} FCFA (${dto.moyen})`,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    return this.detail(ecoleIdStr, id);
  }

  /**
   * Montant attendu au titre des frais d'inscription, en francs CFA.
   *
   * Lu sur la CAMPAGNE du dossier : un tarif change d'une rentrée à l'autre,
   * et le lire ailleurs réécrirait le passé des dossiers déjà instruits.
   * Rend `null` quand l'école n'a pas renseigné de barème — l'écran dit alors
   * « à voir avec la direction » plutôt que d'afficher un zéro qui passerait
   * pour la gratuité.
   */
  private async montantAttendu(dossier: {
    campagneId?: Types.ObjectId | null;
    ecoleId: Types.ObjectId;
    anneeScol: string;
    typeDemande: TypeDemande;
    niveauDemande?: string;
  }): Promise<number | null> {
    if (dossier.niveauDemande) {
      const grille = await this.fraisService.getDroitEntreeAttendu(
        dossier.ecoleId.toString(),
        dossier.anneeScol,
        dossier.niveauDemande,
        dossier.typeDemande,
      );
      if (grille) return grille.montant;
    }
    const campagne = await this.campagneModel
      .findOne(
        dossier.campagneId
          ? { _id: dossier.campagneId }
          : { ecoleId: dossier.ecoleId, anneeScol: dossier.anneeScol },
      )
      .select('fraisInscription')
      .lean()
      .exec();
    const montant = campagne?.fraisInscription?.[dossier.typeDemande];
    return typeof montant === 'number' && montant > 0 ? montant : null;
  }

  /** Ce qu'il reste à régler, quand un barème existe. */
  private static resteAPayer(
    attendu: number | null,
    verse: number | null | undefined,
  ): number | null {
    if (attendu === null) return null;
    return Math.max(0, attendu - (verse ?? 0));
  }

  /**
   * Envoie aux parents leurs identifiants d'accès à l'espace famille.
   *
   * Jusqu'ici, la direction devait recopier un mot de passe provisoire à la
   * main et le dicter au téléphone : illisible (`0`/`O`, `1`/`l`), fastidieux,
   * et perdu dès que l'écran se refermait.
   *
   * Deux garde-fous :
   *  - chaque adresse doit appartenir à un parent DE CET ENFANT. Sans ce
   *    contrôle, la route deviendrait un envoyeur de courriels arbitraire au
   *    nom de l'école ;
   *  - un échec par destinataire n'interrompt pas les autres, et le verdict
   *    est rendu adresse par adresse : la direction doit savoir qui n'a rien
   *    reçu, pour décrocher son téléphone pour celui-là seulement.
   */
  async envoyerIdentifiantsParents(
    ecoleIdStr: string,
    id: string,
    destinataires: Array<{ email: string; motDePasseTemporaire?: string }>,
  ): Promise<{
    envoyes: number;
    echecs: Array<{ email: string; motif: string }>;
  }> {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    if (!dossier.eleveId) {
      throw new BadRequestException(
        "Aucun élève n'est encore rattaché à ce dossier : inscrivez-le d'abord.",
      );
    }

    const eleve = await this.eleveModel
      .findOne({ _id: dossier.eleveId, ecoleId: dossier.ecoleId })
      .select('prenom nom parentIds')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable.');

    // Les comptes réellement rattachés à cet enfant, seuls destinataires
    // légitimes.
    const parents = await this.userModel
      .find({ _id: { $in: eleve.parentIds ?? [] } })
      .select('email prenom nom')
      .lean()
      .exec();
    const parEmail = new Map(
      parents.map((p) => [p.email.trim().toLowerCase(), p]),
    );

    const enfant = nomAffichage(eleve as never);
    const echecs: Array<{ email: string; motif: string }> = [];
    let envoyes = 0;

    for (const destinataire of destinataires) {
      const adresse = destinataire.email.trim().toLowerCase();
      const parent = parEmail.get(adresse);
      if (!parent) {
        echecs.push({
          email: destinataire.email,
          motif: 'Cette adresse n’est pas rattachée à cet enfant.',
        });
        continue;
      }

      try {
        await this.notificationsFamille.envoyerIdentifiantsParent({
          ecoleId: dossier.ecoleId,
          to: adresse,
          nomParent: nomAffichage(parent as never) || 'Madame, Monsieur',
          enfant,
          motDePasseTemporaire: destinataire.motDePasseTemporaire ?? null,
        });
        envoyes += 1;
      } catch (erreur) {
        const message =
          erreur instanceof Error ? erreur.message : String(erreur);
        this.logger.warn(
          `Identifiants non transmis à ${adresse} (dossier ${dossier.numeroDossier}) : ${message}`,
        );
        echecs.push({
          email: destinataire.email,
          motif: 'L’envoi a échoué. Réessayez ou communiquez-les autrement.',
        });
      }
    }

    return { envoyes, echecs };
  }

  /**
   * Dossier d'inscription d'un élève, s'il en a un.
   *
   * La fiche élève et le dossier sont deux écrans distincts, reliés dans un
   * seul sens : le dossier sait quel élève il a créé, l'élève ignore d'où il
   * vient. Depuis la fiche, il n'y avait donc aucun moyen d'ouvrir le dossier
   * — et sur 161 élèves, 160 sont entrés par un import et n'en ont aucun.
   * Rend `null` dans ce cas, plutôt qu'une erreur : ne pas avoir de dossier
   * est un état normal, pas un incident.
   */
  async dossierDeLEleve(ecoleIdStr: string, eleveId: string) {
    if (!Types.ObjectId.isValid(eleveId)) return null;
    const dossier = await this.dossierModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleIdStr),
        eleveId: new Types.ObjectId(eleveId),
      })
      .select('numeroDossier statut anneeScol typeDemande')
      .lean()
      .exec();
    if (!dossier) return null;
    return {
      id: dossier._id.toString(),
      numeroDossier: dossier.numeroDossier,
      statut: dossier.statut,
      anneeScol: dossier.anneeScol,
      typeDemande: dossier.typeDemande,
    };
  }

  // ── Portail famille (compte parent) ──────────────────────────────────

  /*
   * Deux liens, jamais un seul.
   *
   * `dossier.comptesFamille` ouvre le SUIVI d'un dossier en instruction.
   * `eleve.parentIds` ouvre l'accès à l'ENFANT — vie quotidienne, acquis,
   * carnet, galerie — et n'est écrit qu'à l'inscription, par la direction,
   * via `ComptesParentsService`. Confondre les deux reviendrait à rattacher
   * un parent à un élève qui n'existe pas encore pour lui montrer son
   * dossier ; c'est exactement ce que cette séparation interdit.
   */

  /** Dossiers rattachés à ce compte, résumés — pour la page d'accueil famille. */
  async mesDossiers(userIdStr: string, ecoleIdStr: string) {
    // Un compte sans école n'a rien à suivre — et `ObjectId('')` lèverait une
    // BSONError rendue en 500 là où la réponse juste est « aucun dossier ».
    if (!Types.ObjectId.isValid(ecoleIdStr)) return [];

    const dossiers = await this.dossierModel
      .find({
        ecoleId: new Types.ObjectId(ecoleIdStr),
        comptesFamille: new Types.ObjectId(userIdStr),
      })
      .select(
        'numeroDossier statut typeDemande niveauDemande anneeScol enfant motifDecision financier eleveId updatedAt',
      )
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    return dossiers.map((d) => ({
      id: d._id.toString(),
      numeroDossier: d.numeroDossier,
      anneeScol: d.anneeScol,
      typeDemande: d.typeDemande,
      niveauDemande: d.niveauDemande,
      statut: d.statut,
      motifDecision: d.motifDecision ?? null,
      enfantNomComplet: d.enfant ? nomAffichage(d.enfant) : null,
      premierVersementRecu: !!d.financier?.premierVersement,
      // Vrai dès que la direction a inscrit l'enfant : c'est le moment où le
      // compte cesse de suivre un dossier et devient parent d'un élève.
      inscrit: !!d.eleveId,
      misAJourLe: d.updatedAt ?? null,
    }));
  }

  /**
   * Détail d'un dossier pour la famille qui le porte.
   *
   * Projection en LISTE BLANCHE, jamais en liste noire : un champ ajouté au
   * schéma demain ne doit pas se retrouver exposé par défaut. L'historique
   * d'instruction, les traces de notification et l'identité du membre de la
   * direction qui a mené l'entretien restent internes.
   */
  async detailFamille(userIdStr: string, id: string) {
    const dossier = await this.chargerPourFamille(userIdStr, id);
    const clair = dechiffrerDossier(
      dossier as unknown as Record<string, unknown>,
      this.crypto,
    ) as unknown as VueClaireDossier;

    const pieces = await this.pieces.manquantesPourFamille(dossier._id);
    const attendu = await this.montantAttendu(dossier);

    return {
      id: dossier._id.toString(),
      numeroDossier: clair.numeroDossier,
      anneeScol: clair.anneeScol,
      typeDemande: clair.typeDemande,
      niveauDemande: clair.niveauDemande,
      categorie: clair.categorie,
      formuleHoraire: clair.formuleHoraire ?? null,
      statut: clair.statut,
      motifDecision: clair.motifDecision ?? null,
      enfant: clair.enfant,
      responsables: clair.responsables ?? [],
      contactsUrgence: clair.contactsUrgence ?? [],
      personnesAutorisees: clair.personnesAutorisees ?? [],
      creche: clair.creche ?? null,
      financier: {
        modePaiement: clair.financier?.modePaiement ?? null,
        engagementAccepte: clair.financier?.engagementAccepte ?? null,
        premierVersement: clair.financier?.premierVersement ?? null,
        montantAttendu: attendu,
        resteAPayer: DossiersService.resteAPayer(
          attendu,
          dossier.financier?.premierVersement?.montant,
        ),
      },
      // La famille voit QUE l'entretien a eu lieu, pas qui l'a mené ni ce qui
      // s'y est dit.
      entretienFaitLe: clair.entretien?.faitLe ?? null,
      pieces,
      modifiable: DossiersService.editionFamilleOuverte(dossier.statut),
      inscrit: !!dossier.eleveId,
      misAJourLe: clair.updatedAt ?? null,
    };
  }

  /**
   * Complétude du dossier, pour la famille qui le porte.
   *
   * Le référentiel est le MÊME que celui de la direction — c'est le point :
   * les deux voient le même score, la même liste, le même point de paiement
   * en tête. Un indicateur qui différerait selon le lecteur ne serait plus un
   * indicateur, et le levier d'incitation au paiement tomberait à plat.
   *
   * Au stade DOSSIER, aucun point du référentiel ne porte de donnée interne :
   * ni vulnérabilité, ni santé détaillée n'y sont applicables.
   */
  async completudeFamille(userIdStr: string, id: string) {
    const dossier = await this.chargerPourFamille(userIdStr, id);

    /*
     * `pourDossier` bascule d'elle-même sur la fiche ÉLÈVE dès que l'enfant
     * est inscrit, et cette fiche porte des points d'appréciation interne —
     * situation de vulnérabilité, santé détaillée — qui n'ont pas à être
     * servis à la famille. Une fois l'inscription faite, le suivi du dossier
     * n'a d'ailleurs plus d'objet : l'espace parent prend le relais.
     */
    if (dossier.eleveId) {
      throw new BadRequestException(
        'Cet enfant est inscrit : son suivi se poursuit dans votre espace parent.',
      );
    }

    return this.completude.pourDossier(dossier.ecoleId.toString(), id);
  }

  /**
   * Rattache un dossier déjà déposé au compte de la famille.
   *
   * La preuve exigée est CELLE DU SUIVI PUBLIC — numéro de dossier + date de
   * naissance de l'enfant — et pas autre chose : elle est déjà entre les
   * mains de la famille (accusé de réception), et elle interdit l'énumération
   * des dossiers d'autrui. Le rattachement est nécessaire parce que le dépôt
   * précède presque toujours la création du compte : le code d'invitation
   * circule pendant la campagne, alors que les dossiers arrivent au fil de
   * l'eau.
   */
  async rattacherAMonCompte(
    userIdStr: string,
    ecoleIdStr: string,
    numeroDossier: string,
    dateNaissance: string,
    acteur = 'Famille',
  ) {
    const numero = numeroDossier?.trim().toUpperCase();
    const naissance = dateNaissance?.trim();
    if (!numero || !naissance) {
      throw new BadRequestException(
        'Le numéro de dossier et la date de naissance de l’enfant sont requis.',
      );
    }
    if (!Types.ObjectId.isValid(ecoleIdStr)) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }

    const dossier = await this.dossierModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleIdStr),
        numeroDossier: numero,
        'enfant.dateNaissance': naissance,
      })
      .exec();

    if (!dossier) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }

    // Décidé sur l'état LU, pas sur le compte-rendu de l'écriture : le
    // `modifiedCount` d'un `$addToSet` dépend du cast appliqué au tableau, et
    // s'est révélé peu fiable ici pour distinguer un ajout d'un rejeu.
    const dejaRattache = (dossier.comptesFamille ?? []).some(
      (compte) => compte?.toString() === userIdStr,
    );

    // `$addToSet` plutôt qu'un push : un parent qui rattache deux fois le
    // même dossier ne doit pas y figurer en double.
    await this.dossierModel
      .updateOne(
        { _id: dossier._id },
        { $addToSet: { comptesFamille: new Types.ObjectId(userIdStr) } },
      )
      .exec();

    /*
     * Tracé dans l'historique du dossier, et seulement à la PREMIÈRE fois.
     *
     * Ce geste ouvre durablement le dossier — coordonnées comprises — au
     * compte qui le réussit. La direction doit pouvoir constater qui s'y est
     * rattaché : sans cette ligne, un rattachement obtenu en devinant le
     * couple numéro + date de naissance n'aurait laissé aucune trace lisible
     * dans le dossier lui-même.
     */
    if (!dejaRattache) {
      await this.dossierModel
        .updateOne(
          { _id: dossier._id },
          {
            $push: {
              historique: {
                de: dossier.statut,
                vers: dossier.statut,
                par: acteur,
                motif: 'Dossier rattaché à un compte famille',
                le: new Date(),
              },
            },
          },
        )
        .exec();
    }

    return this.detailFamille(userIdStr, dossier._id.toString());
  }

  /**
   * Correction du dossier par la famille.
   *
   * Passe par le MÊME chemin d'écriture que la direction — chiffrement,
   * historique, resynchronisation des pièces — après filtrage par liste
   * blanche. Deux chemins d'écriture parallèles auraient divergé au premier
   * champ ajouté.
   */
  async majParFamille(
    userIdStr: string,
    id: string,
    dto: MettreAJourDossierDto,
    acteur: string,
  ) {
    const dossier = await this.chargerPourFamille(userIdStr, id);

    if (!DossiersService.editionFamilleOuverte(dossier.statut)) {
      throw new BadRequestException(
        'Ce dossier n’est plus modifiable en ligne : la décision de l’école est prise. ' +
          'Contactez la direction pour toute correction.',
      );
    }

    /*
     * Fusion sur les valeurs EN CLAIR : le document stocké porte des
     * coordonnées chiffrées, et les réinjecter telles quelles dans le patch
     * les faisait rechiffrer une seconde fois par `chiffrerDossier` —
     * l'adresse ressortait en charabia, définitivement perdue.
     */
    const clair = dechiffrerDossier(
      dossier as unknown as Record<string, unknown>,
      this.crypto,
    ) as unknown as { responsables?: unknown[] };

    const filtre = DossiersService.filtrerPourFamille(dto, clair);
    if (Object.keys(filtre).length === 0) {
      throw new BadRequestException(
        'Aucune information modifiable par la famille dans cette demande.',
      );
    }

    // La réponse repasse par la projection famille : `mettreAJourFiche` rend
    // le dossier COMPLET — historique d'instruction compris — et le renvoyer
    // tel quel aurait livré par la porte de sortie ce que la liste blanche
    // ferme à l'entrée.
    await this.mettreAJourFiche(dossier.ecoleId.toString(), id, acteur, filtre);
    await this.signalerCorrectionALaDirection(dossier, acteur);
    return this.detailFamille(userIdStr, id);
  }

  /**
   * Prévient la direction qu'une famille a corrigé son dossier.
   *
   * Sans cela, la correction n'existait que dans l'historique du dossier —
   * c'est-à-dire nulle part pour quelqu'un qui ne l'ouvre pas. C'est le même
   * défaut que le dépôt silencieux corrigé en août : une information qui
   * arrive sans prévenir n'arrive pas.
   *
   * Groupée par JOUR : une famille qui reprend son dossier trois fois dans la
   * soirée ne doit pas produire trois alertes. Ne lève jamais — une
   * notification manquée ne doit pas faire échouer une correction déjà écrite.
   */
  private async signalerCorrectionALaDirection(
    dossier: {
      _id: Types.ObjectId;
      ecoleId: Types.ObjectId;
      numeroDossier: string;
      enfant?: unknown;
    },
    acteur: string,
  ): Promise<void> {
    try {
      const direction = await this.userModel
        .find({
          ecoleId: dossier.ecoleId.toString(),
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      if (direction.length === 0) return;

      const enfant = nomAffichage(dossier.enfant as never);
      const jour = new Date().toISOString().slice(0, 10);
      await this.notificationRules.dispatch({
        ecoleId: dossier.ecoleId.toString(),
        eventId: `dossier-modifie-famille:${dossier.numeroDossier}:${jour}`,
        type: NotificationBusinessEventType.DOSSIER_MODIFIE_FAMILLE,
        recipients: { directionAdmins: direction.map((u) => u._id.toString()) },
        ressourceId: dossier._id.toString(),
        message: `${acteur} a corrigé le dossier ${dossier.numeroDossier} — ${enfant}. À relire avant décision.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Notification de correction non envoyée pour le dossier ${dossier.numeroDossier}: ${message}`,
      );
    }
  }

  /**
   * Champs qu'une famille peut corriger elle-même.
   *
   * Liste blanche par CHAMP, pas par écran : un écran gagne des champs avec
   * le temps, une liste blanche non. Sont exclus le niveau demandé et la
   * formule horaire (ils commandent le tarif et le référentiel de pièces), et
   * la date de naissance de l'enfant — c'est la preuve d'accès au suivi et au
   * rattachement, une famille qui la corrigerait se fermerait la porte.
   */
  private static filtrerPourFamille(
    dto: MettreAJourDossierDto,
    stocke: { responsables?: unknown[] },
  ): MettreAJourDossierDto {
    const retenu: MettreAJourDossierDto = {};
    if (dto.enfant) {
      const { dateNaissance: _ignore, ...reste } = dto.enfant;
      if (Object.keys(reste).length) retenu.enfant = reste;
    }
    if (dto.responsables) {
      retenu.responsables = DossiersService.fusionnerResponsables(
        (stocke.responsables ?? []) as ResponsableStocke[],
        dto.responsables,
      );
    }
    if (dto.contactsUrgence) retenu.contactsUrgence = dto.contactsUrgence;
    if (dto.personnesAutorisees) {
      retenu.personnesAutorisees = dto.personnesAutorisees;
    }
    if (dto.creche) retenu.creche = dto.creche;
    return retenu;
  }

  /**
   * Coordonnées des responsables corrigées par la famille, tout le reste
   * conservé.
   *
   * `mettreAJourFiche` REMPLACE la liste entière : un écran famille qui
   * n'affiche pas l'adresse et la situation familiale les effaçait à chaque
   * enregistrement, et remettait l'autorité parentale à `true`. Le nombre de
   * responsables est en outre figé — il commande le référentiel de pièces
   * d'identité, et une famille qui en retirerait un ferait disparaître une
   * pièce obligatoire du dossier.
   *
   * Reçoit les valeurs EN CLAIR : un rechiffrement en cascade rendrait
   * l'adresse illisible.
   */
  private static fusionnerResponsables(
    stockes: ResponsableStocke[],
    envoyes: MajResponsableDto[],
  ): MajResponsableDto[] {
    const existants = stockes.map((stocke, index) => {
      const envoye = envoyes[index];
      return {
        type: stocke.type,
        prenom: stocke.prenom,
        nom: stocke.nom,
        telephone: envoye ? (envoye.telephone ?? null) : stocke.telephone,
        email: envoye ? (envoye.email ?? null) : stocke.email,
        adresse:
          envoye?.adresse !== undefined ? envoye.adresse : stocke.adresse,
        situationFamiliale: stocke.situationFamiliale,
        autoriteParentale: stocke.autoriteParentale,
      } as MajResponsableDto;
    });

    /*
     * Les responsables SUPPLÉMENTAIRES sont acceptés, en entier.
     *
     * Le père est facultatif au dépôt : sans cet ajout, une famille qui
     * n'avait rempli que la mère ne pouvait plus jamais le déclarer, et
     * l'école restait avec un dossier durablement incomplet. Le référentiel
     * de pièces se resynchronise ensuite et réclame de lui-même la pièce
     * d'identité du nouveau venu.
     */
    const ajoutes = envoyes
      .slice(stockes.length)
      .filter((r) => r?.prenom?.trim() && r?.nom?.trim());

    return [...existants, ...ajoutes];
  }

  /**
   * Fenêtre d'édition famille : ouverte tant que l'école instruit, fermée dès
   * qu'elle a décidé. Après l'acceptation, ces données servent de base à la
   * fiche élève et à la facturation — les laisser bouger reviendrait à laisser
   * changer les termes d'une décision déjà prise.
   */
  private static editionFamilleOuverte(statut: StatutDossier): boolean {
    return (
      statut === 'BROUILLON' ||
      statut === 'SOUMIS' ||
      statut === 'EN_INSTRUCTION' ||
      statut === 'PIECES_MANQUANTES'
    );
  }

  /**
   * Charge un dossier au nom d'un compte famille.
   *
   * Le cloisonnement ne passe PAS par l'école ici mais par le lien explicite
   * `comptesFamille` : une route indexée par identifiant de dossier est
   * invisible du `TenantGuard`, et l'appartenance à l'école ne prouverait pas
   * l'appartenance à la famille.
   */
  private async chargerPourFamille(userIdStr: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Dossier introuvable.');
    }
    // `.lean()` comme `chargerPourEcole` : `dechiffrerDossier` construit sa
    // sortie par diffusion d'objet, et un document Mongoose hydraté n'y
    // laisse voir aucun champ de schéma.
    const dossier = await this.dossierModel
      .findOne({
        _id: new Types.ObjectId(id),
        comptesFamille: new Types.ObjectId(userIdStr),
      })
      .lean()
      .exec();

    if (!dossier) {
      // Même message qu'un dossier inexistant : distinguer « pas le vôtre » de
      // « n'existe pas » renseignerait sur l'existence du dossier d'autrui.
      throw new NotFoundException('Dossier introuvable.');
    }
    return dossier;
  }

  // ── Portail famille — justificatif de versement ───────────────────────

  /**
   * Dépôt d'un justificatif de paiement par la famille.
   *
   * Limité à 5 fichiers par dossier et aux formats déjà acceptés pour les
   * pièces justificatives (JPEG, PNG, WebP, HEIC, PDF). Le versement peut
   * avoir été enregistré par la direction en parallèle — si c'est le cas, le
   * dossier est complet côté paiement et la famille n'a pas à déposer de
   * justificatif supplémentaire.
   *
   * Ne lève jamais sur la notification : le fichier est déjà uploadé quand
   * elle est tentée.
   */
  async ajouterJustificatifVersement(
    userId: string,
    dossierId: string,
    fichier: Express.Multer.File,
  ): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(dossierId)) {
      throw new NotFoundException('Dossier introuvable.');
    }

    const id = new Types.ObjectId(dossierId);
    const dossier = await this.dossierModel
      .findOne({ _id: id, comptesFamille: new Types.ObjectId(userId) })
      .lean()
      .exec();

    if (!dossier) {
      // Masquer l'existence du dossier d'autrui : même message qu'introuvable.
      throw new NotFoundException('Dossier introuvable.');
    }

    // Multer ne remplit rien quand le champ attendu est absent : sans ce
    // garde-fou, `fichier.mimetype` levait une TypeError rendue en 500 là où
    // la réponse juste est « aucun fichier reçu ».
    if (!fichier?.buffer) {
      throw new BadRequestException('Aucun fichier reçu.');
    }

    // Le versement déjà enregistré rend le justificatif sans objet : accepter
    // le fichier ferait croire à la famille qu'une vérification reste due.
    if (dossier.financier?.premierVersement) {
      throw new BadRequestException(
        'Votre versement a déjà été enregistré par l’école : aucun justificatif n’est nécessaire.',
      );
    }

    if ((dossier.justificatifsVersement ?? []).length >= 5) {
      throw new BadRequestException(
        'Vous avez déjà déposé 5 justificatifs pour ce dossier. Contactez directement l’école.',
      );
    }

    if (!MIMES_PIECE_ACCEPTES.includes(fichier.mimetype)) {
      throw new BadRequestException(
        'Format accepté : photo (JPEG, PNG, WebP, HEIC) ou PDF.',
      );
    }

    /*
     * Nom d'objet ENTIÈREMENT généré, jamais dérivé du nom d'origine : celui-ci
     * vient d'un téléphone et peut contenir des séparateurs de chemin, des
     * caractères de contrôle ou 200 signes. Le nom lisible est conservé à
     * part, en base, pour l'afficher à la direction.
     */
    const extension = (fichier.originalname ?? '')
      .split('.')
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 5);
    const objectPath = `justificatifs-versement/${dossierId}/${Date.now()}-${randomUUID()}${extension ? `.${extension}` : ''}`;
    const cheminObjet = await this.upload.uploadFile(
      objectPath,
      fichier.buffer,
      fichier.mimetype,
    );

    const justificatif: JustificatifVersement = {
      cheminObjet,
      mimeType: fichier.mimetype,
      nomOriginal: fichier.originalname ?? null,
      deposeParFamille: true,
      deposeLe: new Date(),
    };

    await this.dossierModel
      .updateOne(
        { _id: id },
        { $push: { justificatifsVersement: justificatif } },
      )
      .exec();

    // Notification direction — ne lève jamais.
    void this.notifierJustificatifALaDirection(dossier).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Notification justificatif non envoyée pour le dossier ${dossier.numeroDossier}: ${msg}`,
      );
    });

    return {
      message: 'Justificatif transmis. La direction le vérifiera sous peu.',
    };
  }

  /**
   * Prévient la direction qu'un justificatif de versement vient d'être déposé
   * par la famille. Groupé par dossier + jour pour éviter les alertes en
   * rafale. Ne lève jamais.
   */
  private async notifierJustificatifALaDirection(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    numeroDossier: string;
    enfant?: unknown;
  }): Promise<void> {
    const direction = await this.userModel
      .find({
        ecoleId: dossier.ecoleId.toString(),
        roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
      })
      .select('_id')
      .lean()
      .exec();
    if (direction.length === 0) return;

    const enfant = nomAffichage(dossier.enfant as never);
    const jour = new Date().toISOString().slice(0, 10);
    await this.notificationRules.dispatch({
      ecoleId: dossier.ecoleId.toString(),
      eventId: `dossier-justificatif:${dossier.numeroDossier}:${jour}`,
      type: NotificationBusinessEventType.DOSSIER_MODIFIE_FAMILLE,
      recipients: { directionAdmins: direction.map((u) => u._id.toString()) },
      ressourceId: dossier._id.toString(),
      message: `La famille de ${enfant} a déposé un justificatif de versement (dossier ${dossier.numeroDossier}). À vérifier.`,
    });
  }

  /**
   * Lien de consultation d'un justificatif, pour la DIRECTION.
   *
   * Sans lui, la famille déposait des preuves que personne ne pouvait
   * ouvrir : le dépôt existait, la vérification non. Le chemin MinIO n'est
   * jamais renvoyé tel quel — l'écran reçoit une URL signée, courte, et
   * l'index plutôt que le chemin, pour qu'un identifiant deviné ne donne
   * accès à rien.
   *
   * L'école est revérifiée ici : la route est indexée par identifiant de
   * dossier, donc invisible du `TenantGuard`.
   */
  async urlJustificatif(
    ecoleIdStr: string,
    id: string,
    index: number,
  ): Promise<{ url: string }> {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const justificatif = (dossier.justificatifsVersement ?? [])[index];
    if (!justificatif) {
      throw new NotFoundException('Justificatif introuvable.');
    }
    // Une heure : le temps de le regarder, pas celui de le faire circuler.
    const url = await this.upload.getSignedUrl(justificatif.cheminObjet, 3600);
    return { url };
  }

  /**
   * Stream un justificatif en proxy : le navigateur ne quitte jamais le
   * domaine de l'API. Évite les problèmes de presigned URL / bucket public.
   */
  async streamJustificatif(
    ecoleIdStr: string,
    id: string,
    index: number,
  ): Promise<{
    stream: import('stream').Readable;
    mimeType: string;
    nom: string;
  }> {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const justificatif = (dossier.justificatifsVersement ?? [])[index];
    if (!justificatif) {
      throw new NotFoundException('Justificatif introuvable.');
    }
    const stream = await this.upload.getObjectStream(justificatif.cheminObjet);
    return {
      stream,
      mimeType: justificatif.mimeType ?? 'application/octet-stream',
      nom: justificatif.nomOriginal ?? `justificatif-${index}`,
    };
  }

  // ── Instruction (direction) ──────────────────────────────────────────

  /** Liste des dossiers de l'école — aucun déchiffrement, par construction. */
  async lister(
    ecoleIdStr: string,
    filtres: {
      statut?: StatutDossier;
      anneeScol?: string;
      typeDemande?: TypeDemande;
    } = {},
  ) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const query: Record<string, unknown> = { ecoleId };
    if (filtres.anneeScol) query.anneeScol = filtres.anneeScol;
    if (filtres.statut) query.statut = filtres.statut;
    if (filtres.typeDemande) query.typeDemande = filtres.typeDemande;

    const [items, parStatut] = await Promise.all([
      this.dossierModel
        .find(query)
        .select(CHAMPS_RESUME_DOSSIER)
        .sort({ createdAt: -1 })
        .lean()
        .exec(),
      this.dossierModel
        .aggregate<{
          _id: StatutDossier;
          count: number;
        }>([
          {
            $match: {
              ecoleId,
              ...(filtres.anneeScol ? { anneeScol: filtres.anneeScol } : {}),
            },
          },
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ])
        .exec(),
    ]);

    const compteurs: Record<string, number> = {};
    for (const s of parStatut) compteurs[s._id] = s.count;

    return { total: items.length, compteurs, items };
  }

  /** Détail complet, déchiffré pour instruction. */
  async detail(ecoleIdStr: string, id: string) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const clair = dechiffrerDossier(
      dossier as unknown as Record<string, unknown>,
      this.crypto,
    );
    // Le barème vit sur la campagne : sans lui, l'écran d'instruction ne peut
    // afficher qu'un montant encaissé, jamais un reste à payer.
    const attendu = await this.montantAttendu(dossier);
    return {
      ...clair,
      montantAttendu: attendu,
      resteAPayer: DossiersService.resteAPayer(
        attendu,
        dossier.financier?.premierVersement?.montant,
      ),
    };
  }

  /**
   * Corrige un dossier en cours d'instruction.
   *
   * Le dépôt en ligne est rempli par une famille, souvent depuis un téléphone :
   * il arrive avec un numéro faux d'un chiffre, une ville mal orthographiée,
   * une mère enregistrée comme père, un champ crèche laissé vide. La direction
   * n'avait jusqu'ici aucun moyen d'y toucher — elle instruisait ce qu'elle
   * voyait, et l'erreur se propageait telle quelle jusqu'à la fiche élève.
   *
   * Deux refus, et ils disent la même chose : le dossier est un ACTE, pas un
   * brouillon perpétuel.
   *  - un dossier terminal (refusé, annulé) ne se réécrit pas : ce qui a été
   *    décidé sur pièces doit rester lisible tel qu'il a été décidé ;
   *  - un dossier INSCRIT non plus : la fiche élève est devenue la source de
   *    vérité, et l'écran y renvoie. Deux copies modifiables du même enfant
   *    divergent toujours, et on ne sait plus laquelle fait foi.
   */

  /**
   * Suppression définitive d'un dossier, quel que soit son statut, après
   * ressaisie du mot de passe du compte connecté.
   *
   * La trace de paiement reste bloquante : un paiement relève de la
   * comptabilité et ne doit pas disparaître via une suppression de dossier.
   * Le cloisonnement `ecoleId` est réappliqué ici même si le contrôleur est
   * déjà protégé par TenantGuard.
   */
  async supprimerDefinitivement(
    ecoleIdStr: string,
    id: string,
    acteur: string,
    acteurUserId: string,
    password: string,
  ) {
    if (!Types.ObjectId.isValid(ecoleIdStr) || !Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Dossier introuvable');
    }
    await this.assertMotDePasseSuppression(acteurUserId, password);

    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const dossierId = new Types.ObjectId(id);

    const dossier = await this.dossierModel
      .findOne({ _id: dossierId, ecoleId })
      .select(
        'numeroDossier statut eleveId financier.premierVersement justificatifsVersement comptesFamille',
      )
      .lean()
      .exec();

    if (!dossier) {
      throw new NotFoundException('Dossier introuvable');
    }

    if (await this.dossierAPaiementInscription(dossier)) {
      throw new ConflictException(
        'Ce dossier contient une trace de paiement et ne peut pas être supprimé définitivement.',
      );
    }

    // Le service des pièces fait d'abord le préflight MinIO. En cas de
    // permission DeleteObject manquante, l'exception remonte et RIEN n'est
    // supprimé dans MongoDB.
    const nettoyage = await this.pieces.supprimerPourDossier(
      ecoleId,
      dossierId,
    );

    // Recontrôle atomique au moment de l'effacement : si une admission ou un
    // versement est apparu entre-temps, on refuse de supprimer le dossier.
    const resultat = await this.dossierModel
      .deleteOne({
        _id: dossierId,
        ecoleId,
        $and: [
          {
            $or: [
              { 'financier.premierVersement': { $exists: false } },
              { 'financier.premierVersement': null },
            ],
          },
          {
            $or: [
              { justificatifsVersement: { $exists: false } },
              { justificatifsVersement: { $size: 0 } },
            ],
          },
        ],
      })
      .exec();

    if ((resultat.deletedCount ?? 0) !== 1) {
      throw new ConflictException(
        'Le dossier a changé pendant la suppression. Rechargez la liste avant de réessayer.',
      );
    }

    this.logger.warn(
      `Dossier ${dossier.numeroDossier} supprimé définitivement par ${acteur} ` +
        `(${nettoyage.pieces} pièce(s), ${nettoyage.fichiers} fichier(s) supprimé(s), ` +
        `${nettoyage.fichiersPartages} fichier(s) partagé(s) conservé(s))`,
    );

    return {
      message: 'Dossier supprimé définitivement.',
      id,
      numeroDossier: dossier.numeroDossier,
      piecesSupprimees: nettoyage.pieces,
      fichiersSupprimes: nettoyage.fichiers,
      fichiersPartagesConserves: nettoyage.fichiersPartages,
    };
  }

  private async assertMotDePasseSuppression(
    acteurUserId: string,
    password: string,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(acteurUserId) || !password) {
      throw new UnauthorizedException(
        'Mot de passe requis pour supprimer ce dossier.',
      );
    }

    const user = await this.userModel
      .findById(new Types.ObjectId(acteurUserId))
      .select('passwordHash')
      .exec();
    if (!user || !(await compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Mot de passe incorrect.');
    }
  }

  async mettreAJourFiche(
    ecoleIdStr: string,
    id: string,
    acteur: string,
    dto: MettreAJourDossierDto,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);

    if (brut.statut === 'REFUSE' || brut.statut === 'ANNULE') {
      throw new BadRequestException(
        `Ce dossier est ${brut.statut === 'REFUSE' ? 'refusé' : 'annulé'} : il n’est plus modifiable.`,
      );
    }
    if (brut.eleveId) {
      throw new BadRequestException(
        'Cet enfant est inscrit : ses informations se modifient désormais sur sa fiche élève.',
      );
    }

    const patch: Record<string, unknown> = {};
    const modifications: string[] = [];

    if (dto.niveauDemande && dto.niveauDemande !== brut.niveauDemande) {
      // La catégorie tarifaire et le référentiel de pièces se DÉDUISENT du
      // niveau : les laisser à leur ancienne valeur réclamerait les pièces
      // d'une crèche à un élève de CM2.
      patch.niveauDemande = dto.niveauDemande;
      patch.categorie = categorieDuNiveau(dto.niveauDemande);
      modifications.push(`classe ${brut.niveauDemande} → ${dto.niveauDemande}`);
    }

    if (dto.formuleHoraire && dto.formuleHoraire !== brut.formuleHoraire) {
      patch.formuleHoraire = dto.formuleHoraire;
      modifications.push('formule horaire');
    }

    if (dto.enfant) {
      // Fusion champ par champ : l'écran n'envoie que ce qu'il affiche, et
      // une correction de ville ne doit pas effacer la nationalité.
      const enfant = { ...brut.enfant };
      for (const [cle, valeur] of Object.entries(dto.enfant)) {
        if (valeur !== undefined) {
          (enfant as Record<string, unknown>)[cle] = valeur;
        }
      }
      patch.enfant = enfant;
      modifications.push('identité de l’enfant');
    }

    if (dto.responsables) {
      patch.responsables = dto.responsables.map((r) => ({
        type: r.type,
        prenom: r.prenom.trim(),
        nom: r.nom.trim(),
        telephone: r.telephone ?? null,
        email: r.email ?? null,
        adresse: r.adresse ?? null,
        situationFamiliale: r.situationFamiliale ?? null,
        autoriteParentale: r.autoriteParentale ?? true,
      }));
      modifications.push('responsables légaux');
    }

    if (dto.contactsUrgence) {
      patch.contactsUrgence = this.normaliserPersonnes(dto.contactsUrgence);
      modifications.push('contacts d’urgence');
    }

    if (dto.personnesAutorisees) {
      patch.personnesAutorisees = this.normaliserPersonnes(
        dto.personnesAutorisees,
      );
      modifications.push('personnes autorisées au retrait');
    }

    if (dto.creche) {
      const categorie =
        (patch.categorie as CategorieScolarite | undefined) ?? brut.categorie;
      if (categorie !== 'CRECHE' && categorie !== 'MATERNELLE') {
        throw new BadRequestException(
          'Les habitudes de petite enfance (biberons, sieste, couches) ne se renseignent que sur un dossier de crèche ou maternelle.',
        );
      }
      patch.creche = this.normaliserCreche(
        brut.creche,
        dto.creche as unknown as Record<string, unknown>,
      );
      modifications.push('habitudes de crèche');
    }

    if (modifications.length === 0) {
      return this.detail(ecoleIdStr, id);
    }

    // Les listes de personnes portent des coordonnées : elles repartent en
    // base chiffrées, exactement comme au dépôt.
    const chiffre = chiffrerDossier(patch, this.crypto);

    await this.dossierModel
      .updateOne(
        { _id: brut._id },
        {
          // `chiffrerDossier` rend TOUJOURS les quatre listes qu'il connaît,
          // vides comprises : n'écrire que les clés réellement corrigées
          // évite d'effacer une liste que l'écran n'avait pas envoyée.
          $set: Object.fromEntries(
            Object.keys(patch).map((cle) => [cle, chiffre[cle]]),
          ),
          $push: {
            historique: {
              de: brut.statut,
              vers: brut.statut,
              par: acteur,
              motif: `Dossier corrigé : ${modifications.join(', ')}`,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    // L'entourage commande le référentiel de pièces : une personne habilitée
    // ajoutée doit voir sa pièce d'identité réclamée, une personne retirée ne
    // doit plus bloquer le dossier avec une pièce que nul ne fournira.
    if (dto.responsables || dto.personnesAutorisees || patch.categorie) {
      const apres = await this.chargerPourEcole(ecoleIdStr, id);
      await this.pieces.synchroniserPieces({
        _id: apres._id,
        ecoleId: apres.ecoleId,
        anneeScol: apres.anneeScol,
        campagneId: apres.campagneId,
        typeDemande: apres.typeDemande,
        categorie: apres.categorie,
        eleveId: apres.eleveId,
        responsables: apres.responsables,
        personnesAutorisees: apres.personnesAutorisees,
      });
    }

    return this.detail(ecoleIdStr, id);
  }

  /** Une personne sans nom n'est pas une entrée : elle est un oubli. */
  private normaliserPersonnes(personnes: MajPersonneDto[]) {
    return personnes
      .filter((p) => p.nomComplet?.trim())
      .map((p) => ({
        nomComplet: p.nomComplet.trim(),
        lien: p.lien ?? null,
        telephone: p.telephone ?? null,
        email: p.email ?? null,
      }));
  }

  /**
   * Fusionne les habitudes de crèche, clé par clé.
   *
   * Une chaîne vide vaut effacement — c'est la seule façon, depuis un
   * formulaire, de revenir sur une saisie erronée.
   */
  private normaliserCreche(
    existante: Record<string, unknown> | null,
    patch: Record<string, unknown>,
  ): Record<string, unknown> {
    const fusion: Record<string, unknown> = { ...(existante ?? {}) };
    for (const [cle, valeur] of Object.entries(patch)) {
      if (valeur === undefined) continue;
      const net = typeof valeur === 'string' ? valeur.trim() : valeur;
      fusion[cle] = net === '' ? null : net;
    }
    return fusion;
  }

  /**
   * Applique une transition d'état. Toute transition non déclarée dans la
   * table est refusée : un dossier refusé ne peut pas redevenir inscrit.
   */
  async changerStatut(
    ecoleIdStr: string,
    id: string,
    vers: StatutDossier,
    acteur: string,
    motif?: string,
  ) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const de = dossier.statut;
    const passageInscriptionEffective = vers === 'INSCRIT';
    if (!transitionAutorisee(de, vers)) {
      throw new BadRequestException(
        `Transition interdite : un dossier ${de} ne peut pas passer à ${vers}.`,
      );
    }
    if (passageInscriptionEffective) {
      throw new BadRequestException(
        "Le passage à INSCRIT s'effectue via l'inscription effective du dossier.",
      );
    }
    if (
      vers === 'ANNULE' &&
      (await this.dossierAPaiementInscription(dossier))
    ) {
      throw new ConflictException(
        "Ce dossier contient un paiement de frais d'inscription. Il ne peut pas être annulé.",
      );
    }

    await this.dossierModel
      .updateOne(
        { _id: dossier._id, ecoleId: dossier.ecoleId },
        {
          statut: vers,
          motifDecision: motif?.trim() || null,
          decideLe: new Date(),
          decidePar: acteur,
          $push: {
            historique: {
              de,
              vers,
              par: acteur,
              motif: motif?.trim() || null,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    // Quand le dossier est accepté sous réserve de paiement, ouvrir
    // immédiatement la ligne de frais d'inscription pour que le montant
    // dû apparaisse dans /frais (impayés). Un élève provisoire est créé
    // si aucune fiche n'existe encore (première inscription).
    if (vers === 'ACCEPTE_SOUS_RESERVE_PAIEMENT') {
      const fraisOuvert = await this.ouvrirFraisAAcceptation(dossier, acteur);
      await this.dossierModel
        .updateOne(
          { _id: dossier._id, ecoleId: dossier.ecoleId },
          {
            $set: {
              'financier.synchronisationFinanciereRequise': !fraisOuvert,
            },
          },
        )
        .exec();
    }

    // Nettoyage : si un dossier quitte ACCEPTE_SOUS_RESERVE_PAIEMENT sans
    // passer par INSCRIT (annulé, remis en liste d'attente), supprimer
    // la ligne provisoire pour ne pas polluer les impayés.
    if (
      de === 'ACCEPTE_SOUS_RESERVE_PAIEMENT' &&
      !passageInscriptionEffective
    ) {
      await this.retirerFraisProvisoire(dossier);
    }

    await this.informerFamille(dossier._id, vers);

    return {
      message: `Dossier ${dossier.numeroDossier} : ${de} → ${vers}`,
      statut: vers,
    };
  }

  /**
   * Prévient la famille de chaque décision qui la concerne.
   *
   * Chaque transition produit un courriel : la famille ne doit jamais
   * rester sans nouvelle de son dossier.
   */
  private async informerFamille(
    dossierId: Types.ObjectId,
    vers: StatutDossier,
  ): Promise<void> {
    // La décision est DÉJÀ enregistrée quand on arrive ici. Le service de
    // notification, lui, ne lève jamais — mais la lecture de complétude qui
    // le précède, si : sans ce filet, un incident de base renverrait une
    // erreur sur une transition pourtant appliquée, et la direction la
    // rejouerait pour rien.
    try {
      if (vers === 'EN_INSTRUCTION') {
        await this.notificationsFamille.surTransition(
          dossierId,
          'EN_INSTRUCTION',
        );
        return;
      }
      if (vers === 'PIECES_MANQUANTES') {
        const { manquantes } = await this.pieces.completude(dossierId);
        await this.notificationsFamille.surTransition(
          dossierId,
          'PIECES_MANQUANTES',
          manquantes,
        );
        return;
      }
      if (vers === 'ACCEPTE_SOUS_RESERVE_PAIEMENT') {
        await this.notificationsFamille.surTransition(dossierId, 'ACCEPTE');
        return;
      }
      if (vers === 'LISTE_ATTENTE') {
        await this.notificationsFamille.surTransition(
          dossierId,
          'LISTE_ATTENTE',
        );
        return;
      }
      if (vers === 'REFUSE') {
        await this.notificationsFamille.surTransition(dossierId, 'REFUSE');
        return;
      }
      if (vers === 'ANNULE') {
        await this.notificationsFamille.surTransition(dossierId, 'ANNULE');
      }
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Dossier ${dossierId.toString()} : famille non informée du passage à ${vers} — ${message}`,
      );
    }
  }

  /**
   * Enregistre l'entretien de présentation de l'enfant.
   *
   * C'est l'unique porte d'entrée des consentements, des deux déclarations de
   * santé et de l'engagement financier depuis qu'ils ont quitté la fiche en
   * ligne : ce sont des données qui se valident ensemble, en présence de la
   * famille.
   *
   * Rejouable — la direction peut corriger une case après coup, et la date
   * comme l'auteur sont alors réécrits : c'est le dernier entretien qui fait
   * foi.
   */
  async enregistrerEntretien(
    ecoleIdStr: string,
    id: string,
    acteur: string,
    dto: EnregistrerEntretienDto,
  ) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);

    // Un dossier tranché ne se rouvre pas par ce biais : l'entretien précède
    // la décision, il ne la corrige pas.
    if (['INSCRIT', 'REFUSE', 'ANNULE'].includes(dossier.statut)) {
      throw new BadRequestException(
        `Ce dossier est ${dossier.statut} : l'entretien ne peut plus être modifié.`,
      );
    }

    // Trois états : accordé, refusé, ou pas encore répondu. Tout ce qui
    // n'est pas un booléen explicite reste une question ouverte.
    const reponse = (v: boolean | null | undefined): boolean | null =>
      typeof v === 'boolean' ? v : null;

    const autorisations = {
      droitImage: reponse(dto.droitImage),
      initiationIslamique: reponse(dto.initiationIslamique),
      activitesSorties: reponse(dto.activitesSorties),
      retraitParPersonnesAutorisees: reponse(dto.retraitParPersonnesAutorisees),
      reglementInterieurAccepte: reponse(dto.reglementInterieurAccepte),
      vaccinationsAJour: reponse(dto.vaccinationsAJour),
      autorisationDoliprane: reponse(dto.autorisationDoliprane),
      // Le seuil accompagne l'autorisation : sans elle il n'a pas d'objet,
      // avec elle il doit être opposable.
      seuilTemperatureDoliprane:
        reponse(dto.autorisationDoliprane) === true
          ? SEUIL_TEMPERATURE_DOLIPRANE
          : null,
    };

    const financier = {
      modePaiement: dto.modePaiement ?? null,
      engagementAccepte: reponse(dto.engagementAccepte),
      premierVersement: dossier.financier?.premierVersement ?? null,
    };

    const valider = dto.valide === true;
    if (valider) {
      const manquants = DossiersService.reponsesManquantes(
        autorisations,
        financier,
      );
      if (manquants.length) {
        // Le registre ARTCI doit pouvoir opposer un accord ou un refus, pas
        // un silence : on refuse d'attester un entretien incomplet.
        throw new BadRequestException(
          `L'entretien ne peut être validé : ${manquants.join(', ')} ` +
            `${manquants.length > 1 ? 'restent' : 'reste'} sans réponse. ` +
            `Enregistrez un brouillon en attendant.`,
        );
      }
    }

    const maj: Record<string, unknown> = { autorisations, financier };
    // Le bloc `entretien` atteste que l'entretien a EU LIEU, et c'est lui qui
    // ouvre l'inscription : un brouillon ne doit donc pas le poser.
    if (valider) {
      maj.entretien = {
        faitLe: new Date(),
        faitPar: acteur,
        signataireNom: dto.signataireNom?.trim() || null,
      };
    }

    await this.dossierModel.updateOne({ _id: dossier._id }, maj).exec();

    return {
      message: valider
        ? `Entretien validé pour le dossier ${dossier.numeroDossier}.`
        : `Brouillon d'entretien enregistré pour le dossier ${dossier.numeroDossier}.`,
      valide: valider,
    };
  }

  /** Libellés des réponses encore absentes, dans l'ordre de l'entretien. */
  private static reponsesManquantes(
    autorisations: Record<string, unknown>,
    financier: {
      modePaiement: string | null;
      engagementAccepte: boolean | null;
    },
  ): string[] {
    const attendus: Array<[string, string]> = [
      ['vaccinationsAJour', 'les vaccinations'],
      ['autorisationDoliprane', 'les soins d’urgence'],
      ['initiationIslamique', 'l’initiation islamique'],
      ['activitesSorties', 'les activités et sorties'],
      ['droitImage', 'le droit à l’image'],
      [
        'retraitParPersonnesAutorisees',
        'le retrait par les personnes autorisées',
      ],
      ['reglementInterieurAccepte', 'le règlement intérieur'],
    ];
    const manquants = attendus
      .filter(([cle]) => typeof autorisations[cle] !== 'boolean')
      .map(([, libelle]) => libelle);

    if (!financier.modePaiement) manquants.push('le mode de paiement');
    if (typeof financier.engagementAccepte !== 'boolean') {
      manquants.push('l’engagement de paiement');
    }
    return manquants;
  }

  /**
   * Inscription effective : crée ou met à jour la fiche élève depuis le
   * dossier, l'affecte à une classe, puis passe le dossier à INSCRIT.
   *
   * Le contrôle de capacité et la cohérence d'année restent ceux des
   * sections — on ne les réimplémente pas ici.
   *
   * `niveauCorrige` couvre le seul cas où l'âge ne fait pas la classe : un
   * redoublant, ou une dérogation. La famille ne déclare plus le niveau, donc
   * c'est ici — et nulle part ailleurs — que la direction peut le rectifier,
   * avec trace dans l'historique du dossier.
   */
  async inscrireDepuisDossier(
    ecoleIdStr: string,
    id: string,
    acteur: string,
    sectionIdExplicite?: string,
    niveauCorrige?: string,
    forcerDossierIncomplet?: boolean,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);
    if (!transitionAutorisee(brut.statut, 'INSCRIT')) {
      throw new BadRequestException(
        `Un dossier ${brut.statut} ne peut pas être inscrit. Acceptez-le d'abord.`,
      );
    }

    /*
     * Garde de complétude.
     *
     * L'alignement automatique de l'état sur les pièces ne redescend un
     * dossier en PIECES_MANQUANTES que depuis SOUMIS ou EN_INSTRUCTION : une
     * pièce refusée APRÈS l'acceptation ne faisait donc plus rien bouger, et
     * l'enfant entrait en classe avec un extrait de naissance refusé.
     *
     * La dérogation existe parce qu'aucune échappatoire ne la remplace : le
     * statut « reportée » n'est posé qu'automatiquement, pour une pièce déjà
     * fournie l'année précédente. Sans elle, un enfant dont l'acte d'état
     * civil est en cours de réédition à la mairie deviendrait inscriptible
     * nulle part. Elle est donc explicite, et tracée dans l'historique — ce
     * qui la distingue d'un contrôle absent.
     */
    /*
     * Garde d'entretien.
     *
     * Bloquante et SANS dérogation, contrairement à la complétude des pièces.
     * Une pièce manquante peut être en cours de réédition à la mairie ; un
     * entretien non tenu, lui, signifie que personne n'a recueilli les
     * consentements. Inscrire malgré tout produirait un élève sans registre
     * ARTCI, sans droit à l'image et sans déclaration de vaccination — et
     * rien, ensuite, ne viendrait le rattraper.
     */
    if (!brut.entretien) {
      throw new BadRequestException({
        code: 'ENTRETIEN_REQUIS',
        message:
          'L’entretien de présentation n’a pas été enregistré. ' +
          'Consentements, santé et engagement financier s’y recueillent : renseignez-le avant d’inscrire.',
      });
    }

    const { complet, manquantes } = await this.pieces.completude(brut._id);
    if (!complet && !forcerDossierIncomplet) {
      // Corps structuré plutôt qu'un simple texte : l'écran doit pouvoir
      // reconnaître CE refus-là pour proposer la dérogation, sans avoir à
      // reconnaître une phrase — qu'une reformulation casserait en silence.
      throw new BadRequestException({
        code: 'DOSSIER_INCOMPLET',
        manquantes,
        message:
          `Dossier incomplet : ${manquantes.join(', ')}. ` +
          `Validez ces pièces, ou inscrivez en assumant la dérogation.`,
      });
    }

    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const dossier = dechiffrerDossier(
      brut as unknown as Record<string, unknown>,
      this.crypto,
    ) as Record<string, unknown>;

    // Le niveau corrigé est validé avant tout : `niveauVersSection` refuse
    // déjà les valeurs inconnues, mais on veut le refus AVANT d'avoir touché
    // à la fiche élève.
    const niveauRetenu = niveauCorrige?.trim() || brut.niveauDemande;
    if (niveauRetenu !== brut.niveauDemande) {
      this.niveauVersSection(niveauRetenu);
    }

    await this.assertConfigurationFinanciere(brut, niveauRetenu);

    const section = await this.resoudreSection(
      ecoleId,
      brut.anneeScol,
      niveauRetenu,
      sectionIdExplicite,
    );

    const patch = construireElevePatch(dossier as never, section._id);
    const autorisations = dossier.autorisations as Record<
      string,
      unknown
    > | null;

    let eleveId = brut.eleveId ?? brut.eleveReinscriptionId;
    if (eleveId) {
      const existe = await this.eleveModel
        .findOne({ _id: eleveId, ecoleId })
        .select('_id')
        .lean()
        .exec();
      if (!existe) {
        throw new NotFoundException('Élève introuvable dans cet établissement');
      }
      const santePatch = construireSantePatch(autorisations);
      if (santePatch) {
        await this.eleveModel
          .updateOne(
            { _id: eleveId, ecoleId, sante: null },
            { $set: { sante: {} } },
          )
          .exec();
      }
      // Les champs de santé sont écrits un par un : remplacer le
      // sous-document effacerait allergies, pathologies et traitements
      // saisis par l'équipe depuis la dernière inscription. Si un ancien
      // document porte `sante: null`, l'initialisation ci-dessus rend les
      // chemins pointés viables sans toucher aux fiches déjà renseignées.
      await this.eleveModel
        .findOneAndUpdate(
          { _id: eleveId, ecoleId },
          {
            ...patch,
            ...(santePatch ?? {}),
          },
        )
        .exec();
    } else {
      /*
       * Réservation ATOMIQUE du dossier avant de créer la fiche.
       *
       * Le passage à INSCRIT ne s'écrivait qu'à la toute fin : deux appels
       * concurrents — un double clic suffit — lisaient tous deux un dossier
       * sans `eleveId`, franchissaient la garde de statut, et créaient CHACUN
       * une fiche élève. Le dossier ne gardait que la dernière ; la première
       * restait orpheline, rattachée aux parents, et la famille voyait deux
       * fois le même enfant. C'est arrivé le 19/08/2026 sur INS-2026-00009,
       * à 2,4 secondes d'intervalle.
       *
       * L'identifiant est tiré ici puis posé par un `findOneAndUpdate`
       * conditionné à l'absence d'`eleveId` : un seul appel peut gagner, le
       * second se voit refuser. Une écriture sur un seul document est
       * atomique dans MongoDB — pas besoin de transaction.
       */
      const nouvelEleveId = new Types.ObjectId();
      const reserve = await this.dossierModel
        .findOneAndUpdate(
          {
            _id: brut._id,
            $or: [{ eleveId: null }, { eleveId: { $exists: false } }],
          },
          { $set: { eleveId: nouvelEleveId } },
        )
        .exec();

      if (!reserve) {
        throw new ConflictException(
          'Une inscription est déjà en cours ou terminée pour ce dossier. ' +
            'Rechargez la page pour voir son état.',
        );
      }

      const sante = construireSanteInitiale(autorisations);
      // Le bloc « personnes autorisées au retrait » est facultatif côté
      // famille. L'option de la fiche élève reflète les données réellement
      // fournies : au moins une personne complète => oui, aucune => non.
      const personnesAutorisees = Array.isArray(patch.personnesAutorisees)
        ? patch.personnesAutorisees
        : [];
      const autorisationsEleve = {
        ...((patch.autorisations as Record<string, unknown> | undefined) ?? {}),
        retraitParPersonnesAutorisees: personnesAutorisees.length > 0,
      };
      const cree = await this.eleveModel.create({
        _id: nouvelEleveId,
        ...patch,
        autorisations: autorisationsEleve,
        ...(sante ? { sante } : {}),
        ecoleId,
      });
      eleveId = cree._id;
    }

    // L'accès de la famille s'ouvre ici, pour la même raison que les
    // consentements : `parentIds` relie des comptes à un élève, qui n'existe
    // pas avant cette ligne. Sans cette étape, l'inscription était purement
    // administrative — l'enfant avait une classe, ses parents n'avaient rien.
    const comptesParents = await this.comptesParents.provisionnerPourEleve({
      ecoleId,
      eleveId,
      responsables:
        (dossier.responsables as Array<{
          prenom?: string | null;
          nom?: string | null;
          telephone?: string | null;
          email?: string | null;
        }>) ?? [],
    });

    /*
     * Les comptes qui SUIVAIENT le dossier deviennent parents de l'élève.
     *
     * `provisionnerPourEleve` ne sait relier que par ADRESSE E-MAIL, celle
     * inscrite dans `responsables`. Un parent qui a créé son compte avec une
     * autre adresse que celle du dossier — cas courant, l'invitation circule
     * par WhatsApp — restait donc sans enfant après l'inscription, sans que
     * rien ne le signale. Le lien explicite du dossier est la source sûre.
     */
    const comptesSuiveurs = brut.comptesFamille ?? [];
    if (comptesSuiveurs.length) {
      await this.eleveModel
        .updateOne(
          { _id: eleveId },
          { $addToSet: { parentIds: { $each: comptesSuiveurs } } },
        )
        .exec();
      await this.userModel
        .updateMany(
          { _id: { $in: comptesSuiveurs } },
          { $addToSet: { roles: Role.PARENT } },
        )
        .exec();
    }

    // Nettoyer la ligne de frais provisoire créée à l'acceptation (source
    // DOSSIER_ACCEPTATION) : elle va être remplacée par l'engagement complet
    // ou par `ouvrirFraisInscription` avec le versement. Ne supprimer que
    // les lignes sans paiement pour ne pas perdre un encaissement fait entre
    // l'acceptation et l'inscription.
    await this.retirerFraisProvisoire(brut);

    // Le versement encaissé pendant l'instruction rejoint la comptabilité de
    // l'école. Si une grille publiée existe, on génère l'engagement complet ;
    // sinon on conserve le repli historique sur la ligne d'inscription simple.
    const engagementGenere = await this.genererEngagementFinancierSiPossible(
      brut,
      eleveId,
      acteur,
      niveauRetenu,
    );
    if (!engagementGenere) {
      if (brut.financier?.engagementAccepte === true) {
        await this.dossierModel
          .updateOne(
            { _id: brut._id },
            { $set: { 'financier.synchronisationFinanciereRequise': true } },
          )
          .exec();
        this.logger.error(
          `Dossier ${brut.numeroDossier}: inscription conservée mais synchronisation financière requise.`,
        );
      }
      // Dans TOUS les cas (engagement accepté ou non), ouvrir au minimum la
      // ligne de frais d'inscription avec le versement du dossier. Le flag
      // `synchronisationFinanciereRequise` déclenchera ultérieurement la
      // reprise de l'engagement complet, mais le versement du parent ne doit
      // jamais disparaître de la comptabilité entre-temps.
      await this.ouvrirFraisInscription(brut, eleveId, acteur);
    }

    // Les consentements sont instanciés maintenant, et pas au dépôt : ils
    // sont indexés par élève, or un dossier de première inscription n'a pas
    // d'élève avant cet instant précis.
    // Le registre attend encore le Doliprane sous `medical` : la donnée a
    // changé de place dans le dossier, pas de nature.
    await this.consentements.enregistrerDepuisDossier(
      {
        _id: brut._id,
        ecoleId,
        autorisations: autorisations as Record<string, boolean | null> | null,
        medical: {
          autorisationDoliprane: (autorisations?.autorisationDoliprane ??
            null) as boolean | null,
          seuilTemperatureDoliprane:
            (autorisations?.seuilTemperatureDoliprane ?? null) as number | null,
        },
        responsables: (
          (dossier.responsables as Array<{
            prenom?: string;
            nom?: string;
          }>) ?? []
        ).map((r) => ({ nomComplet: nomAffichage(r) })),
        // Le parent présent à l'entretien a signé devant témoin : il prime
        // sur le premier responsable listé au dossier.
        signataireNom: brut.entretien?.signataireNom ?? null,
      },
      eleveId,
      acteur,
    );

    // Les deux écarts à la règle sont consignés ensemble, et jamais l'un au
    // détriment de l'autre : une inscription peut très bien corriger la
    // classe ET déroger aux pièces.
    const motifNiveau =
      niveauRetenu === brut.niveauDemande
        ? null
        : `Niveau corrigé : ${brut.niveauDemande} → ${niveauRetenu}`;
    const motifDerogation = complet
      ? null
      : `Dérogation : inscrit malgré ${manquantes.length} pièce(s) manquante(s) — ${manquantes.join(', ')}`;
    const motifInscription =
      [motifNiveau, motifDerogation].filter(Boolean).join(' · ') || null;

    await this.dossierModel
      .updateOne(
        { _id: brut._id },
        {
          statut: 'INSCRIT',
          niveauDemande: niveauRetenu,
          eleveId,
          sectionAffecteeId: section._id,
          decideLe: new Date(),
          decidePar: acteur,
          $push: {
            historique: {
              de: brut.statut,
              vers: 'INSCRIT',
              par: acteur,
              motif: motifInscription,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    // Les pièces ont été créées au dépôt, quand l'élève n'existait pas : on
    // les lui rattache MAINTENANT. Sans cela sa complétude ne trouve plus
    // aucune pièce obligatoire, tout le domaine PIÈCES sort du dénominateur,
    // et le score bondit à l'inscription pour la seule raison qu'on a cessé
    // de compter ce qui manque.
    await this.pieces.rattacherAEleve(brut._id, eleveId);

    // Le dossier vient d'alimenter la fiche élève : le score de complétude
    // doit refléter cet apport immédiatement, sinon la vue école affiche un
    // dossier « vide » alors qu'il vient d'être rempli.
    await this.completude.rafraichir(ecoleIdStr, eleveId.toString());

    // Les comptes viennent d'être ouverts : la notification interne a enfin
    // des destinataires. On relit `parentIds` sur l'élève plutôt que de se
    // fier au compte rendu — c'est la source de vérité du cloisonnement.
    //
    // Tout est écrit à ce stade : l'élève existe, il a sa classe, le dossier
    // est INSCRIT. Échouer ici rendrait une erreur sur une inscription
    // pourtant faite, que la direction croirait à refaire.
    try {
      const relie = await this.eleveModel
        .findById(eleveId)
        .select('parentIds')
        .lean()
        .exec();
      await this.notificationsFamille.surInscription({
        ecoleId,
        dossierId: brut._id,
        numeroDossier: brut.numeroDossier,
        parentIds: (relie?.parentIds ?? []).map((p) => p.toString()),
        enfant: nomAffichage(
          (dossier.enfant as { prenom?: string; nom?: string }) ?? {},
        ),
        sectionNom: section.nom,
        eleveId: eleveId.toString(),
      });
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Dossier ${brut.numeroDossier} : inscription faite, parents non informés — ${message}`,
      );
    }

    return {
      message: `Dossier ${brut.numeroDossier} inscrit en ${section.nom} (${brut.anneeScol})`,
      eleveId: eleveId.toString(),
      sectionId: section._id.toString(),
      sectionNom: section.nom,
      niveauDemande: niveauRetenu,
      // Les identifiants temporaires ne transitent qu'ici : ils ne sont
      // stockés en clair nulle part, et l'écran de direction est le seul
      // endroit où ils s'affichent.
      comptesParents,
    };
  }

  // ── Campagne (direction) ─────────────────────────────────────────────

  /**
   * Campagnes de l'école, telles qu'elles sont — y compris aucune.
   *
   * Distincte de `campagnePublique`, qui LÈVE quand rien n'est ouvert : la
   * direction a précisément besoin de voir qu'il n'y a pas de campagne, ou
   * qu'elle est fermée. L'écran affichait jusqu'ici un état inventé (case
   * décochée par défaut), au risque de refermer une campagne ouverte en
   * croyant l'enregistrer.
   */
  async campagnes(ecoleIdStr: string) {
    return this.campagneModel
      .find({ ecoleId: new Types.ObjectId(ecoleIdStr) })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
  }

  /** Crée ou met à jour la campagne d'une année scolaire. */
  async definirCampagne(
    ecoleIdStr: string,
    anneeScol: string,
    patch: Partial<CampagneInscription>,
  ) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    if (
      patch.typesDemandeOuverts !== undefined &&
      (!patch.typesDemandeOuverts?.length ||
        new Set(patch.typesDemandeOuverts).size !==
          patch.typesDemandeOuverts.length)
    )
      throw new BadRequestException(
        'Sélectionnez au moins un type de demande, sans doublon.',
      );
    if (
      patch.dateOuverture !== undefined ||
      patch.dateFermeture !== undefined
    ) {
      const current = await this.campagneModel
        .findOne({ ecoleId, anneeScol })
        .lean()
        .exec();
      const opening =
        patch.dateOuverture === undefined
          ? current?.dateOuverture
          : patch.dateOuverture;
      const closing =
        patch.dateFermeture === undefined
          ? current?.dateFermeture
          : patch.dateFermeture;
      if (opening && closing && new Date(closing) < new Date(opening))
        throw new BadRequestException('La fermeture doit suivre l’ouverture.');
    }
    return this.campagneModel
      .findOneAndUpdate(
        { ecoleId, anneeScol },
        { $set: { ...patch, ecoleId, anneeScol } },
        { returnDocument: 'after', upsert: true, runValidators: true },
      )
      .lean()
      .exec();
  }

  // ── Internes ─────────────────────────────────────────────────────────

  private async findSchoolBySlug(slug: string) {
    const school = await this.schoolModel
      .findOne({ slug: slug.toLowerCase() })
      .lean()
      .exec();
    if (!school) throw new NotFoundException('École introuvable');
    assertSchoolNotSuspended(school);
    return school;
  }

  private async assertCampagneOuverte(ecoleId: Types.ObjectId) {
    // L'unicité porte sur (ecoleId, anneeScol) : rien n'empêche une école
    // de laisser deux années ouvertes. Sans tri, `findOne` rendrait un
    // résultat arbitraire et le dossier serait rattaché à l'année au
    // hasard — on retient explicitement la plus récente.
    const campagne = await this.campagneModel
      .findOne({ ecoleId, ouverte: true })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
    if (!campagne) {
      throw new BadRequestException(
        "Les inscriptions ne sont pas ouvertes pour cet établissement. Merci de contacter l'école.",
      );
    }
    const maintenant = new Date();
    if (campagne.dateOuverture && maintenant < campagne.dateOuverture) {
      throw new BadRequestException(
        `Les inscriptions ouvrent le ${campagne.dateOuverture.toISOString().slice(0, 10)}.`,
      );
    }
    if (campagne.dateFermeture && maintenant > campagne.dateFermeture) {
      throw new BadRequestException(
        `Les inscriptions sont closes depuis le ${campagne.dateFermeture.toISOString().slice(0, 10)}.`,
      );
    }
    return campagne;
  }

  private assertTypeOuvert(
    campagne: { typesDemandeOuverts?: TypeDemande[] },
    typeDemande: TypeDemande,
  ) {
    const ouverts = campagne.typesDemandeOuverts ?? [];
    if (ouverts.length > 0 && !ouverts.includes(typeDemande)) {
      throw new BadRequestException(
        typeDemande === 'INSCRIPTION'
          ? "Cet établissement n'accepte pas de nouvelle inscription pour cette campagne."
          : "Cet établissement n'accepte pas de réinscription pour cette campagne.",
      );
    }
  }

  /**
   * Au moins une personne habilitée à récupérer l'enfant, et joignable.
   *
   * `contactsUrgence` porte la liste unique des tiers du dossier : ce sont
   * les mêmes personnes qu'on autorise au retrait et qu'on appelle si les
   * parents ne répondent pas. L'école pouvait recevoir un dossier sans
   * aucune : personne à qui confier l'enfant, personne à joindre.
   *
   * Le contrôle porte sur le CONTENU et pas sur la longueur du tableau — le
   * formulaire propose une ligne vide, qui ne vaut pas une personne — et un
   * nom sans numéro ne permet de joindre personne.
   */
  /**
   * Les DEUX parents sont exigés, sauf absence déclarée d'un parent.
   *
   * La règle n'existait que dans le formulaire : un appel direct à l'API
   * déposait un dossier sans aucun parent, et l'école héritait d'un enfant
   * sans responsable joignable. Une règle métier qui ne vit que dans l'écran
   * n'est pas une règle.
   *
   * Le téléphone fait partie du minimum : un parent sans numéro n'est pas un
   * parent joignable, et c'est la joignabilité qui est en jeu ici.
   */
  private static assertParentsRenseignes(dto: DeposerDossierDto) {
    const complet = (p?: {
      prenom?: string;
      nom?: string;
      telephone?: string;
    }) => !!p?.prenom?.trim() && !!p?.nom?.trim() && !!p?.telephone?.trim();

    if (!complet(dto.parents?.mere) && dto.mereNonRenseignee !== true) {
      throw new BadRequestException(
        'Renseignez le prénom, le nom et le téléphone de la mère, ou indiquez ' +
          'qu’elle n’est pas connue ou pas joignable.',
      );
    }
    if (!complet(dto.parents?.pere) && dto.pereNonRenseigne !== true) {
      throw new BadRequestException(
        'Renseignez le prénom, le nom et le téléphone du père, ou indiquez ' +
          'qu’il n’est pas connu ou pas joignable.',
      );
    }
  }

  private assertContactUrgenceJoignable(dto: DeposerDossierDto) {
    const joignable = (dto.contactsUrgence ?? []).some(
      (c) => c.nomComplet?.trim() && c.telephone?.trim(),
    );
    if (!joignable) {
      throw new BadRequestException(
        'Indiquez au moins une personne autorisée à récupérer l’enfant, avec son nom et son téléphone.',
      );
    }
  }

  private assertNiveauOuvert(
    campagne: { niveauxOuverts?: string[] },
    niveau: string,
  ) {
    const ouverts = campagne.niveauxOuverts ?? [];
    if (ouverts.length > 0 && !ouverts.includes(niveau)) {
      throw new BadRequestException(
        `Le niveau ${niveau} n'est pas ouvert pour cette campagne.`,
      );
    }
  }

  private async retrouverParIdempotence(
    ecoleId: Types.ObjectId,
    dto: DeposerDossierDto,
  ) {
    const cle = dto.idempotencyKey?.trim();
    if (!cle) return null;
    return this.dossierModel.findOne({ ecoleId, idempotencyKey: cle }).exec();
  }

  private async genererNumeroDossier(
    ecoleId: string,
    anneeScol: string,
    typeDemande: TypeDemande,
    codePays?: string,
  ): Promise<string> {
    const prefixe = typeDemande === 'INSCRIPTION' ? 'INS' : 'REI';
    const annee = anneeScol.slice(0, 4);
    const counterId = `dossier:${prefixe}:${ecoleId}:${annee}`;
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true },
      )
      .exec();
    const numero = String(counter.seq).padStart(5, '0');
    return codePays
      ? `${prefixe}-${codePays}-${annee}-${numero}`
      : `${prefixe}-${annee}-${numero}`;
  }

  private async chargerPourEcole(ecoleIdStr: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Dossier introuvable');
    }
    const dossier = await this.dossierModel
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .lean()
      .exec();
    if (!dossier) throw new NotFoundException('Dossier introuvable');
    return dossier;
  }

  /**
   * Section cible : celle demandée explicitement, sinon la première section
   * active du niveau ayant une place. Une capacité atteinte n'est pas une
   * erreur technique — c'est le signal d'une mise en liste d'attente.
   */
  private async resoudreSection(
    ecoleId: Types.ObjectId,
    anneeScol: string,
    niveauDemande: string,
    sectionIdExplicite?: string,
  ) {
    if (sectionIdExplicite) {
      if (!Types.ObjectId.isValid(sectionIdExplicite)) {
        throw new NotFoundException(
          'Classe introuvable dans cet établissement',
        );
      }
      const section = await this.sectionModel
        .findOne({ _id: new Types.ObjectId(sectionIdExplicite), ecoleId })
        .lean()
        .exec();
      if (!section) {
        throw new NotFoundException(
          'Classe introuvable dans cet établissement',
        );
      }
      if (section.anneeScol !== anneeScol) {
        throw new BadRequestException(
          `La classe "${section.nom}" n'appartient pas à l'année ${anneeScol}`,
        );
      }
      if (!section.active) {
        throw new BadRequestException(
          `La classe "${section.nom}" est archivée ou inactive.`,
        );
      }
      // Sans ce contrôle, une classe cible saisie par erreur affecterait un
      // dossier de CM2 en Petite Section : le niveau du dossier ne doit
      // jamais être contredit par la classe choisie à la main.
      if (section.niveau !== this.niveauVersSection(niveauDemande)) {
        throw new BadRequestException(
          `La classe "${section.nom}" ne correspond pas au niveau demandé (${niveauDemande}).`,
        );
      }
      await this.assertPlaceDisponible(ecoleId, section);
      return section;
    }

    const niveau = this.niveauVersSection(niveauDemande);
    const sections = await this.sectionModel
      .find({ ecoleId, anneeScol, niveau, active: true })
      .lean()
      .exec();
    if (sections.length === 0) {
      throw new BadRequestException(
        `Aucune classe active de niveau ${niveauDemande} pour ${anneeScol}. ` +
          `Créez d'abord la classe de l'année courante.`,
      );
    }
    for (const section of sections) {
      const inscrits = await this.eleveModel
        .countDocuments({ ecoleId, sectionId: section._id, actif: true })
        .exec();
      if (inscrits < section.capacite) return section;
    }
    throw new BadRequestException(
      `Toutes les classes de niveau ${niveauDemande} (${anneeScol}) sont complètes. ` +
        `Placez le dossier en liste d'attente ou choisissez une autre classe.`,
    );
  }

  private async assertPlaceDisponible(
    ecoleId: Types.ObjectId,
    section: { _id: Types.ObjectId; nom: string; capacite: number },
  ) {
    const inscrits = await this.eleveModel
      .countDocuments({ ecoleId, sectionId: section._id, actif: true })
      .exec();
    if (inscrits >= section.capacite) {
      throw new BadRequestException(
        `La classe "${section.nom}" est complète (${section.capacite} élèves max).`,
      );
    }
  }

  /** « NIDO_PLUS » est la seule valeur qui diverge (métier : « NIDO+ »). */
  private niveauVersSection(niveauDemande: string): NiveauSection {
    const niveau = (
      niveauDemande === 'NIDO_PLUS' ? 'NIDO+' : niveauDemande
    ) as NiveauSection;
    if (!Object.values(NiveauSection).includes(niveau)) {
      throw new BadRequestException(`Niveau inconnu : ${niveauDemande}`);
    }
    return niveau;
  }

  /**
   * Un parent n'est retenu que s'il porte au moins un élément d'identité :
   * une fiche « père » entièrement vide n'a rien à faire dans la liste des
   * responsables légaux.
   */
  private construireResponsables(dto: DeposerDossierDto) {
    return (['pere', 'mere'] as const)
      .map((type) => {
        const personne = dto.parents?.[type];
        const prenom = personne?.prenom?.trim();
        const nom = personne?.nom?.trim();
        if (!prenom && !nom) return null;
        return {
          type,
          prenom: prenom || 'Non renseigné',
          nom: nom || 'Non renseigné',
          telephone: personne?.telephone ?? null,
          email: personne?.email ?? null,
          adresse: null,
          situationFamiliale: null,
          autoriteParentale: true,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }

  /**
   * Le seuil de Doliprane n'est posé que si l'autorisation est donnée :
   * conserver un seuil sans autorisation laisserait croire à un accord.
   */
  private construireAutorisations(dto: DeposerDossierDto) {
    const a = dto.autorisations;
    if (!a) return null;
    return {
      initiationIslamique: a.initiationIslamique ?? null,
      activitesSorties: a.activitesSorties ?? null,
      droitImage: a.droitImage ?? null,
      retraitParPersonnesAutorisees: a.retraitParPersonnesAutorisees ?? null,
      reglementInterieurAccepte: a.reglementInterieurAccepte ?? null,
      vaccinationsAJour: a.vaccinationsAJour ?? null,
      autorisationDoliprane: a.autorisationUrgenceDoliprane ?? null,
      seuilTemperatureDoliprane: a.autorisationUrgenceDoliprane
        ? SEUIL_TEMPERATURE_DOLIPRANE
        : null,
    };
  }

  private reponseDepot(dossier: DossierScolariteDocument, rejoue: boolean) {
    return {
      id: dossier._id.toString(),
      numeroDossier: dossier.numeroDossier,
      anneeScol: dossier.anneeScol,
      typeDemande: dossier.typeDemande,
      statut: dossier.statut,
      rejoue,
      message: rejoue
        ? 'Votre dossier avait déjà été reçu. Conservez votre numéro de dossier.'
        : 'Votre dossier a bien été reçu. Conservez votre numéro de dossier pour suivre son avancement.',
    };
  }
}
