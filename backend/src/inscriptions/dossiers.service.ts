import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import { cursusCP, niveauOuvertParCampagne } from '../common/niveaux-scolaires';
import { assertNiveauOuvert, effectiveCycles, niveauDansCycles } from '../schools/country-profile';
import { CycleScolaire } from '../sections/section.schema';
import { enregistrerCampagne, ordreCampagne } from './configuration-campagne';
import { effectuerRentree, type ChoixClasse } from './rentree';
import { niveauVersSection } from '../sections/niveau-section';
import {
  contexteScolaire,
  verifierAnneeInscription,
} from '../schools/annee-active';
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
import { Section, SectionDocument } from '../sections/section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { Counter, CounterDocument } from '../frais/counter.schema';
import { FinancesDossierService } from './finances-dossier.service';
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
  fusionnerResponsables,
  construireSanteInitiale,
  construireSantePatch,
  nomAffichage,
} from './dossier-eleve.mapper';
import { PiecesService, assertFichierValide } from './pieces.service';
import { ComptesParentsService } from './comptes-parents.service';
import { NotificationsFamilleService } from './notifications-famille.service';
import { CompletudeService } from '../completude/completude.service';
import { RegistreConsentementsService } from '../consentements/registre-consentements.service';
import { UploadService } from '../upload/upload.service';
import { DeposerDossierDto, NIVEAUX_INSCRIPTION } from './dto/deposer-dossier.dto';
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
type Dossier = DossierScolarite & { _id: Types.ObjectId };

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
    private crypto: CryptoService,
    private pieces: PiecesService,
    private consentements: RegistreConsentementsService,
    private notificationRules: NotificationRulesService,
    private comptesParents: ComptesParentsService,
    private notificationsFamille: NotificationsFamilleService,
    private completude: CompletudeService,
    private upload: UploadService,
    private finances: FinancesDossierService,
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
        ...parentLinkFilter(new Types.ObjectId(compte.userId)),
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
          ...parentLinkFilter(new Types.ObjectId(compte.userId)),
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
        await this.rejouerDepot(precedent, compte.userId);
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
    this.assertNiveauOuvert(campagne, niveauDemande, school.cpEnDeuxAns);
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
      await this.rejouerDepot(existant, userIdStr);
      return this.reponseDepot(existant, true);
    }

    const categorie = categorieDuNiveau(niveauDemande);
    assertNiveauOuvert(school, niveauDemande);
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
        comptesFamille:
          userIdStr && Types.ObjectId.isValid(userIdStr)
            ? [new Types.ObjectId(userIdStr)]
            : [],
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
        responsables: this.construireResponsables(dto).map((r) => ({
          ...r,
          ...(compte?.userId && r.type === dto.qualiteDeclarant
            ? { userId: new Types.ObjectId(compte.userId) }
            : {}),
        })),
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
        financier: dto.financier
          ? {
              modePaiement: dto.financier.modePaiement,
              engagementAccepte: dto.financier.engagementAccepte,
            }
          : null,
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
        await this.rejouerDepot(rejoue, userIdStr);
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
      eleveId: created.eleveId ?? created.eleveReinscriptionId,
      // Les noms sont en clair dans le dossier (seules les coordonnées sont
      // chiffrées) : la démultiplication des pièces d'identité nominatives
      // n'a donc rien à déchiffrer.
      responsables: created.responsables,
      personnesAutorisees: created.personnesAutorisees,
    });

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
    if (cles.some((cle) => !cle) || new Set(cles).size !== cles.length) {
      throw new BadRequestException(
        "Chaque enfant du lot doit porter une clé d'idempotence distincte.",
      );
    }

    // Vérifier tout le lot avant la première écriture. Les clés permettent
    // de reprendre les dépôts déjà confirmés si la base devient indisponible.
    const school = await this.findSchoolBySlug(slug);
    const ecoleId = new Types.ObjectId(school._id.toString());
    if (compte.ecoleId && compte.ecoleId !== ecoleId.toString()) {
      throw new BadRequestException(
        'Établissement différent de celui du compte.',
      );
    }
    const campagne = await this.assertCampagneOuverte(ecoleId);
    this.assertTypeOuvert(campagne, 'INSCRIPTION');
    for (const enfant of dto.dossiers) {
      this.assertNiveauOuvert(campagne, enfant.niveauDemande, school.cpEnDeuxAns);
      assertNiveauOuvert(school, enfant.niveauDemande);
      DossiersService.assertParentsRenseignes(enfant);
    }

    const groupeFratrieId = `FRT-${new Types.ObjectId().toHexString()}`;

    const resultats: Awaited<ReturnType<DossiersService['deposer']>>[] = [];
    for (const enfantDto of dto.dossiers) {
      try {
        resultats.push(await this.deposer(slug, enfantDto, compte));
      } catch (cause) {
        if (!resultats.length) throw cause;
        throw new ConflictException({
          message: `Envoi interrompu au dossier n° ${resultats.length + 1}. Dossiers confirmés : ${resultats.length}. Vérifiez le suivi puis reprenez ce même formulaire sans le recharger pour terminer les dépôts et envoyer les pièces.`,
          confirmes: resultats.map((r) => r.numeroDossier),
        });
      }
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

  private async rejouerDepot(doc: DossierScolariteDocument, userId?: string) {
    if (!userId || doc.comptesFamille?.some((id) => String(id) === userId))
      return;
    await this.rattacherFamille(doc.toObject(), userId, 'Famille');
  }

  /** Le dossier identifie les demandeurs. Après admission seule la fiche élève accorde l’accès. */
  private async rattacherFamille(
    dossier: Dossier,
    userId: string,
    acteur: string,
  ) {
    if (!Types.ObjectId.isValid(userId))
      throw new NotFoundException('Compte parent introuvable.');
    const compte = await this.userModel
      .findOne({
        _id: new Types.ObjectId(userId),
        ecoleId: String(dossier.ecoleId),
        roles: Role.PARENT,
      })
      .lean()
      .exec();
    if (!compte) throw new NotFoundException('Compte parent introuvable.');
    const dejaRattache = dossier.comptesFamille?.some(
      (id) => String(id) === userId,
    );
    if (
      dossier.statut === 'INSCRIT' ||
      dossier.typeDemande === 'REINSCRIPTION' ||
      (dossier.statut === 'ANNULE' && dossier.eleveId)
    ) {
      const parent = await this.eleveModel
        .exists({
          _id: dossier.eleveId ?? dossier.eleveReinscriptionId,
          ecoleId: dossier.ecoleId,
          ...parentLinkFilter(compte._id),
        })
        .exec();
      if (!parent)
        throw new UnauthorizedException(
          'Vous n’êtes plus rattaché à cet enfant. Contactez la direction.',
        );
    } else if (
      !dejaRattache &&
      !dossier.responsables.some((r) =>
        r.userId
          ? String(r.userId) === userId
          : this.crypto.decryptIfPresent(r.email)?.trim().toLowerCase() ===
            compte.email.trim().toLowerCase(),
      )
    ) {
      throw new UnauthorizedException(
        'Ce dossier n’est pas associé à votre compte. Demandez à la direction de vérifier vos coordonnées.',
      );
    }
    if (dejaRattache) return;
    const result = await this.dossierModel
      .updateOne(
        {
          _id: dossier._id,
          ecoleId: dossier.ecoleId,
          statut: dossier.statut,
          updatedAt: dossier.updatedAt,
          comptesFamille: { $ne: compte._id },
        },
        {
          $addToSet: { comptesFamille: compte._id },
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
    if (!result.matchedCount)
      throw new ConflictException('Le dossier a changé. Rechargez la page.');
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
    const cycles = effectiveCycles(school);
    const niveauxOuverts = NIVEAUX_INSCRIPTION.filter(niveau =>
      niveauDansCycles(cycles, niveau) &&
      niveauOuvertParCampagne(niveau, campagne.niveauxOuverts, school.cpEnDeuxAns),
    );
    // Une liste vide signifie « tous les niveaux » pour les anciens clients.
    if (!niveauxOuverts.length)
      throw new BadRequestException('Aucun niveau ouvert pour cette campagne.');
    return {
      slug,
      pays: school.pays ?? null,
      anneeScol: campagne.anneeScol,
      typesDemandeOuverts: campagne.typesDemandeOuverts?.length
        ? campagne.typesDemandeOuverts
        : (['INSCRIPTION', 'REINSCRIPTION'] as TypeDemande[]),
      niveauxOuverts,
      cpEnDeuxAns: cursusCP(niveauxOuverts, school.cpEnDeuxAns),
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

  private filtreJustificatif(dossier: Dossier, index: number) {
    const preuve = dossier.justificatifsVersement?.[index];
    if (!preuve?.deposeParFamille)
      throw new NotFoundException('Justificatif introuvable.');
    if (preuve.motifRefus)
      throw new ConflictException('Cette preuve a déjà été refusée.');
    return {
      [`justificatifsVersement.${index}.cheminObjet`]: preuve.cheminObjet,
      [`justificatifsVersement.${index}.motifRefus`]: null,
    };
  }

  async refuserJustificatif(
    ecoleId: string,
    id: string,
    index: number,
    motif: string,
    acteur: string,
  ) {
    const dossier = await this.chargerPourEcole(ecoleId, id);
    if (!motif.trim())
      throw new BadRequestException(
        'Précisez le motif à transmettre à la famille.',
      );
    const resultat = await this.dossierModel
      .updateOne(
        {
          _id: dossier._id,
          ecoleId: dossier.ecoleId,
          statut: { $nin: ['INSCRIT', 'REFUSE', 'ANNULE'] },
          'financier.premierVersement': null,
          ...this.filtreJustificatif(dossier, index),
        },
        {
          $set: {
            [`justificatifsVersement.${index}.motifRefus`]: motif.trim(),
          },
          $push: {
            historique: {
              de: dossier.statut,
              vers: dossier.statut,
              par: acteur,
              le: new Date(),
              motif: `Preuve de paiement n° ${index + 1} refusée`,
            },
          },
        },
      )
      .exec();
    if (!resultat.matchedCount)
      throw new ConflictException('Preuve déjà traitée ou dossier fermé.');
    return this.detail(ecoleId, id);
  }

  /** Seule la direction peut confirmer un encaissement, sur preuve ou au guichet. */
  async enregistrerVersement(
    ecoleIdStr: string,
    id: string,
    dto: EnregistrerVersementDto,
    acteur: string,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);

    if (brut.statut === 'INSCRIT') {
      throw new BadRequestException(
        'Cet enfant est inscrit : enregistrez le paiement sur son échéancier, dans les frais.',
      );
    }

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

    const index = dto.justificatifIndex;
    const filtrePreuve =
      index != null
        ? this.filtreJustificatif(brut, index)
        : {
            justificatifsVersement: {
              $not: { $elemMatch: { motifRefus: null } },
            },
          };
    if (
      index == null &&
      brut.justificatifsVersement?.some((p) => !p.motifRefus)
    )
      throw new BadRequestException(
        'Validez ou refusez la preuve en attente avant un encaissement manuel.',
      );
    if (index != null) {
      const droits = await this.finances.montantAttendu(brut);
      if (droits !== null && dto.montant > droits)
        throw new BadRequestException(
          'Le montant dépasse les frais d’inscription attendus.',
        );
    }
    const versement = {
      montant: dto.montant,
      moyen: dto.moyen,
      reference: dto.reference?.trim() || null,
      recuLe: dto.recuLe ? new Date(dto.recuLe) : new Date(),
      encaissePar: acteur,
      ...(index != null ? { justificatifIndex: index } : {}),
    };

    await this.dossierModel
      .updateOne(
        { _id: brut._id, ecoleId: brut.ecoleId, financier: null },
        { $set: { financier: {} } },
      )
      .exec();

    const encaissement = await this.dossierModel
      .updateOne(
        {
          ...filtrePreuve,
          _id: brut._id,
          ecoleId: brut.ecoleId,
          statut: { $nin: ['INSCRIT', 'REFUSE', 'ANNULE'] },
          'financier.premierVersement': null,
        },
        {
          $set: { 'financier.premierVersement': versement },
          $push: {
            historique: {
              de: brut.statut,
              vers: brut.statut,
              par: acteur,
              motif: `Premier versement encaissé : ${dto.montant} FCFA (${dto.moyen})${index != null ? ` · preuve n° ${index + 1} validée` : ''}`,
              le: new Date(),
            },
          },
        },
      )
      .exec();

    if (encaissement.matchedCount !== 1)
      throw new ConflictException(
        'Le dossier a changé ou un versement a déjà été enregistré.',
      );

    return this.detail(ecoleIdStr, id);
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
    if (dossier.statut !== 'INSCRIT' || !dossier.eleveId) {
      throw new BadRequestException(
        "Aucun élève n'est encore rattaché à ce dossier : inscrivez-le d'abord.",
      );
    }

    const eleve = await this.eleveModel
      .findOne({ _id: dossier.eleveId, ecoleId: dossier.ecoleId })
      .select('prenom nom parentIds parentIdsRevoques')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable.');

    // Les comptes réellement rattachés à cet enfant, seuls destinataires
    // légitimes.
    const parents = await this.userModel
      .find({
        _id: { $in: linkedParents(eleve) },
        ecoleId: ecoleIdStr,
        roles: Role.PARENT,
      })
      .select(
        'email prenom nom mustChangePassword passwordHash +dossierCreationParentId',
      )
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

      if (
        !parent.mustChangePassword ||
        parent.dossierCreationParentId !== String(dossier._id) ||
        !destinataire.motDePasseTemporaire ||
        !(await compare(destinataire.motDePasseTemporaire, parent.passwordHash))
      ) {
        echecs.push({
          email: adresse,
          motif: 'Aucun premier accès à transmettre pour ce dossier.',
        });
        continue;
      }
      parEmail.delete(adresse);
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
      inscrit: d.statut === 'INSCRIT',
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
    const attendu = await this.finances.montantAttendu(dossier);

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
        premierVersement: dossier.financier?.premierVersement
          ? {
              montant: dossier.financier.premierVersement.montant,
              moyen: dossier.financier.premierVersement.moyen,
              reference: dossier.financier.premierVersement.reference,
              recuLe: dossier.financier.premierVersement.recuLe,
              justificatifIndex:
                dossier.financier.premierVersement.justificatifIndex,
            }
          : null,
        justificatifs: (dossier.justificatifsVersement ?? []).map(
          ({ deposeLe, motifRefus }) => ({
            deposeLe,
            motifRefus: motifRefus ?? null,
          }),
        ),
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
      inscrit: dossier.statut === 'INSCRIT',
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
      .lean()
      .exec();

    if (!dossier) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }

    await this.rattacherFamille(dossier, userIdStr, acteur);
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
    const dossier = await this.chargerPourFamille(userId, dossierId);
    if (['INSCRIT', 'REFUSE', 'ANNULE'].includes(dossier.statut))
      throw new BadRequestException(
        'Ce dossier est fermé aux dépôts de preuves de paiement.',
      );
    assertFichierValide(fichier);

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

    const ajout = await this.dossierModel
      .updateOne(
        {
          _id: dossier._id,
          ecoleId: dossier.ecoleId,
          comptesFamille: new Types.ObjectId(userId),
          statut: { $nin: ['INSCRIT', 'REFUSE', 'ANNULE'] },
          'financier.premierVersement': null,
          'justificatifsVersement.4': { $exists: false },
        },
        { $push: { justificatifsVersement: justificatif } },
      )
      .exec();
    if (!ajout.matchedCount) {
      await this.upload.deletePhoto(cheminObjet);
      throw new ConflictException(
        'Ce dossier ne peut plus recevoir de preuve. Actualisez le suivi.',
      );
    }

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

    // Les pastilles doivent compter le même type de demande que la liste.
    // Un filtre de statut laisse visibles les autres statuts de ce périmètre.
    const items = await this.dossierModel
      .find(query)
      .select(CHAMPS_RESUME_DOSSIER)
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    const compteurs: Record<string, number> = {};
    if (filtres.statut) {
      const parStatut = await this.dossierModel
        .aggregate<{ _id: StatutDossier; count: number }>([
          {
            $match: {
              ecoleId,
              ...(filtres.anneeScol ? { anneeScol: filtres.anneeScol } : {}),
              ...(filtres.typeDemande ? { typeDemande: filtres.typeDemande } : {}),
            },
          },
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ])
        .exec();
      for (const s of parStatut) compteurs[s._id] = s.count;
    } else {
      for (const { statut } of items) {
        compteurs[statut] = (compteurs[statut] ?? 0) + 1;
      }
    }

    const resumes = items.map(
      ({ justificatifsVersement, financier, ...item }) => ({
        ...item,
        versementConfirme: (financier?.premierVersement?.montant ?? 0) > 0,
        preuveEnAttente:
          !financier?.premierVersement &&
          !!justificatifsVersement?.some((p) => !p.motifRefus),
      }),
    );
    return { total: resumes.length, compteurs, items: resumes };
  }

  /** Détail complet, déchiffré pour instruction. */
  async detail(ecoleIdStr: string, id: string) {
    const dossier = await this.chargerPourEcole(ecoleIdStr, id);
    const clair = dechiffrerDossier(
      dossier as unknown as Record<string, unknown>,
      this.crypto,
    );
    const [{ montant: attendu, grillePubliee }, contexte] = await Promise.all([
      this.finances.tarifDossier(dossier),
      dossier.statut === 'ACCEPTE_SOUS_RESERVE_PAIEMENT'
        ? contexteScolaire(this.schoolModel, ecoleIdStr)
        : null,
    ]);
    return {
      ...clair,
      justificatifsVersement: (dossier.justificatifsVersement ?? []).map(
        ({ cheminObjet: _cheminObjet, ...preuve }) => preuve,
      ),
      grillePubliee,
      anneeScolaireActive: contexte?.active,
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

    if (await this.finances.dossierAPaiementInscription(dossier)) {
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
    if (brut.statut === 'INSCRIT') {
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
        userId:
          brut.responsables.find(
            (p) =>
              p.type === r.type &&
              ((p.prenom === r.prenom.trim() && p.nom === r.nom.trim()) ||
                (!!r.email?.trim() &&
                  (p.prenom === r.prenom.trim() || p.nom === r.nom.trim()) &&
                  this.crypto
                    .decryptIfPresent(p.email)
                    ?.trim()
                    .toLowerCase() === r.email.trim().toLowerCase())),
          )?.userId ?? null,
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

    const correction = await this.dossierModel
      .updateOne(
        {
          _id: brut._id,
          statut: brut.statut,
          updatedAt: brut.updatedAt,
        },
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

    if (correction.matchedCount !== 1)
      throw new ConflictException('Le dossier a changé. Rechargez la page.');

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

    if (!transitionAutorisee(de, vers)) {
      throw new BadRequestException(
        `Transition interdite : un dossier ${de} ne peut pas passer à ${vers}.`,
      );
    }
    if (vers === 'INSCRIT') {
      throw new BadRequestException(
        "Le passage à INSCRIT s'effectue via l'inscription effective du dossier.",
      );
    }
    if (
      vers === 'ANNULE' &&
      (await this.finances.dossierAPaiementInscription(dossier))
    ) {
      throw new ConflictException(
        "Ce dossier contient un paiement de frais d'inscription. Il ne peut pas être annulé.",
      );
    }

    if (de === 'INSCRIT' && dossier.synchronisationAdmissionRequise) {
      throw new ConflictException(
        'Terminez la synchronisation de l’inscription avant de l’annuler.',
      );
    }
    const session = await this.dossierModel.db.startSession();
    try {
      await session.withTransaction(async () => {
        const eleveProvisoireId =
          vers === 'ACCEPTE_SOUS_RESERVE_PAIEMENT' &&
          !dossier.eleveId &&
          !dossier.eleveReinscriptionId
            ? new Types.ObjectId()
            : null;
        const resultat = await this.dossierModel
          .updateOne(
            {
              _id: dossier._id,
              ecoleId: dossier.ecoleId,
              statut: de,
              updatedAt: dossier.updatedAt,
            },
            {
              $set: {
                statut: vers,
                motifDecision: motif?.trim() || null,
                decideLe: new Date(),
                decidePar: acteur,
                ...(eleveProvisoireId ? { eleveId: eleveProvisoireId } : {}),
              },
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
            { session },
          )
          .exec();
        if (resultat.matchedCount !== 1)
          throw new ConflictException(
            'Le dossier a changé. Rechargez la page.',
          );
        if (de === 'ACCEPTE_SOUS_RESERVE_PAIEMENT')
          await this.finances.retirerFraisProvisoire(dossier, session);
        if (eleveProvisoireId)
          await this.eleveModel.create(
            [
              {
                _id: eleveProvisoireId,
                ecoleId: dossier.ecoleId,
                prenom: dossier.enfant.prenom,
                nom: dossier.enfant.nom,
                dateNaissance: new Date(
                  `${dossier.enfant.dateNaissance}T00:00:00.000Z`,
                ),
                genre: dossier.enfant.genre,
                actif: false,
              },
            ],
            { session },
          );
        if (
          de === 'INSCRIT' &&
          vers === 'ANNULE' &&
          dossier.eleveId &&
          dossier.sectionAffecteeId
        ) {
          await this.eleveModel
            .updateOne(
              {
                _id: dossier.eleveId,
                ecoleId: dossier.ecoleId,
                sectionId: dossier.sectionAffecteeId,
              },
              { $set: { actif: false }, $unset: { sectionId: '' } },
              { session },
            )
            .exec();
        }
      });
    } finally {
      await session.endSession();
    }

    // Quand le dossier est accepté sous réserve de paiement, ouvrir
    // immédiatement la ligne de frais d'inscription pour que le montant
    // dû apparaisse dans /frais (impayés). Un élève provisoire est créé
    // si aucune fiche n'existe encore (première inscription).
    if (vers === 'ACCEPTE_SOUS_RESERVE_PAIEMENT') {
      const accepte = await this.chargerPourEcole(ecoleIdStr, id);
      const fraisOuvert = await this.finances.ouvrirFraisAAcceptation(accepte);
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
      ...dossier.financier,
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

    const maj: Record<string, unknown> = {
      autorisations,
      financier,
      ...(!valider ? { entretien: null } : {}),
    };
    // Le bloc `entretien` atteste que l'entretien a EU LIEU, et c'est lui qui
    // ouvre l'inscription : un brouillon ne doit donc pas le poser.
    if (valider) {
      maj.entretien = {
        faitLe: new Date(),
        faitPar: acteur,
        signataireNom: dto.signataireNom?.trim() || null,
      };
    }

    const resultat = await this.dossierModel
      .updateOne(
        {
          _id: dossier._id,
          statut: dossier.statut,
          updatedAt: dossier.updatedAt,
        },
        { $set: maj },
      )
      .exec();
    if (resultat.matchedCount !== 1)
      throw new ConflictException('Le dossier a changé. Rechargez la page.');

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

  async rentree(ecole: string, annee: string, acteur: string) {
    const contexte = await contexteScolaire(this.schoolModel, ecole);
    verifierAnneeInscription(annee, contexte.active);
    const campagne = await this.campagneModel.findOne({
      ecoleId: new Types.ObjectId(ecole), anneeScol: annee,
    }).select('niveauxOuverts').lean();
    const niveaux = campagne?.niveauxOuverts ?? [];
    const deuxAns = niveaux.some(n => ['CP', 'CP1', 'CP2'].includes(n))
      ? cursusCP(niveaux)
      : contexte.cpEnDeuxAns;
    return effectuerRentree(
      { classes: this.sectionModel, eleves: this.eleveModel, dossiers: this.dossierModel },
      new Types.ObjectId(ecole), annee, contexte.cycles, deuxAns,
      (id, choisir) => this.inscrireDepuisDossier(ecole, id, acteur, undefined, undefined, false, choisir),
    );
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
    choisirClasse?: ChoixClasse,
  ) {
    const brut = await this.chargerPourEcole(ecoleIdStr, id);
    if (
      brut.statut === 'INSCRIT' &&
      brut.synchronisationAdmissionRequise &&
      brut.eleveId &&
      brut.sectionAffecteeId
    ) {
      const classe = await this.sectionModel
        .findOne({ _id: brut.sectionAffecteeId, ecoleId: brut.ecoleId })
        .lean()
        .exec();
      if (!classe)
        throw new NotFoundException('Classe de l’admission introuvable');
      return this.finaliserAdmission(brut, acteur, classe);
    }
    if (!transitionAutorisee(brut.statut, 'INSCRIT')) {
      throw new BadRequestException(
        `Un dossier ${brut.statut} ne peut pas être inscrit. Acceptez-le d'abord.`,
      );
    }

    const { active, cycles } = await contexteScolaire(this.schoolModel, ecoleIdStr);
    verifierAnneeInscription(brut.anneeScol, active);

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

    const reponsesAbsentes = DossiersService.reponsesManquantes(
      (brut.autorisations ?? {}) as unknown as Record<string, unknown>,
      {
        modePaiement: brut.financier?.modePaiement ?? null,
        engagementAccepte: brut.financier?.engagementAccepte ?? null,
      },
    );
    if (reponsesAbsentes.length) {
      throw new BadRequestException({
        code: 'ENTRETIEN_REQUIS',
        message:
          'Les réponses de l’entretien ont changé ou sont incomplètes. Validez de nouveau l’entretien.',
      });
    }

    const niveauRetenu = niveauCorrige?.trim() || brut.niveauDemande;
    if (!niveauDansCycles(cycles as readonly CycleScolaire[], niveauRetenu))
      throw new BadRequestException('Ce niveau n’est pas ouvert dans cet établissement.');
    const categorieRetenue = categorieDuNiveau(
      niveauRetenu as Parameters<typeof categorieDuNiveau>[0],
    );
    await this.finances.assertConfigurationFinanciere(brut, niveauRetenu);
    // Régénération idempotente et contrôle du référentiel au niveau décidé.
    await this.pieces.synchroniserPieces({
      ...brut,
      categorie: categorieRetenue,
      eleveId: brut.eleveId ?? brut.eleveReinscriptionId,
    });
    // Le contrôle de complétude vérifie également les pièces attendues absentes.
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

    const section = await this.resoudreSection(
      ecoleId,
      brut.anneeScol,
      niveauRetenu,
      choisirClasse ? await choisirClasse(niveauVersSection(niveauRetenu)) : sectionIdExplicite,
      brut.eleveId ?? brut.eleveReinscriptionId,
    );

    const patch = construireElevePatch(dossier as never, section._id);
    if (Array.isArray(patch.responsablesLegaux)) {
      patch.responsablesLegaux = patch.responsablesLegaux.map(
        (responsable: Record<string, unknown>) => ({
          ...responsable,
          situationFamiliale: this.crypto.encryptIfPresent(
            responsable.situationFamiliale as string | null,
          ),
        }),
      );
    }
    const autorisations = dossier.autorisations as Record<
      string,
      unknown
    > | null;

    const motifNiveau =
      niveauRetenu === brut.niveauDemande
        ? null
        : `Niveau corrigé : ${brut.niveauDemande} → ${niveauRetenu}`;
    const motifDerogation = complet
      ? null
      : `Dérogation : inscrit malgré ${manquantes.length} pièce(s) manquante(s) — ${manquantes.join(', ')}`;
    const motifInscription =
      [motifNiveau, motifDerogation].filter(Boolean).join(' · ') || null;
    const eleveId =
      brut.eleveId ?? brut.eleveReinscriptionId ?? new Types.ObjectId();
    const session = await this.eleveModel.db.startSession();
    try {
      await session.withTransaction(async () => {
        // Le dossier est verrouillé avant toute autre écriture ; une décision
        // concurrente invalide cette admission au lieu d'être écrasée.
        const admission = await this.dossierModel
          .updateOne(
            {
              _id: brut._id,
              ecoleId,
              statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
              updatedAt: brut.updatedAt,
            },
            {
              $set: {
                statut: 'INSCRIT',
                niveauDemande: niveauRetenu,
                categorie: categorieRetenue,
                eleveId,
                sectionAffecteeId: section._id,
                decideLe: new Date(),
                decidePar: acteur,
                synchronisationAdmissionRequise: true,
              },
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
            { session },
          )
          .exec();
        if (admission.matchedCount !== 1)
          throw new ConflictException(
            'Le dossier a changé ou son inscription a déjà été effectuée. Rechargez la page.',
          );

        const classe = await this.sectionModel
          .findOneAndUpdate(
            {
              _id: section._id,
              ecoleId,
              active: true,
              anneeScol: brut.anneeScol,
              niveau: niveauVersSection(niveauRetenu),
            },
            { $inc: { affectationVersion: 1 } },
            { session, returnDocument: 'after' },
          )
          .lean()
          .exec();
        if (!classe)
          throw new ConflictException('La classe a changé. Rechargez la page.');
        const nombre = await this.eleveModel
          .countDocuments({
            ecoleId,
            sectionId: classe._id,
            actif: true,
            _id: { $ne: eleveId },
          })
          .session(session)
          .exec();
        if (nombre >= classe.capacite)
          throw new BadRequestException(
            `La classe "${classe.nom}" est complète (${classe.capacite} élèves max).`,
          );

        if (brut.eleveId || brut.eleveReinscriptionId) {
          const existe = await this.eleveModel
            .findOne({ _id: eleveId, ecoleId })
            .session(session)
            .lean()
            .exec();
          if (!existe)
            throw new NotFoundException(
              'Élève introuvable dans cet établissement',
            );
          if (Array.isArray(patch.responsablesLegaux)) {
            patch.responsablesLegaux = fusionnerResponsables(
              patch.responsablesLegaux,
              existe.responsablesLegaux ?? [],
            );
          }
          const santePatch = construireSantePatch(autorisations);
          if (santePatch && existe.sante == null) {
            await this.eleveModel
              .updateOne(
                { _id: eleveId, ecoleId },
                { $set: { sante: {} } },
                { session },
              )
              .exec();
          }
          await this.eleveModel
            .updateOne(
              { _id: eleveId, ecoleId },
              { $set: { ...patch, ...(santePatch ?? {}) } },
              { session },
            )
            .exec();
        } else {
          const sante = construireSanteInitiale(autorisations);
          await this.eleveModel.create(
            [{ _id: eleveId, ...patch, ...(sante ? { sante } : {}), ecoleId }],
            { session },
          );
        }
      });
    } finally {
      await session.endSession();
    }

    const admis = {
      ...brut,
      statut: 'INSCRIT' as const,
      eleveId,
      sectionAffecteeId: section._id,
      niveauDemande: niveauRetenu,
      categorie: categorieRetenue,
      synchronisationAdmissionRequise: true,
    };
    return this.finaliserAdmission(admis, acteur, section);
  }

  private async finaliserAdmission(
    brut: Dossier,
    acteur: string,
    section: { _id: Types.ObjectId; nom: string },
  ) {
    const ecoleIdStr = brut.ecoleId.toString();
    const ecoleId = brut.ecoleId;
    const eleveId = brut.eleveId!;
    const niveauRetenu = brut.niveauDemande;
    const dossier = dechiffrerDossier(
      brut as unknown as Record<string, unknown>,
      this.crypto,
    ) as Record<string, unknown>;
    const autorisations = dossier.autorisations as Record<
      string,
      unknown
    > | null;
    const proprietaire = randomUUID();
    const cible = {
      _id: brut._id,
      ecoleId,
      statut: 'INSCRIT' as const,
      synchronisationAdmissionRequise: true,
    };
    const filtreVerrou = { ...cible, proprietaireFinalisation: proprietaire };
    const expiration = () => new Date(Date.now() + 5 * 60_000);
    const verrou = await this.dossierModel
      .findOneAndUpdate(
        {
          ...cible,
          $or: [
            { finalisationVerrouilleeJusqua: null },
            { finalisationVerrouilleeJusqua: { $lt: new Date() } },
          ],
        },
        {
          $set: {
            finalisationVerrouilleeJusqua: expiration(),
            proprietaireFinalisation: proprietaire,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (
      !verrou &&
      !(await this.dossierModel
        .exists({ ...cible, synchronisationAdmissionRequise: false })
        .exec())
    )
      throw new ConflictException(
        'La finalisation de cette inscription est déjà en cours.',
      );
    const avertissements: string[] = [];
    const etapes = verrou?.etapesAdmissionFinalisees ?? [];
    const echouees = new Set<string>();
    let perdu = false;
    const executer = async (
      etape:
        | 'COMPTES_PARENTS'
        | 'COMPTES_FAMILLE'
        | 'FINANCES'
        | 'CONSENTEMENTS'
        | 'PIECES'
        | 'COMPLETUDE'
        | 'NOTIFICATIONS',
      operation: () => Promise<void>,
    ) => {
      if (!verrou || perdu || etapes.includes(etape)) return;
      if (
        etape === 'NOTIFICATIONS' &&
        (echouees.has('COMPTES_PARENTS') || echouees.has('COMPTES_FAMILLE'))
      )
        return;
      if (
        etape === 'COMPLETUDE' &&
        (echouees.has('PIECES') || echouees.has('CONSENTEMENTS'))
      )
        return;
      try {
        await operation();
        const marque = await this.dossierModel
          .updateOne(filtreVerrou, {
            $addToSet: { etapesAdmissionFinalisees: etape },
            $set: {
              finalisationVerrouilleeJusqua: expiration(),
              ...(etape === 'FINANCES'
                ? { 'financier.synchronisationFinanciereRequise': false }
                : {}),
            },
          })
          .exec();
        if (!marque.matchedCount) {
          perdu = true;
          throw new ConflictException(
            'Finalisation reprise par une autre session.',
          );
        }
      } catch (erreur) {
        this.logger.warn(
          `Dossier ${brut.numeroDossier} : finalisation ${etape} à reprendre — ${String(erreur)}`,
        );
        echouees.add(etape);
        avertissements.push(`Traitement à reprendre : ${etape}`);
      }
    };
    // L'accès de la famille s'ouvre ici, pour la même raison que les
    // consentements : `parentIds` relie des comptes à un élève, qui n'existe
    // pas avant cette ligne. Sans cette étape, l'inscription était purement
    // administrative — l'enfant avait une classe, ses parents n'avaient rien.
    let comptesParents: Awaited<
      ReturnType<ComptesParentsService['provisionnerPourEleve']>
    > = [];
    await executer('COMPTES_PARENTS', async () => {
      comptesParents = await this.comptesParents.provisionnerPourEleve({
        dossierId: String(brut._id),
        comptesFamille: verrou?.comptesFamille,
        ecoleId,
        eleveId,
        responsables:
          (dossier.responsables as Array<{
            type?: string;
            userId?: Types.ObjectId;
            prenom?: string | null;
            nom?: string | null;
            telephone?: string | null;
            email?: string | null;
          }>) ?? [],
      });
      if (comptesParents.some((c) => c.aReprendre))
        throw new Error('Certains comptes parents restent à relier.');
    });

    // Un compte suiveur peut avoir un identifiant différent de l’adresse de contact.
    await executer('COMPTES_FAMILLE', async () => {
      const comptesSuiveurs = verrou?.comptesFamille ?? [];
      if (!comptesSuiveurs.length) return;
      const comptes = await this.userModel
        .find({
          _id: { $in: comptesSuiveurs },
          ecoleId: ecoleIdStr,
          roles: Role.PARENT,
        })
        .select('_id')
        .lean()
        .exec();
      const ids = comptes.map((c) => c._id);
      if (ids.length) {
        const liens = await this.eleveModel
          .updateOne(
            { _id: eleveId, ecoleId, parentIdsRevoques: { $nin: ids } },
            { $addToSet: { parentIds: { $each: ids } } },
          )
          .exec();
        if (!liens.matchedCount)
          throw new Error('Les accès famille ont changé.');
      }
      if (ids.length !== comptesSuiveurs.length)
        throw new Error(
          'Un compte famille est absent ou appartient à une autre école.',
        );
    });

    await executer('FINANCES', () =>
      this.finances.synchroniserFinances(brut, eleveId, acteur),
    );

    // Les consentements sont instanciés maintenant, et pas au dépôt : ils
    // sont indexés par élève, or un dossier de première inscription n'a pas
    // d'élève avant cet instant précis.
    // Le registre attend encore le Doliprane sous `medical` : la donnée a
    // changé de place dans le dossier, pas de nature.
    await executer('CONSENTEMENTS', async () => {
      await this.consentements.enregistrerDepuisDossier(
        {
          _id: brut._id,
          ecoleId,
          autorisations: autorisations as Record<string, boolean | null> | null,
          medical: {
            autorisationDoliprane: (autorisations?.autorisationDoliprane ??
              null) as boolean | null,
            seuilTemperatureDoliprane:
              (autorisations?.seuilTemperatureDoliprane ?? null) as
                | number
                | null,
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
    });

    // Les pièces ont été créées au dépôt, quand l'élève n'existait pas : on
    // les lui rattache MAINTENANT. Sans cela sa complétude ne trouve plus
    // aucune pièce obligatoire, tout le domaine PIÈCES sort du dénominateur,
    // et le score bondit à l'inscription pour la seule raison qu'on a cessé
    // de compter ce qui manque.
    await executer('PIECES', async () => {
      await this.pieces.rattacherAEleve(brut._id, eleveId);
    });

    // Le dossier vient d'alimenter la fiche élève : le score de complétude
    // doit refléter cet apport immédiatement, sinon la vue école affiche un
    // dossier « vide » alors qu'il vient d'être rempli.
    await executer('COMPLETUDE', async () => {
      await this.completude.rafraichir(ecoleIdStr, eleveId.toString());
    });

    // Les comptes viennent d'être ouverts : la notification interne a enfin
    // des destinataires. On relit `parentIds` sur l'élève plutôt que de se
    // fier au compte rendu — c'est la source de vérité du cloisonnement.
    //
    // Tout est écrit à ce stade : l'élève existe, il a sa classe, le dossier
    // est INSCRIT. Échouer ici rendrait une erreur sur une inscription
    // pourtant faite, que la direction croirait à refaire.
    await executer('NOTIFICATIONS', async () => {
      const relie = await this.eleveModel
        .findById(eleveId)
        .select('parentIds parentIdsRevoques')
        .lean()
        .exec();
      await this.notificationsFamille.surInscription({
        ecoleId,
        dossierId: brut._id,
        numeroDossier: brut.numeroDossier,
        parentIds: (relie ? linkedParents(relie) : []).map((p) => p.toString()),
        enfant: nomAffichage(
          (dossier.enfant as { prenom?: string; nom?: string }) ?? {},
        ),
        sectionNom: section.nom,
        eleveId: eleveId.toString(),
      });
    });

    try {
      if (verrou && !perdu) {
        const fin = await this.dossierModel
          .updateOne(filtreVerrou, {
            $set: {
              synchronisationAdmissionRequise: avertissements.length > 0,
              ...(echouees.has('FINANCES')
                ? { 'financier.synchronisationFinanciereRequise': true }
                : {}),
              proprietaireFinalisation: null,
              finalisationVerrouilleeJusqua: null,
            },
          })
          .exec();
        if (!fin.matchedCount) throw new ConflictException('Verrou perdu.');
      }
    } catch (erreur) {
      avertissements.push('La confirmation de finalisation reste à reprendre.');
      this.logger.warn(
        `Dossier ${brut.numeroDossier} : finalisation non confirmée — ${String(erreur)}`,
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
      avertissements,
      synchronisationAdmissionRequise: avertissements.length > 0,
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
    return enregistrerCampagne(this.campagneModel, new Types.ObjectId(ecoleIdStr), anneeScol, patch);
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
    const campagne = await this.campagneModel
      .findOne({ ecoleId, ouverte: true })
      .sort(ordreCampagne)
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

  private assertNiveauOuvert(
    campagne: { niveauxOuverts?: string[] },
    niveau: string,
    cpEnDeuxAns = false,
  ) {
    if (!niveauOuvertParCampagne(niveau, campagne.niveauxOuverts, cpEnDeuxAns)) {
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
    eleveIdExclu?: Types.ObjectId | null,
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
      if (section.niveau !== niveauVersSection(niveauDemande)) {
        throw new BadRequestException(
          `La classe "${section.nom}" ne correspond pas au niveau demandé (${niveauDemande}).`,
        );
      }
      await this.assertPlaceDisponible(ecoleId, section, eleveIdExclu);
      return section;
    }

    const niveau = niveauVersSection(niveauDemande);
    const sections = await this.sectionModel
      .find({ ecoleId, anneeScol, niveau, active: true })
      .lean()
      .exec();
    if (sections.length === 0) {
      throw new BadRequestException(
        `Aucune classe active de niveau ${niveauDemande} pour ${anneeScol}. ` +
          `Créez une classe de ce niveau pour ${anneeScol}.`,
      );
    }
    for (const section of sections) {
      const inscrits = await this.eleveModel
        .countDocuments({
          ecoleId,
          sectionId: section._id,
          actif: true,
          ...(eleveIdExclu ? { _id: { $ne: eleveIdExclu } } : {}),
        })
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
    eleveIdExclu?: Types.ObjectId | null,
  ) {
    const inscrits = await this.eleveModel
      .countDocuments({
        ecoleId,
        sectionId: section._id,
        actif: true,
        ...(eleveIdExclu ? { _id: { $ne: eleveIdExclu } } : {}),
      })
      .exec();
    if (inscrits >= section.capacite) {
      throw new BadRequestException(
        `La classe "${section.nom}" est complète (${section.capacite} élèves max).`,
      );
    }
  }

  /**
   * Un parent n'est retenu que s'il porte au moins un élément d'identité :
   * une fiche « père » entièrement vide n'a rien à faire dans la liste des
   * responsables légaux.
   */
  private construireResponsables(dto: DeposerDossierDto) {
    return (['pere', 'mere', 'tuteur'] as const)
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
          adresse: personne?.adresse?.trim() || null,
          situationFamiliale: personne?.situationFamiliale?.trim() || null,
          autoriteParentale: personne?.autoriteParentale ?? true,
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
