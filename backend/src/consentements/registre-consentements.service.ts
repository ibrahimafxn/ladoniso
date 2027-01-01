import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { UploadService } from '../upload/upload.service';
import {
  Consentement,
  ConsentementDocument,
  LIBELLES_CONSENTEMENT,
  TYPES_CONSENTEMENT,
  consentementActif,
  statutConsentement,
  type ActionConsentement,
  type TypeConsentement,
} from './consentement.schema';
import {
  CodeDocumentEcole,
  DocumentEcole,
  DocumentEcoleDocument,
  LIBELLES_DOCUMENT_ECOLE,
} from './document-ecole.schema';

/** Seuil de fièvre par défaut, repris du dossier papier. */
export const SEUIL_TEMPERATURE_DOLIPRANE_DEFAUT = 38.5;

/**
 * Document opposable rattaché à chaque type de consentement. Un
 * consentement au règlement intérieur DOIT dire quelle version a été
 * acceptée ; les autres n'ont pas de document dédié.
 */
const DOCUMENT_PAR_TYPE: Partial<Record<TypeConsentement, CodeDocumentEcole>> =
  {
    REGLEMENT_INTERIEUR: 'REGLEMENT_INTERIEUR',
  };

export interface EnregistrerConsentementParams {
  ecoleId: string | Types.ObjectId;
  eleveId: string | Types.ObjectId;
  type: TypeConsentement;
  accord: boolean;
  par: string;
  dossierId?: Types.ObjectId | null;
  signataireResponsableId?: string | Types.ObjectId | null;
  signataireNom?: string | null;
  preuve?: string | null;
  motif?: string | null;
  parametres?: Record<string, unknown> | null;
  /** Forcée par l'appelant, sinon reprise de la version en vigueur. */
  documentVersion?: string | null;
}

/**
 * Registre des consentements — source de vérité.
 *
 * `Eleve.consentementImage` n'est plus qu'une PROJECTION du consentement
 * `DROIT_IMAGE`, entretenue ici (même principe que la projection du
 * calendrier scolaire vers les événements, ADR-013). Une dizaine de lectures
 * existantes en dépendent — pilotage national, tableau d'administration,
 * export RGPD, purge, dépôt de photo — et les réécrire toutes aurait élargi
 * la surface de régression bien au-delà de cette story.
 */
@Injectable()
export class RegistreConsentementsService {
  constructor(
    @InjectModel(Consentement.name)
    private consentementModel: Model<ConsentementDocument>,
    @InjectModel(DocumentEcole.name)
    private documentModel: Model<DocumentEcoleDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private upload: UploadService,
  ) {}

  // ── Écriture ─────────────────────────────────────────────────────────

  /**
   * Enregistre un accord ou un refus.
   *
   * Un ré-octroi après retrait ne réécrit pas l'historique : il empile un
   * événement de plus. C'est la seule façon de répondre à « ce parent
   * a-t-il consenti, et depuis quand ? » des mois plus tard.
   */
  async enregistrer(params: EnregistrerConsentementParams) {
    const ecoleId = this.objectId(params.ecoleId, 'École introuvable');
    const eleveId = this.objectId(params.eleveId, 'Élève introuvable');
    await this.assertEleveDeLEcole(eleveId, ecoleId);

    const documentCode = DOCUMENT_PAR_TYPE[params.type] ?? null;
    // La version est COPIÉE maintenant : une publication ultérieure d'un
    // nouveau règlement ne doit pas modifier rétroactivement cet accord.
    const documentVersion =
      params.documentVersion ??
      (documentCode
        ? await this.versionEnVigueur(ecoleId, documentCode)
        : null);

    const action: ActionConsentement = params.accord ? 'ACCORD' : 'REFUS';
    const maintenant = new Date();
    const evenement = {
      action,
      le: maintenant,
      par: params.par,
      documentVersion,
      motif: params.motif?.trim() || null,
      preuve: params.preuve ?? null,
    };

    const consentement = await this.consentementModel
      .findOneAndUpdate(
        { ecoleId, eleveId, type: params.type },
        {
          $set: {
            accord: params.accord,
            dateSignature: maintenant,
            documentCode,
            documentVersion,
            signataireResponsableId: params.signataireResponsableId
              ? this.objectId(params.signataireResponsableId, 'Signataire')
              : null,
            signataireNom: params.signataireNom ?? null,
            preuve: params.preuve ?? null,
            // Un nouvel accord annule le retrait précédent : c'est un état
            // courant, l'historique garde la trace du retrait.
            dateRetrait: null,
            motifRetrait: null,
            ...(params.parametres !== undefined
              ? { parametres: params.parametres }
              : {}),
            dossierId: params.dossierId ?? null,
          },
          $push: { historique: evenement },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      .exec();

    const message = await this.projeterSurEleve(ecoleId, eleveId, params.type, consentement);
    return { ...this.resumer(consentement), ...(message ? { message } : {}) };
  }

  /**
   * Retire un consentement actif.
   *
   * Le retrait du droit à l'image supprime la photo IMMÉDIATEMENT : un
   * retrait qui laisserait la photo en place ne serait pas un retrait.
   */
  async retirer(
    ecoleIdStr: string | Types.ObjectId,
    eleveIdStr: string | Types.ObjectId,
    type: TypeConsentement,
    options: { motif?: string; par: string },
  ) {
    const ecoleId = this.objectId(ecoleIdStr, 'École introuvable');
    const eleveId = this.objectId(eleveIdStr, 'Élève introuvable');

    const consentement = await this.consentementModel
      .findOne({ ecoleId, eleveId, type })
      .exec();
    if (!consentementActif(consentement)) {
      throw new BadRequestException(
        `Aucun consentement actif à retirer pour « ${LIBELLES_CONSENTEMENT[type]} ».`,
      );
    }

    const maintenant = new Date();
    consentement!.dateRetrait = maintenant;
    consentement!.motifRetrait = options.motif?.trim() || null;
    consentement!.historique.push({
      action: 'RETRAIT',
      le: maintenant,
      par: options.par,
      documentVersion: consentement!.documentVersion,
      motif: options.motif?.trim() || null,
      preuve: null,
    });
    await consentement!.save();

    const photo = await this.projeterSurEleve(ecoleId, eleveId, type, consentement!);
    return {
      message: [`« ${LIBELLES_CONSENTEMENT[type]} » retiré.`, photo].filter(Boolean).join(' '),
      ...this.resumer(consentement!),
    };
  }

  /**
   * Instancie les consentements déclarés dans un dossier d'inscription.
   *
   * Une autorisation laissée VIDE ne produit aucun consentement : prêter au
   * parent un refus qu'il n'a pas formulé serait aussi faux que lui prêter
   * un accord.
   */
  async enregistrerDepuisDossier(
    dossier: {
      _id?: Types.ObjectId;
      ecoleId: Types.ObjectId;
      autorisations?: Record<string, boolean | null> | null;
      medical?: {
        autorisationDoliprane?: boolean | null;
        seuilTemperatureDoliprane?: number | null;
      } | null;
      responsables?: Array<{ nomComplet?: string }>;
      /** Signataire constaté à l'entretien, prioritaire s'il est fourni. */
      signataireNom?: string | null;
    },
    eleveId: Types.ObjectId,
    par: string,
  ) {
    const autorisations = dossier.autorisations ?? {};
    const signataireNom =
      dossier.signataireNom ?? dossier.responsables?.[0]?.nomComplet ?? null;

    const correspondances: Array<
      [TypeConsentement, boolean | null | undefined]
    > = [
      ['DROIT_IMAGE', autorisations.droitImage],
      ['INITIATION_RELIGIEUSE', autorisations.initiationIslamique],
      ['ACTIVITES_SORTIES', autorisations.activitesSorties],
      ['RETRAIT_PAR_TIERS', autorisations.retraitParPersonnesAutorisees],
      ['REGLEMENT_INTERIEUR', autorisations.reglementInterieurAccepte],
      ['ADMINISTRATION_DOLIPRANE', dossier.medical?.autorisationDoliprane],
    ];

    let enregistres = 0;
    for (const [type, valeur] of correspondances) {
      if (valeur === null || valeur === undefined) continue;
      if (dossier._id) {
        const dejaImporte = await this.consentementModel.findOne({
          ecoleId: dossier.ecoleId, eleveId, type, dossierId: dossier._id,
        }).exec();
        if (dejaImporte) continue;
      }
      await this.enregistrer({
        ecoleId: dossier.ecoleId,
        eleveId,
        type,
        accord: valeur,
        par,
        dossierId: dossier._id ?? null,
        signataireNom,
        parametres:
          type === 'ADMINISTRATION_DOLIPRANE' && valeur
            ? {
                seuilTemperature:
                  dossier.medical?.seuilTemperatureDoliprane ??
                  SEUIL_TEMPERATURE_DOLIPRANE_DEFAUT,
              }
            : null,
      });
      enregistres += 1;
    }

    return { enregistres };
  }

  // ── Lecture ──────────────────────────────────────────────────────────

  /**
   * Les sept consentements d'un élève, y compris ceux jamais renseignés.
   * Ne rendre que les lignes existantes laisserait croire que les autres
   * n'existent pas, alors qu'elles sont simplement sans réponse.
   */
  async lister(ecoleIdStr: string, eleveIdStr: string) {
    const ecoleId = this.objectId(ecoleIdStr, 'École introuvable');
    const eleveId = this.objectId(eleveIdStr, 'Élève introuvable');
    const existants = await this.consentementModel
      .find({ ecoleId, eleveId })
      .lean()
      .exec();
    const parType = new Map(existants.map((c) => [c.type, c]));

    return TYPES_CONSENTEMENT.map((type) => {
      const consentement = parType.get(type) ?? null;
      return {
        type,
        libelle: LIBELLES_CONSENTEMENT[type],
        statut: statutConsentement(consentement),
        actif: consentementActif(consentement),
        documentVersion: consentement?.documentVersion ?? null,
        dateSignature: consentement?.dateSignature ?? null,
        dateRetrait: consentement?.dateRetrait ?? null,
        motifRetrait: consentement?.motifRetrait ?? null,
        signataireNom: consentement?.signataireNom ?? null,
        parametres: consentement?.parametres ?? null,
        historique: consentement?.historique ?? [],
      };
    });
  }

  /** Vrai si le consentement est accordé et non retiré. */
  async estActif(
    ecoleIdStr: string | Types.ObjectId,
    eleveIdStr: string | Types.ObjectId,
    type: TypeConsentement,
  ): Promise<boolean> {
    const consentement = await this.consentementModel
      .findOne({
        ecoleId: this.objectId(ecoleIdStr, 'École introuvable'),
        eleveId: this.objectId(eleveIdStr, 'Élève introuvable'),
        type,
      })
      .select('accord dateRetrait')
      .lean()
      .exec();
    return consentementActif(consentement);
  }

  /**
   * Barrière de publication d'une image.
   *
   * Appelée par la galerie, le journal de vie et le portfolio. Fail-closed :
   * sans consentement enregistré, la publication est refusée — l'absence de
   * réponse n'autorise rien.
   */
  async assertPublicationImageAutorisee(
    ecoleIdStr: string | Types.ObjectId,
    eleveIdStr: string | Types.ObjectId,
  ): Promise<void> {
    if (await this.estActif(ecoleIdStr, eleveIdStr, 'DROIT_IMAGE')) return;
    throw new ForbiddenException(
      "Le droit à l'image n'est pas accordé pour cet élève : la publication est impossible.",
    );
  }

  /** Les albums non filtrés peuvent contenir plusieurs enfants. */
  async elevesImageAutorisee(ecoleId: string): Promise<Types.ObjectId[]> {
    return this.consentementModel.distinct('eleveId', {
      ecoleId: this.objectId(ecoleId, 'École introuvable'),
      type: 'DROIT_IMAGE', accord: true, dateRetrait: null,
    }).exec();
  }

  /**
   * Filtre par LOT les élèves disposant d'un consentement actif.
   * Une publication d'album porte sur des dizaines d'enfants : les
   * interroger un par un multiplierait les allers-retours.
   */
  async elevesAvecConsentementActif(
    ecoleIdStr: string | Types.ObjectId,
    eleveIds: Array<string | Types.ObjectId>,
    type: TypeConsentement,
  ): Promise<Set<string>> {
    if (eleveIds.length === 0) return new Set();
    const consentements = await this.consentementModel
      .find({
        ecoleId: this.objectId(ecoleIdStr, 'École introuvable'),
        eleveId: {
          $in: eleveIds.map((id) => this.objectId(id, 'Élève introuvable')),
        },
        type,
        accord: true,
        dateRetrait: null,
      })
      .select('eleveId')
      .lean()
      .exec();
    return new Set(consentements.map((c) => c.eleveId.toString()));
  }

  // ── Documents de l'école ─────────────────────────────────────────────

  /**
   * Publie une version d'un document. La précédente est désactivée mais
   * CONSERVÉE : des consentements passés la référencent, la supprimer
   * rendrait leur preuve invérifiable.
   */
  async definirDocument(
    ecoleIdStr: string,
    code: CodeDocumentEcole,
    version: string,
    options: { dateMAJ?: Date | null; minioPath?: string | null } = {},
  ) {
    const ecoleId = this.objectId(ecoleIdStr, 'École introuvable');
    const versionNettoyee = version?.trim();
    if (!versionNettoyee) {
      throw new BadRequestException(
        'Une version est requise : un document sans version ne rend pas le consentement opposable.',
      );
    }

    await this.documentModel
      .updateMany({ ecoleId, code, actif: true }, { $set: { actif: false } })
      .exec();

    const document = await this.documentModel
      .findOneAndUpdate(
        { ecoleId, code, version: versionNettoyee },
        {
          $set: {
            actif: true,
            dateMAJ: options.dateMAJ ?? new Date(),
            ...(options.minioPath !== undefined
              ? { minioPath: options.minioPath }
              : {}),
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      .lean()
      .exec();

    return {
      code,
      libelle: LIBELLES_DOCUMENT_ECOLE[code],
      version: document.version,
      dateMAJ: document.dateMAJ,
      actif: true,
    };
  }

  /** Toutes les versions connues, la version en vigueur en tête. */
  async listerDocuments(ecoleIdStr: string) {
    const documents = await this.documentModel
      .find({ ecoleId: this.objectId(ecoleIdStr, 'École introuvable') })
      .sort({ code: 1, actif: -1, createdAt: -1 })
      .lean()
      .exec();
    return documents.map((d) => ({
      code: d.code,
      libelle: LIBELLES_DOCUMENT_ECOLE[d.code] ?? d.code,
      version: d.version,
      dateMAJ: d.dateMAJ,
      actif: d.actif,
    }));
  }

  private async versionEnVigueur(
    ecoleId: Types.ObjectId,
    code: CodeDocumentEcole,
  ): Promise<string | null> {
    const document = await this.documentModel
      .findOne({ ecoleId, code, actif: true })
      .select('version')
      .lean()
      .exec();
    return document?.version ?? null;
  }

  // ── Internes ─────────────────────────────────────────────────────────

  /**
   * Entretient `Eleve.consentementImage`.
   *
   * Uniquement pour `DROIT_IMAGE` : les six autres types n'ont aucun
   * équivalent sur la fiche élève, c'est précisément ce que cette story
   * corrige.
   */
  private async projeterSurEleve(
    ecoleId: Types.ObjectId,
    eleveId: Types.ObjectId,
    type: TypeConsentement,
    consentement: {
      accord: boolean;
      dateSignature: Date;
      dateRetrait: Date | null;
    },
  ) {
    if (type !== 'DROIT_IMAGE') return;
    const consentementImage = {
      accord: consentement.accord,
      dateSignature: consentement.dateSignature,
      dateRetrait: consentement.dateRetrait,
    };
    if (consentementActif(consentement)) {
      await this.eleveModel.updateOne({ _id: eleveId, ecoleId }, { $set: { consentementImage } }).exec();
      return;
    }

    // Détacher la photo dans la même écriture que le refus, avant tout appel à MinIO.
    const avant = await this.eleveModel.findOneAndUpdate(
      { _id: eleveId, ecoleId },
      { $set: { consentementImage, photoMinioPath: null } },
      { returnDocument: 'before', projection: { photoMinioPath: 1 } },
    ).exec();
    if (!avant?.photoMinioPath) return;
    try {
      await this.upload.deletePhoto(avant.photoMinioPath);
      return 'La photo de profil a été supprimée.';
    } catch {
      Logger.warn(`Suppression du fichier à reprendre pour la fiche ${eleveId}`, 'RegistreConsentements');
      return 'Photo de profil masquée. La suppression du fichier reste à vérifier avec le support.';
    }
  }

  private async assertEleveDeLEcole(
    eleveId: Types.ObjectId,
    ecoleId: Types.ObjectId,
  ) {
    const existe = await this.eleveModel
      .findOne({ _id: eleveId, ecoleId })
      .select('_id')
      .lean()
      .exec();
    if (!existe) throw new NotFoundException('Élève introuvable');
  }

  private resumer(consentement: ConsentementDocument) {
    return {
      type: consentement.type,
      libelle: LIBELLES_CONSENTEMENT[consentement.type],
      statut: statutConsentement(consentement),
      actif: consentementActif(consentement),
      documentVersion: consentement.documentVersion,
      dateSignature: consentement.dateSignature,
      dateRetrait: consentement.dateRetrait,
      parametres: consentement.parametres,
    };
  }

  /**
   * `@Prop({ type: Types.ObjectId })` produit un chemin Mixed dans ce dépôt :
   * Mongoose ne convertit donc PAS les chaînes, et un filtre portant un
   * identifiant en chaîne rendrait zéro document en silence.
   */
  private objectId(
    valeur: string | Types.ObjectId,
    message: string,
  ): Types.ObjectId {
    if (valeur instanceof Types.ObjectId) return valeur;
    if (!Types.ObjectId.isValid(valeur)) throw new NotFoundException(message);
    return new Types.ObjectId(valeur);
  }
}
