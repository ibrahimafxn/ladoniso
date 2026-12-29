import { type CategorieScolarite as CategorieCommune } from '../common/niveaux-scolaires';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { School, SchoolDocument } from '../schools/school.schema';
import { UploadService } from '../upload/upload.service';
import { NotificationsFamilleService } from './notifications-famille.service';
import { CompletudeService } from '../completude/completude.service';
import {
  DossierScolarite,
  DossierScolariteDocument,
  transitionAutorisee,
} from './dossier-scolarite.schema';
import {
  CampagneInscription,
  CampagneInscriptionDocument,
} from './campagne-inscription.schema';
import {
  PieceJustificative,
  PieceJustificativeDocument,
} from './piece-justificative.schema';
import {
  clePiece,
  construirePiecesAttendues,
  referentielDeCampagne,
  type PieceAGenerer,
} from './pieces-referentiel';
import { nomAffichage } from './dossier-eleve.mapper';

/** Taille maximale d'un fichier déposé. */
export const TAILLE_MAX_PIECE_OCTETS = 8 * 1024 * 1024;

/**
 * Formats acceptés. Le HEIC/HEIF est explicitement de la partie : c'est le
 * format par défaut des iPhone, et les familles déposent depuis leur
 * téléphone. Le refuser reviendrait à fermer la porte à une partie d'entre
 * elles sans qu'elles comprennent pourquoi.
 */
export const MIMES_PIECE_ACCEPTES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
];

/** Durée de vie d'une URL signée de consultation. */
const URL_SIGNEE_SECONDES = 300;

interface FichierDepose {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
  size?: number;
}

export function assertFichierValide(fichier: FichierDepose | undefined) {
  if (!fichier?.buffer?.length) {
    throw new BadRequestException('Aucun fichier reçu.');
  }
  if (!MIMES_PIECE_ACCEPTES.includes(fichier.mimetype)) {
    throw new BadRequestException(
      'Format accepté : photo (JPEG, PNG, WebP, HEIC) ou PDF.',
    );
  }
  if (fichier.buffer.length > TAILLE_MAX_PIECE_OCTETS) {
    throw new BadRequestException(
      `Fichier trop volumineux (max ${Math.floor(TAILLE_MAX_PIECE_OCTETS / (1024 * 1024))} Mo).`,
    );
  }
}

/**
 * Vue structurelle d'une pièce, commune au document Mongoose et à son
 * équivalent `lean()`. Sans elle, chaque appelant devait transtyper en
 * `Record<string, unknown>` et perdait tout contrôle de type sur les champs.
 */
interface PieceLisible {
  _id: unknown;
  code: string;
  libelle: string;
  obligatoire: boolean;
  statut: string;
  quantiteAttendue: number;
  motifRefus?: string | null;
  rattacheA?: {
    type?: string | null;
    index?: number | null;
    libelle?: string | null;
  } | null;
  fichiers?: Array<{
    nomOriginal?: string | null;
    mimeType?: string | null;
    tailleOctets?: number | null;
    deposeLe?: Date | null;
  }>;
}

@Injectable()
export class PiecesService {
  private readonly logger = new Logger(PiecesService.name);

  constructor(
    @InjectModel(PieceJustificative.name)
    private pieceModel: Model<PieceJustificativeDocument>,
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(CampagneInscription.name)
    private campagneModel: Model<CampagneInscriptionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    private upload: UploadService,
    /**
     * Optionnelle à dessein : plusieurs suites instancient ce service à la
     * main pour éprouver le référentiel de pièces, sans rien vouloir savoir
     * des courriels. Une dépendance requise les casserait toutes sans rien
     * prouver de plus.
     */
    @Optional()
    private notificationsFamille?: NotificationsFamilleService,
    /**
     * Optionnelle pour la même raison que ci-dessus. Nommée `completudeService`
     * et non `completude` : cette classe expose déjà une méthode `completude()`
     * qui répond à une autre question — la complétude documentaire d'un
     * DOSSIER, là où le service calcule celle d'un ÉLÈVE.
     */
    @Optional()
    private completudeService?: CompletudeService,
  ) {}

  /**
   * Une pièce validée ou refusée déplace le score de complétude — mais
   * seulement une fois l'élève créé : avant l'inscription, les pièces vivent
   * sur le dossier et il n'y a personne à rafraîchir.
   */
  private async rafraichirCompletude(piece: {
    ecoleId: Types.ObjectId;
    eleveId?: Types.ObjectId | null;
  }): Promise<void> {
    if (!piece.eleveId || !this.completudeService) return;
    await this.completudeService.rafraichir(
      piece.ecoleId.toString(),
      piece.eleveId.toString(),
    );
  }

  /**
   * Rattache à l'élève toutes les pièces d'un dossier, au moment de
   * l'inscription.
   *
   * Les pièces sont créées AU DÉPÔT, quand `dossier.eleveId` vaut encore
   * `null` : sans ce rattrapage elles le restaient pour toujours, avec trois
   * conséquences silencieuses et toutes fausses —
   *
   *  1. la complétude de l'élève ne trouvait plus aucune pièce obligatoire,
   *     donc tout le domaine PIÈCES (que des points bloquants) sortait du
   *     dénominateur : le score BONDISSAIT à l'inscription, précisément parce
   *     qu'on cessait de compter ce qui manquait ;
   *  2. valider une pièce après l'inscription ne rafraîchissait plus rien,
   *     `rafraichirCompletude` s'arrêtant sur `eleveId` nul ;
   *  3. le report d'année en année (`chercherReport`) ne retrouvait jamais
   *     l'acte de naissance déjà validé, et le redemandait chaque année.
   *
   * Idempotent : rejouable sans effet de bord.
   */

  /**
   * Supprime définitivement le référentiel documentaire d'un dossier.
   *
   * Les objets MinIO ne sont effacés que s'ils ne sont référencés par AUCUNE
   * autre pièce : une pièce reportée d'une année précédente réutilise le même
   * chemin objet et ne doit donc jamais casser l'archive d'origine.
   */
  /**
   * Supprime définitivement les pièces d'un dossier.
   *
   * Ordre volontaire :
   *  1. calculer les fichiers réellement exclusifs au dossier ;
   *  2. vérifier le droit MinIO DeleteObject ;
   *  3. effacer les objets exclusifs ;
   *  4. seulement ensuite effacer les documents MongoDB des pièces.
   *
   * Une pièce reportée peut partager le même `minioPath` avec une autre année :
   * ce fichier partagé est conservé.
   */
  async supprimerPourDossier(
    ecoleId: Types.ObjectId,
    dossierId: Types.ObjectId,
  ): Promise<{ pieces: number; fichiers: number; fichiersPartages: number }> {
    const pieces = await this.pieceModel
      .find({ ecoleId, dossierId })
      .select('_id fichiers.minioPath')
      .lean()
      .exec();

    const chemins = Array.from(
      new Set(
        pieces.flatMap((piece) =>
          (piece.fichiers ?? [])
            .map((fichier) => fichier.minioPath)
            .filter((chemin): chemin is string => Boolean(chemin)),
        ),
      ),
    );

    const exclusifs: string[] = [];
    let fichiersPartages = 0;

    for (const chemin of chemins) {
      const reutilise = await this.pieceModel.exists({
        dossierId: { $ne: dossierId },
        'fichiers.minioPath': chemin,
      });

      if (reutilise) {
        fichiersPartages += 1;
      } else {
        exclusifs.push(chemin);
      }
    }

    // Le problème "S3Error: Unauthorized" est détecté AVANT la première
    // suppression réelle. Aucun fichier du dossier n'est alors touché.
    if (exclusifs.length > 0) {
      try {
        await this.upload.verifierDroitSuppression();
      } catch (erreur) {
        const code =
          erreur && typeof erreur === 'object' && 'code' in erreur
            ? String((erreur as { code?: unknown }).code ?? '')
            : '';

        this.logger.error(
          `MinIO refuse DeleteObject pour le dossier ${dossierId.toString()} (${code || 'erreur inconnue'})`,
        );

        throw new ServiceUnavailableException({
          code: 'STORAGE_DELETE_UNAUTHORIZED',
          message:
            'MinIO refuse la suppression des documents. Le dossier n’a pas été supprimé. Vérifiez la permission s3:DeleteObject du compte de stockage.',
        });
      }
    }

    let fichiersSupprimes = 0;

    for (const chemin of exclusifs) {
      try {
        await this.upload.deletePhoto(chemin);
        fichiersSupprimes += 1;
      } catch (erreur) {
        const code =
          erreur && typeof erreur === 'object' && 'code' in erreur
            ? String((erreur as { code?: unknown }).code ?? '')
            : '';
        const statusCode =
          erreur && typeof erreur === 'object' && 'statusCode' in erreur
            ? Number((erreur as { statusCode?: unknown }).statusCode)
            : 0;

        // Un objet déjà absent est déjà "supprimé" du point de vue métier.
        if (code === 'NoSuchKey' || code === 'NotFound' || statusCode === 404) {
          this.logger.warn(
            `Objet MinIO déjà absent : ${chemin} (dossier ${dossierId.toString()})`,
          );
          continue;
        }

        this.logger.error(
          `Suppression MinIO interrompue pour ${chemin} (dossier ${dossierId.toString()}, code=${code || 'inconnu'})`,
        );

        throw new ServiceUnavailableException({
          code: 'STORAGE_DELETE_FAILED',
          message:
            'Un document du dossier n’a pas pu être supprimé du stockage. Le dossier est conservé pour éviter une suppression incomplète.',
        });
      }
    }

    const resultat = await this.pieceModel
      .deleteMany({ ecoleId, dossierId })
      .exec();

    return {
      pieces: resultat.deletedCount ?? 0,
      fichiers: fichiersSupprimes,
      fichiersPartages,
    };
  }

  async rattacherAEleve(
    dossierId: Types.ObjectId,
    eleveId: Types.ObjectId,
  ): Promise<number> {
    const resultat = await this.pieceModel
      .updateMany({ dossierId, eleveId: null }, { $set: { eleveId } })
      .exec();
    return resultat.modifiedCount ?? 0;
  }

  /**
   * Réaligne le référentiel de pièces d'un dossier sur son état courant.
   *
   * Depuis que la direction peut corriger un dossier — l'entourage ET la
   * classe demandée — le référentiel figé au dépôt ne dit plus la vérité.
   * Quatre dérives en découlent, et toutes faussent le pourcentage :
   *
   *  - une personne habilitée AJOUTÉE n'a pas de pièce réclamée ;
   *  - une personne RETIRÉE laisse une pièce orpheline, obligatoire et
   *    impossible à fournir : le dossier reste bloqué pour toujours ;
   *  - une personne RENOMMÉE garde l'ancien nom, et la direction ne sait
   *    plus qui relancer ;
   *  - une classe CORRIGÉE ne change pas le caractère obligatoire des
   *    pièces déjà créées. C'est la dérive la plus grave, parce qu'elle est
   *    silencieuse dans les deux sens : un dossier passé de PS à CP paraît
   *    complet alors que le certificat de scolarité et le dossier scolaire
   *    y sont désormais exigés ; un dossier passé de CP à PS reste bloqué
   *    par deux pièces que plus rien ne réclame.
   *
   * Les suppressions ne touchent QUE des pièces encore vides et jamais
   * validées. Supprimer une pièce porteuse d'un fichier détruirait un
   * document déposé par une famille : une liste corrigée ne vaut pas cet
   * effacement, et une pièce en trop se voit, là où un fichier perdu ne se
   * verrait pas.
   */
  async synchroniserPieces(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    anneeScol: string;
    campagneId?: Types.ObjectId | null;
    typeDemande: 'INSCRIPTION' | 'REINSCRIPTION';
    categorie: CategorieCommune;
    eleveId?: Types.ObjectId | null;
    responsables?: Array<{ prenom?: string; nom?: string }>;
    personnesAutorisees?: Array<{ nomComplet: string }>;
  }): Promise<{ ajoutees: number; retirees: number; realignees: number }> {
    const { creees, echecs } = await this.genererPourDossier(dossier);
    if (echecs > 0)
      throw new ServiceUnavailableException(
        'Le référentiel documentaire est incomplet. Réessayez sa synchronisation avant d’inscrire.',
      );

    const attendues = await this.attenduesPour(dossier);
    const parCle = new Map(attendues.map((a) => [clePiece(a), a]));

    const existantes = await this.pieceModel
      .find({ dossierId: dossier._id })
      .select('code rattacheA obligatoire quantiteAttendue statut fichiers')
      .lean()
      .exec();

    const aSupprimer: Types.ObjectId[] = [];
    let realignees = 0;

    for (const piece of existantes) {
      const attendue = parCle.get(clePiece(piece));

      if (!attendue) {
        // Hors référentiel : la personne a été retirée, ou la classe a changé
        // pour une catégorie qui ne réclame plus ce document.
        if (
          piece.statut === 'ATTENDUE' &&
          (piece.fichiers ?? []).length === 0
        ) {
          aSupprimer.push(piece._id);
        }
        continue;
      }

      // Toujours réclamée, mais peut-être plus aux mêmes conditions.
      if (
        piece.obligatoire !== attendue.obligatoire ||
        piece.quantiteAttendue !== attendue.quantiteAttendue
      ) {
        await this.pieceModel
          .updateOne(
            { _id: piece._id },
            {
              $set: {
                obligatoire: attendue.obligatoire,
                quantiteAttendue: attendue.quantiteAttendue,
              },
            },
          )
          .exec();
        realignees += 1;
      }
    }

    if (aSupprimer.length > 0) {
      await this.pieceModel.deleteMany({ _id: { $in: aSupprimer } }).exec();
    }

    // Le libellé de la PIÈCE reste figé — c'est l'archive de ce qui a été
    // réclamé. Celui de la PERSONNE suit, lui, la correction : il ne sert
    // qu'à savoir qui rappeler.
    await Promise.all(
      attendues
        .filter((a) => a.rattacheA.index !== null && a.rattacheA.libelle)
        .map((a) =>
          this.pieceModel
            .updateMany(
              {
                dossierId: dossier._id,
                'rattacheA.type': a.rattacheA.type,
                'rattacheA.index': a.rattacheA.index,
              },
              { $set: { 'rattacheA.libelle': a.rattacheA.libelle } },
            )
            .exec(),
        ),
    );

    return { ajoutees: creees, retirees: aSupprimer.length, realignees };
  }

  // ── Génération du référentiel ────────────────────────────────────────

  /**
   * Crée les pièces attendues d'un dossier fraîchement déposé.
   *
   * Rejouable : l'index unique `(dossierId, code, rattachement)` absorbe les
   * doublons, si bien qu'un second appel ne duplique rien. C'est ce qui
   * permet de régénérer le référentiel après ajout d'une personne habilitée.
   *
   * Ne lève jamais : un incident sur les pièces ne doit pas faire échouer le
   * dépôt du dossier lui-même. Une famille qui a rempli le formulaire en
   * entier ne peut pas être renvoyée à cause du référentiel.
   */
  /**
   * Ce que le référentiel réclame pour CE dossier, dans son état courant.
   *
   * Extrait de `genererPourDossier` parce que la synchronisation en a besoin
   * elle aussi : sans une source unique, les deux auraient fini par répondre
   * différemment à la même question, et la pièce créée d'un côté n'aurait pas
   * été celle réalignée de l'autre.
   */
  private async attenduesPour(dossier: {
    campagneId?: Types.ObjectId | null;
    typeDemande: 'INSCRIPTION' | 'REINSCRIPTION';
    categorie: CategorieCommune;
    responsables?: Array<{ prenom?: string; nom?: string }>;
    personnesAutorisees?: Array<{ nomComplet: string }>;
  }): Promise<PieceAGenerer[]> {
    const campagne = dossier.campagneId
      ? await this.campagneModel
          .findById(dossier.campagneId)
          .select('piecesRequises')
          .lean()
          .exec()
      : null;

    return construirePiecesAttendues({
      typeDemande: dossier.typeDemande,
      categorie: dossier.categorie,
      referentiel: referentielDeCampagne(
        campagne?.piecesRequises,
        dossier.typeDemande,
        dossier.categorie,
      ),
      // Le référentiel nomme chaque pièce d'identité : il lui faut un
      // libellé, pas deux champs.
      responsables: (dossier.responsables ?? []).map((r) => ({
        nomComplet: nomAffichage(r),
      })),
      personnesAutorisees: dossier.personnesAutorisees,
    });
  }

  async genererPourDossier(dossier: {
    _id: Types.ObjectId;
    ecoleId: Types.ObjectId;
    anneeScol: string;
    campagneId?: Types.ObjectId | null;
    typeDemande: 'INSCRIPTION' | 'REINSCRIPTION';
    categorie: CategorieCommune;
    eleveId?: Types.ObjectId | null;
    responsables?: Array<{ prenom?: string; nom?: string }>;
    personnesAutorisees?: Array<{ nomComplet: string }>;
  }): Promise<{ creees: number; echecs: number }> {
    const attendues = await this.attenduesPour(dossier);

    let creees = 0;
    let echecs = 0;
    for (const attendue of attendues) {
      const reportee = await this.chercherReport(dossier, attendue);
      try {
        await this.pieceModel.create({
          ecoleId: dossier.ecoleId,
          dossierId: dossier._id,
          eleveId: dossier.eleveId ?? null,
          anneeScol: dossier.anneeScol,
          code: attendue.code,
          libelle: attendue.libelle,
          obligatoire: attendue.obligatoire,
          quantiteAttendue: attendue.quantiteAttendue,
          rattacheA: attendue.rattacheA,
          reportableAnneeSuivante: attendue.reportableAnneeSuivante,
          ...(reportee
            ? {
                statut: 'REPORTEE',
                fichiers: reportee.fichiers ?? [],
                reporteeDe: reportee._id,
                deposeeLe: reportee.deposeeLe ?? null,
              }
            : { statut: 'ATTENDUE' }),
        });
        creees += 1;
      } catch (erreur) {
        // Doublon (index unique) : la pièce existe déjà, c'est le cas normal
        // d'un appel rejoué, rien à signaler.
        const message = (erreur as Error)?.message ?? '';
        if (message.includes('E11000')) continue;
        // Tout le reste est un vrai incident. On ne fait PAS échouer le
        // dépôt — une famille qui a rempli tout le formulaire ne peut pas
        // être renvoyée à cause du référentiel — mais on le trace, sinon le
        // dossier arrive sans pièces et personne ne sait pourquoi. La route
        // de régénération permet de rattraper.
        echecs += 1;
        this.logger.error(
          `Pièce ${attendue.code} non créée pour le dossier ${dossier._id.toString()} : ${message}`,
        );
      }
    }

    if (echecs > 0) {
      this.logger.warn(
        `${echecs} pièce(s) manquante(s) sur le dossier ${dossier._id.toString()} — ` +
          `relancer POST /pieces/dossier/:id/generer.`,
      );
    }

    return { creees, echecs };
  }

  /**
   * (Re)génère le référentiel d'un dossier existant.
   *
   * Indispensable, et pas seulement pour rattraper un incident : les dossiers
   * antérieurs à cette fonctionnalité — ceux repris par la migration — n'ont
   * aucune pièce, et une personne habilitée ajoutée après coup doit voir sa
   * pièce d'identité réclamée. L'index unique rend l'opération sans risque :
   * ce qui existe déjà n'est pas dupliqué.
   */
  async regenerer(ecoleIdStr: string, dossierId: string) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const dossier = await this.dossierModel
      .findOne({
        _id: this.versObjectId(dossierId, 'Dossier introuvable'),
        ecoleId,
      })
      .lean()
      .exec();
    if (!dossier) throw new NotFoundException('Dossier introuvable');

    const resultat = await this.genererPourDossier({
      _id: dossier._id,
      ecoleId,
      anneeScol: dossier.anneeScol,
      campagneId: dossier.campagneId,
      typeDemande: dossier.typeDemande,
      categorie: dossier.categorie,
      eleveId: dossier.eleveId,
      responsables: dossier.responsables,
      personnesAutorisees: dossier.personnesAutorisees,
    });

    return {
      ...resultat,
      message:
        resultat.creees > 0
          ? `${resultat.creees} pièce(s) ajoutée(s) au dossier ${dossier.numeroDossier}.`
          : `Le dossier ${dossier.numeroDossier} réclamait déjà toutes ses pièces.`,
    };
  }

  /**
   * Cherche la même pièce, validée lors d'une année précédente, pour le même
   * élève. L'extrait d'acte de naissance ne se redemande pas chaque année :
   * c'est un fait d'état civil, pas une pièce périssable.
   */
  private async chercherReport(
    dossier: {
      ecoleId: Types.ObjectId;
      eleveId?: Types.ObjectId | null;
      anneeScol: string;
    },
    attendue: PieceAGenerer,
  ) {
    if (!attendue.reportableAnneeSuivante || !dossier.eleveId) return null;
    return this.pieceModel
      .findOne({
        ecoleId: dossier.ecoleId,
        eleveId: dossier.eleveId,
        code: attendue.code,
        statut: { $in: ['VALIDEE', 'REPORTEE'] },
        anneeScol: { $lt: dossier.anneeScol },
        'rattacheA.type': attendue.rattacheA.type,
        'rattacheA.index': attendue.rattacheA.index,
        ...(attendue.rattacheA.libelle
          ? { 'rattacheA.libelle': attendue.rattacheA.libelle }
          : {}),
      })
      .sort({ anneeScol: -1 })
      .lean()
      .exec();
  }

  // ── Consultation (direction) ─────────────────────────────────────────

  /** Pièces d'un dossier + verdict de complétude. */
  async listerPourDossier(ecoleIdStr: string, dossierId: string) {
    const dossier = await this.chargerDossier(ecoleIdStr, dossierId);
    const pieces = await this.pieceModel
      .find({ ecoleId: dossier.ecoleId, dossierId: dossier._id })
      .sort({ obligatoire: -1, code: 1, 'rattacheA.index': 1 })
      .lean()
      .exec();

    return {
      dossierId: dossier._id.toString(),
      numeroDossier: dossier.numeroDossier,
      statut: dossier.statut,
      ...this.evaluer(pieces),
      pieces: pieces.map((p) => this.resumePiece(p)),
    };
  }

  /**
   * URL de consultation d'un fichier, signée à la volée et de courte durée.
   *
   * L'école est reprise du JWT, jamais de l'URL : c'est ce qui interdit à un
   * utilisateur de l'école B d'obtenir un lien vers la pièce d'une famille
   * de l'école A. Aucune URL n'est persistée.
   */
  async urlFichier(ecoleIdStr: string, pieceId: string, indexFichier: number) {
    const piece = await this.chargerPiece(ecoleIdStr, pieceId);
    const fichier = piece.fichiers?.[indexFichier];
    if (!fichier) throw new NotFoundException('Fichier introuvable');
    return {
      url: await this.upload.getSignedUrl(
        fichier.minioPath,
        URL_SIGNEE_SECONDES,
      ),
      expireDansSecondes: URL_SIGNEE_SECONDES,
      nomOriginal: fichier.nomOriginal ?? null,
    };
  }

  // ── Dépôt ────────────────────────────────────────────────────────────

  /** Dépôt par la direction (pièce apportée au format papier, puis scannée). */
  async deposerParDirection(
    ecoleIdStr: string,
    pieceId: string,
    fichier: FichierDepose,
    acteur: string,
  ) {
    const piece = await this.chargerPiece(ecoleIdStr, pieceId);
    return this.attacherFichier(piece, fichier, acteur);
  }

  /**
   * Dépôt par la famille, sans compte.
   *
   * L'accès repose sur le même couple que le suivi — numéro de dossier +
   * date de naissance de l'enfant — et la pièce doit appartenir à CE
   * dossier. Connaître un identifiant de pièce ne donne donc rien.
   */
  async deposerParParent(
    slug: string,
    pieceId: string,
    identifiants: { numeroDossier?: string; dateNaissance?: string },
    fichier: FichierDepose,
  ) {
    const dossier = await this.chargerDossierPublic(slug, identifiants);
    // Un dossier refusé ou annulé n'attend plus rien : accepter des fichiers
    // laisserait croire à la famille que sa demande est encore vivante.
    if (dossier.statut === 'REFUSE' || dossier.statut === 'ANNULE') {
      throw new BadRequestException(
        "Ce dossier est clos. Rapprochez-vous de l'école.",
      );
    }
    const piece = await this.pieceModel
      .findOne({
        _id: this.versObjectId(pieceId, 'Pièce introuvable'),
        dossierId: dossier._id,
        ecoleId: dossier.ecoleId,
      })
      .exec();
    if (!piece) throw new NotFoundException('Pièce introuvable');
    return this.attacherFichier(piece, fichier, 'portail-public');
  }

  /**
   * Attache un fichier à une pièce.
   *
   * Un dépôt qui suit un refus REMPLACE les fichiers précédents : la famille
   * corrige, elle n'ajoute pas. Sans cela, une photo refusée resterait
   * comptée dans la quantité attendue et la pièce paraîtrait complète alors
   * qu'elle ne l'est pas.
   */
  private async attacherFichier(
    piece: PieceJustificativeDocument,
    fichier: FichierDepose,
    acteur: string,
  ) {
    assertFichierValide(fichier);

    if (piece.statut === 'VALIDEE') {
      throw new BadRequestException(
        'Cette pièce a déjà été validée par l’école.',
      );
    }

    const remplace = piece.statut === 'ATTENDUE' && !!piece.motifRefus;
    const anciens = remplace ? [...piece.fichiers] : [];
    const conserves = remplace ? [] : [...piece.fichiers];

    if (conserves.length >= piece.quantiteAttendue) {
      throw new BadRequestException(
        `Cette pièce n'attend que ${piece.quantiteAttendue} fichier(s). Supprimez-en un avant d'en ajouter.`,
      );
    }

    const chemin = this.cheminObjet(piece, fichier, conserves.length);
    await this.upload.uploadFile(chemin, fichier.buffer, fichier.mimetype);

    piece.fichiers = [
      ...conserves,
      {
        minioPath: chemin,
        nomOriginal: fichier.originalname?.slice(0, 200) ?? null,
        mimeType: fichier.mimetype,
        tailleOctets: fichier.size ?? fichier.buffer.length,
        deposeLe: new Date(),
      },
    ];
    piece.deposeeLe = new Date();
    piece.motifRefus = null;
    piece.refuseeLe = null;
    piece.statut =
      piece.fichiers.length >= piece.quantiteAttendue ? 'DEPOSEE' : 'ATTENDUE';
    await piece.save();

    // Le nettoyage du stockage vient APRÈS l'enregistrement : perdre un
    // objet orphelin est sans conséquence, perdre le dépôt d'une famille
    // parce que MinIO a hoqueté ne l'est pas.
    //
    // On ne supprime QUE les objets déposés sur ce dossier-ci. Une pièce
    // reportée pointe vers le fichier d'une année précédente, qui appartient
    // encore au dossier de cette année-là : le refuser puis en redéposer un
    // aurait effacé l'original.
    const prefixeDuDossier = this.prefixeDossier(piece);
    for (const ancien of anciens) {
      if (!ancien.minioPath?.startsWith(prefixeDuDossier)) continue;
      try {
        await this.upload.deletePhoto(ancien.minioPath);
      } catch {
        // Objet orphelin : sans effet fonctionnel.
      }
    }

    return {
      message:
        piece.statut === 'DEPOSEE'
          ? `${piece.libelle} : bien reçue, en attente de vérification par l'école.`
          : `${piece.libelle} : ${piece.fichiers.length}/${piece.quantiteAttendue} déposé(s).`,
      piece: this.resumePiece(piece.toObject()),
      deposePar: acteur,
    };
  }

  // ── Instruction ──────────────────────────────────────────────────────

  /** Valide une pièce. Peut débloquer un dossier en PIECES_MANQUANTES. */
  async valider(ecoleIdStr: string, pieceId: string, acteur: string) {
    const piece = await this.chargerPiece(ecoleIdStr, pieceId);
    if (piece.fichiers.length === 0) {
      throw new BadRequestException(
        'Aucun fichier déposé : cette pièce ne peut pas être validée.',
      );
    }
    piece.statut = 'VALIDEE';
    piece.valideeLe = new Date();
    piece.valideePar = acteur;
    piece.motifRefus = null;
    piece.refuseeLe = null;
    await piece.save();

    const completude = await this.resynchroniserDossier(piece.dossierId);
    await this.rafraichirCompletude(piece);
    return {
      message: `${piece.libelle} validée.`,
      piece: this.resumePiece(piece.toObject()),
      ...completude,
    };
  }

  /**
   * Refuse une pièce AVEC motif.
   *
   * Le motif est obligatoire : « refusée » sans raison n'est pas
   * exploitable par une famille, qui redéposera le même document.
   */
  async refuser(
    ecoleIdStr: string,
    pieceId: string,
    motif: string,
    acteur: string,
  ) {
    const nettoye = motif?.trim();
    if (!nettoye) {
      throw new BadRequestException(
        'Un motif est requis pour refuser une pièce : la famille doit savoir quoi corriger.',
      );
    }
    const piece = await this.chargerPiece(ecoleIdStr, pieceId);
    // Le refus RENVOIE la pièce à l'état attendu : c'est une demande de
    // correction, pas un état terminal.
    piece.statut = 'ATTENDUE';
    piece.motifRefus = nettoye;
    piece.refuseeLe = new Date();
    piece.valideeLe = null;
    piece.valideePar = acteur;
    await piece.save();

    const completude = await this.resynchroniserDossier(piece.dossierId);
    await this.rafraichirCompletude(piece);
    return {
      message: `${piece.libelle} refusée : ${nettoye}`,
      piece: this.resumePiece(piece.toObject()),
      ...completude,
    };
  }

  /**
   * Aligne l'état du dossier sur la complétude de ses pièces.
   *
   * C'est le seul endroit qui décide, pour que les deux sens restent
   * cohérents : une pièce obligatoire qui manque fait basculer le dossier en
   * PIECES_MANQUANTES, et la dernière validation l'en fait ressortir. Les
   * transitions passent par la même table que les décisions humaines — un
   * dossier REFUSE ou INSCRIT ne bouge donc pas.
   */
  private async resynchroniserDossier(dossierId: Types.ObjectId) {
    const dossier = await this.dossierModel.findById(dossierId).exec();
    if (!dossier) return { complet: false, manquantes: [] as string[] };

    const pieces = await this.pieceModel
      .find({ dossierId })
      .select('libelle obligatoire statut rattacheA')
      .lean()
      .exec();
    const evaluation = this.evaluer(pieces);

    const cible = evaluation.complet ? 'EN_INSTRUCTION' : 'PIECES_MANQUANTES';
    const doitBouger = evaluation.complet
      ? dossier.statut === 'PIECES_MANQUANTES'
      : dossier.statut === 'SOUMIS' || dossier.statut === 'EN_INSTRUCTION';

    if (doitBouger && transitionAutorisee(dossier.statut, cible)) {
      const resultat = await this.dossierModel
        .updateOne(
          { _id: dossier._id, statut: dossier.statut },
          {
            $set: { statut: cible },
            $push: {
              historique: {
                de: dossier.statut,
                vers: cible,
                par: 'système (complétude des pièces)',
                motif: evaluation.complet
                  ? null
                  : `Pièces manquantes : ${evaluation.manquantes.join(', ')}`,
                le: new Date(),
              },
            },
          },
        )
        .exec();
      if (resultat.matchedCount !== 1)
        return {
          ...evaluation,
          statutDossier: (await this.dossierModel.findById(dossierId).exec())
            ?.statut,
        };
      dossier.statut = cible;

      // C'est ICI que la bascule se produit vraiment : la direction refuse ou
      // valide une pièce, et l'état suit. Ne notifier que depuis
      // `changerStatut` aurait laissé muet le chemin le plus fréquent.
      if (cible === 'PIECES_MANQUANTES') {
        await this.notificationsFamille?.surTransition(
          dossier._id,
          'PIECES_MANQUANTES',
          evaluation.manquantes,
        );
      }
    }

    return { ...evaluation, statutDossier: dossier.statut };
  }

  // ── Complétude et relances ───────────────────────────────────────────

  /**
   * Liste de relance : par enfant, ce qui manque et depuis combien de temps.
   * L'ancienneté est ce qui hiérarchise le travail — une demande de trois
   * semaines passe avant celle d'hier.
   */
  async listeRelance(ecoleIdStr: string, anneeScol?: string) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const dossiers = await this.dossierModel
      .find({
        ecoleId,
        ...(anneeScol ? { anneeScol } : {}),
        statut: { $in: ['SOUMIS', 'EN_INSTRUCTION', 'PIECES_MANQUANTES'] },
      })
      .select(
        'numeroDossier enfant.prenom enfant.nom niveauDemande typeDemande statut anneeScol createdAt derniereRelanceLe nombreRelances',
      )
      .lean()
      .exec();

    if (dossiers.length === 0) return { total: 0, items: [] };

    // Une seule requête pour toutes les pièces : l'écran doit tenir sur
    // 500 dossiers, pas déclencher 500 allers-retours.
    const pieces = await this.pieceModel
      .find({ ecoleId, dossierId: { $in: dossiers.map((d) => d._id) } })
      .select('dossierId libelle obligatoire statut rattacheA')
      .lean()
      .exec();

    const parDossier = new Map<string, typeof pieces>();
    for (const piece of pieces) {
      const cle = piece.dossierId.toString();
      const liste = parDossier.get(cle) ?? [];
      liste.push(piece);
      parDossier.set(cle, liste);
    }

    const maintenant = Date.now();
    const items = dossiers
      .map((dossier) => {
        const evaluation = this.evaluer(
          parDossier.get(dossier._id.toString()) ?? [],
        );
        return {
          dossierId: dossier._id.toString(),
          numeroDossier: dossier.numeroDossier,
          enfant: dossier.enfant ? nomAffichage(dossier.enfant) : null,
          niveauDemande: dossier.niveauDemande,
          typeDemande: dossier.typeDemande,
          statut: dossier.statut,
          anneeScol: dossier.anneeScol,
          ancienneteJours: dossier.createdAt
            ? Math.floor(
                (maintenant - new Date(dossier.createdAt).getTime()) /
                  86_400_000,
              )
            : 0,
          derniereRelanceLe: dossier.derniereRelanceLe ?? null,
          nombreRelances: dossier.nombreRelances ?? 0,
          ...evaluation,
        };
      })
      .filter((item) => !item.complet)
      .sort((a, b) => b.ancienneteJours - a.ancienneteJours);

    return { total: items.length, items };
  }

  /**
   * Enregistre une relance groupée.
   *
   * L'envoi effectif (SMS / e-mail) reste à brancher — même dépendance que
   * la notification de décision. On trace ici QUI a été relancé et QUAND,
   * pour ne pas relancer trois fois la même famille dans la journée, et on
   * retourne le contenu à envoyer.
   */
  async marquerRelance(ecoleIdStr: string, dossierIds: string[]) {
    const ecoleId = new Types.ObjectId(ecoleIdStr);
    const ids = (dossierIds ?? [])
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (ids.length === 0) {
      throw new BadRequestException('Aucun dossier à relancer.');
    }

    const maintenant = new Date();
    const resultat = await this.dossierModel
      .updateMany(
        { ecoleId, _id: { $in: ids } },
        {
          $set: { derniereRelanceLe: maintenant },
          $inc: { nombreRelances: 1 },
        },
      )
      .exec();

    return {
      relances: resultat.modifiedCount,
      le: maintenant,
      message: `${resultat.modifiedCount} dossier(s) marqué(s) comme relancé(s). L'envoi automatique aux familles n'est pas encore branché.`,
    };
  }

  /**
   * Pièces manquantes pour la famille, depuis l'écran de suivi public.
   * Aucune donnée sensible : des libellés et des états, rien d'autre.
   */
  async manquantesPourFamille(dossierId: Types.ObjectId) {
    const pieces = await this.pieceModel
      .find({ dossierId })
      .select(
        'code libelle obligatoire statut motifRefus quantiteAttendue fichiers rattacheA',
      )
      .sort({ obligatoire: -1, code: 1 })
      .lean()
      .exec();

    return pieces.map((piece) => ({
      // L'identifiant est nécessaire au dépôt depuis l'écran de suivi. Il ne
      // s'obtient qu'avec le couple numéro + date de naissance, et la route
      // de dépôt revérifie ce couple ET l'appartenance au dossier.
      id: String(piece._id),
      // Code du référentiel : permet au formulaire de viser une pièce
      // précise (l'acte de naissance) sans dépendre de son libellé.
      code: piece.code,
      libelle: this.libelleAffiche(piece),
      obligatoire: piece.obligatoire,
      statut: piece.statut,
      motifRefus: piece.motifRefus ?? null,
      deposes: piece.fichiers?.length ?? 0,
      attendus: piece.quantiteAttendue,
    }));
  }

  /**
   * Complétude d'un dossier, lue à la demande.
   *
   * Distincte de `resynchroniserDossier`, qui CHANGE l'état : ici on se
   * contente de constater. C'est ce dont l'inscription a besoin — elle doit
   * savoir ce qui manque sans déplacer un dossier que la direction est en
   * train d'instruire.
   *
   * Un dossier sans aucune pièce est réputé complet : ce sont les dossiers
   * antérieurs au suivi documentaire, et les bloquer reviendrait à les rendre
   * ininscriptibles.
   */
  async completude(
    dossierId: Types.ObjectId,
  ): Promise<{ complet: boolean; manquantes: string[] }> {
    const pieces = await this.pieceModel
      .find({ dossierId })
      .select('libelle obligatoire statut rattacheA')
      .lean()
      .exec();
    const { complet, manquantes } = this.evaluer(pieces);
    return { complet, manquantes };
  }

  // ── Internes ─────────────────────────────────────────────────────────

  /** Verdict de complétude : seules les pièces OBLIGATOIRES le déterminent. */
  private evaluer(
    pieces: Array<{
      libelle: string;
      obligatoire: boolean;
      statut: string;
      rattacheA?: { libelle?: string | null } | null;
    }>,
  ) {
    const manquantes = pieces
      .filter(
        (p) =>
          p.obligatoire && p.statut !== 'VALIDEE' && p.statut !== 'REPORTEE',
      )
      .map((p) => this.libelleAffiche(p));

    return {
      complet: manquantes.length === 0,
      manquantes,
      totalPieces: pieces.length,
      validees: pieces.filter(
        (p) => p.statut === 'VALIDEE' || p.statut === 'REPORTEE',
      ).length,
    };
  }

  /** « Pièce d'identité du parent — Awa Traoré » : la direction sait qui relancer. */
  private libelleAffiche(piece: {
    libelle: string;
    rattacheA?: { libelle?: string | null } | null;
  }): string {
    const nom = piece.rattacheA?.libelle;
    return nom ? `${piece.libelle} — ${nom}` : piece.libelle;
  }

  private resumePiece(piece: PieceLisible) {
    const fichiers = piece.fichiers ?? [];
    return {
      id: String(piece._id),
      code: piece.code,
      libelle: this.libelleAffiche(piece),
      obligatoire: piece.obligatoire,
      statut: piece.statut,
      quantiteAttendue: piece.quantiteAttendue,
      // Jamais le chemin de stockage : il n'a de sens que côté serveur et
      // sa divulgation invite à deviner ceux des autres dossiers.
      fichiers: fichiers.map((f, index) => ({
        index,
        nomOriginal: f.nomOriginal ?? null,
        mimeType: f.mimeType ?? null,
        tailleOctets: f.tailleOctets ?? null,
        deposeLe: f.deposeLe ?? null,
      })),
      motifRefus: piece.motifRefus ?? null,
      rattacheA: piece.rattacheA ?? null,
      reportee: piece.statut === 'REPORTEE',
    };
  }

  /**
   * Chemin d'objet. L'école préfixe TOUT : un chemin ne se devine pas d'un
   * dossier à l'autre, et une politique de bucket par école reste possible.
   */
  private cheminObjet(
    piece: PieceJustificativeDocument,
    fichier: FichierDepose,
    rang: number,
  ): string {
    const extension =
      fichier.mimetype.split('/')[1]?.replace('+xml', '') ?? 'bin';
    const suffixe =
      piece.rattacheA?.index === null || piece.rattacheA?.index === undefined
        ? ''
        : `-${piece.rattacheA.index}`;
    return `${this.prefixeDossier(piece)}${piece.code}${suffixe}-${rang}-${Date.now()}.${extension}`;
  }

  /** Préfixe d'objet propre à un dossier — sert aussi à borner les suppressions. */
  private prefixeDossier(piece: {
    ecoleId: Types.ObjectId;
    dossierId: Types.ObjectId;
  }): string {
    return `${piece.ecoleId.toString()}/dossiers/${piece.dossierId.toString()}/`;
  }

  private versObjectId(id: string, message: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException(message);
    return new Types.ObjectId(id);
  }

  private async chargerPiece(ecoleIdStr: string, pieceId: string) {
    const piece = await this.pieceModel
      .findOne({
        _id: this.versObjectId(pieceId, 'Pièce introuvable'),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .exec();
    if (!piece) throw new NotFoundException('Pièce introuvable');
    return piece;
  }

  private async chargerDossier(ecoleIdStr: string, dossierId: string) {
    const dossier = await this.dossierModel
      .findOne({
        _id: this.versObjectId(dossierId, 'Dossier introuvable'),
        ecoleId: new Types.ObjectId(ecoleIdStr),
      })
      .select('numeroDossier statut ecoleId anneeScol')
      .lean()
      .exec();
    if (!dossier) throw new NotFoundException('Dossier introuvable');
    return dossier;
  }

  private async chargerDossierPublic(
    slug: string,
    identifiants: { numeroDossier?: string; dateNaissance?: string },
  ) {
    const numero = identifiants.numeroDossier?.trim().toUpperCase();
    const naissance = identifiants.dateNaissance?.trim();
    if (!numero || !naissance) {
      throw new BadRequestException(
        'Le numéro de dossier et la date de naissance de l’enfant sont requis.',
      );
    }
    const school = await this.schoolModel
      .findOne({ slug: slug.toLowerCase() })
      .select('_id')
      .lean()
      .exec();
    if (!school) throw new NotFoundException('École introuvable');

    const dossier = await this.dossierModel
      .findOne({
        ecoleId: new Types.ObjectId(school._id.toString()),
        numeroDossier: numero,
        'enfant.dateNaissance': naissance,
      })
      .select('_id ecoleId numeroDossier statut')
      .lean()
      .exec();
    if (!dossier) {
      throw new NotFoundException(
        'Aucun dossier ne correspond à ce numéro et à cette date de naissance.',
      );
    }
    return dossier;
  }
}
