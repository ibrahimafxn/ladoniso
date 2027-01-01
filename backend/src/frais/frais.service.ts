import { FiltresRecouvrement, impayesExigibles, paiementsConfirmes, periodeEcheances, tauxRecouvre } from './recouvrement';
import { linkedParents, parentLinkFilter } from '../eleves/student-scope';
import { cursusAnnee } from '../schools/cursus-annee';
import { CampagneInscription, CampagneInscriptionDocument } from '../inscriptions/campagne-inscription.schema';
import { scopedByEcole } from '../common/tenant-scope';
import { niveauVersSection } from '../sections/niveau-section';
import { GrilleEcoleDto } from './dto/grille-ecole.dto';
import {
  modeleTarifaire,
  construireGrilleEcole,
  tarifsParNiveau,
} from './grille-ecole';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { Frais, FraisDocument, StatutFrais } from './frais.schema';
import { Paiement, PaiementDocument } from './paiement.schema';
import { Counter, CounterDocument } from './counter.schema';
import {
  GrilleTarifaire,
  GrilleTarifaireDocument,
} from './grille-tarifaire.schema';
import { Foyer, FoyerDocument } from './foyer.schema';
import {
  EngagementFinancier,
  EngagementFinancierDocument,
} from './engagement-financier.schema';
import {
  FraisIntegriteCache,
  FraisIntegriteCacheDocument,
} from './frais-integrite-cache.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { Section, SectionDocument } from '../sections/section.schema';
import { CreateFraisDto } from './dto/create-frais.dto';
import { CreatePaiementDto } from './dto/create-paiement.dto';
import { CreerGrilleLadonisoDto } from './dto/creer-grille-ladoniso.dto';
import { CreateFoyerDto } from './dto/create-foyer.dto';
import { GenererEngagementFinancierDto } from './dto/generer-engagement-financier.dto';
import {
  droitEntreePourNiveau,
  categorieDepuisNiveau,
  niveauTarifaire,
  calculerEcheancierLadoniso,
} from './tarification-ladoniso';
import type { MoyenPaiementFinancier } from './tarification.types';
import { PlanPaiementLifecycleService } from './plan-paiement-lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  PrioriteNotification,
  TypeNotification,
} from '../notifications/notification.schema';
import { SmsService } from '../sms/sms.service';
import PDFDocument from 'pdfkit';

/** Anomalie détectée entre l'agrégat en cache (Frais) et les paiements réels. */
export interface AnomalieFrais {
  fraisId: string;
  eleveId: string;
  libelle: string;
  montantDu: number;
  montantPayeEnregistre: number;
  montantPayeReel: number;
  ecart: number;
  statutEnregistre: StatutFrais;
  statutAttendu: StatutFrais;
}

export interface IntegriteRecouvrement {
  fiable: boolean;
  anomaliesDetectees: number;
  verifieLe: Date;
}

export interface EleveFraisOption {
  _id: string;
  prenom: string;
  nom: string;
  sectionId: string | null;
  actif: boolean;
  classe: string | null;
}

@Injectable()
export class FraisService {
  private readonly logger = new Logger(FraisService.name);

  /** Fraîcheur acceptable du signal d'intégrité affiché sur le dashboard. */
  private static readonly INTEGRITY_CACHE_TTL_MS = 30 * 60 * 1000;

  constructor(
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name) private paiementModel: Model<PaiementDocument>,
    @InjectModel(Counter.name) private counterModel: Model<CounterDocument>,
    @InjectModel(GrilleTarifaire.name)
    private grilleModel: Model<GrilleTarifaireDocument>,
    @InjectModel(Foyer.name) private foyerModel: Model<FoyerDocument>,
    @InjectModel(EngagementFinancier.name)
    private engagementModel: Model<EngagementFinancierDocument>,
    @InjectModel(FraisIntegriteCache.name)
    private integriteCacheModel: Model<FraisIntegriteCacheDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectConnection() private connection: Connection,
    private readonly planPaiementLifecycle: PlanPaiementLifecycleService,
    @InjectModel(CampagneInscription.name)
    private campagnes: Model<CampagneInscriptionDocument>,
    @Optional() private notifications?: NotificationsService,
    @Optional() private sms?: SmsService,
  ) {}

  // ── Grille tarifaire et engagements ──────────────────────────────────

  async editionGrille(ecoleId: string, anneeScol: string, version?: string) {
    const modele = modeleTarifaire(anneeScol);
    const { niveauxProposes } = await cursusAnnee(
      this.schoolModel,
      this.campagnes,
      ecoleId,
      anneeScol,
    );
    const filtre = scopedByEcole(ecoleId, { anneeScol });
    const historique = await this.grilleModel
      .find(filtre)
      .sort({ version: -1 })
      .select('version statut datePublication createdAt -_id')
      .lean()
      .exec();
    const cible =
      version === undefined ? historique[0]?.version : Number(version);
    if (version !== undefined && !historique.some((v) => v.version === cible))
      throw new NotFoundException('Version de grille introuvable.');
    const grille = cible
      ? await this.grilleModel
          .findOne({ ...filtre, version: cible })
          .lean()
          .exec()
      : null;
    // Les exemples servent à la saisie. Seule une grille enregistrée active une remise ou une pénalité.
    const regles = grille?.regles ?? {
      remiseFratrie: { ...modele.regles.remiseFratrie, active: false },
      penaliteRetard: { ...modele.regles.penaliteRetard, active: false },
    };
    return {
      anneeScol,
      historique,
      versionBase: historique[0]?.version ?? 0,
      version: cible ?? 0,
      niveauxProposes,
      modele: tarifsParNiveau(modele),
      niveaux: grille ? tarifsParNiveau(grille) : [],
      remiseFratrie: regles.remiseFratrie,
      penaliteRetard: regles.penaliteRetard,
    };
  }

  async enregistrerGrille(
    ecoleId: string,
    acteur: string,
    dto: GrilleEcoleDto,
  ) {
    const payload = construireGrilleEcole(dto);
    const grille = await this.sauverVersion(
      new Types.ObjectId(ecoleId),
      acteur,
      dto,
      payload,
      dto.versionBase,
    );
    return { version: grille.version, statut: grille.statut };
  }

  async creerGrilleLadoniso(
    ecoleId: string,
    acteur: string,
    dto: CreerGrilleLadonisoDto,
  ) {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const publier = dto.publier !== false;
    const payload = modeleTarifaire(dto.anneeScol);
    const dejaPubliee = await this.grilleModel
      .findOne({
        ecoleId: ecoleObjectId,
        anneeScol: dto.anneeScol,
        statut: 'PUBLIEE',
        'sourceDocument.version': payload.sourceDocument.version,
      })
      .lean()
      .exec();

    if (dejaPubliee && publier && !dto.nouvelleVersion) {
      return dejaPubliee;
    }

    return this.sauverVersion(ecoleObjectId, acteur, dto, payload);
  }

  private async sauverVersion(
    ecoleObjectId: Types.ObjectId,
    acteur: string,
    dto: CreerGrilleLadonisoDto,
    payload:
      | ReturnType<typeof construireGrilleEcole>
      | ReturnType<typeof modeleTarifaire>,
    versionBase?: number,
  ) {
    const publier = dto.publier !== false;
    const derniere = await this.grilleModel
      .findOne({ ecoleId: ecoleObjectId, anneeScol: dto.anneeScol })
      .sort({ version: -1 })
      .select('version')
      .lean()
      .exec();

    const conflit = () =>
      new ConflictException(
        'Une nouvelle version existe déjà. Rechargez la grille avant de continuer.',
      );
    if (versionBase !== undefined && (derniere?.version ?? 0) !== versionBase)
      throw conflit();
    const version = (derniere?.version ?? 0) + 1;
    const session = await this.connection.startSession();
    try {
      return await session.withTransaction(async () => {
        if (publier) {
          await this.grilleModel
            .updateMany(
              {
                ecoleId: ecoleObjectId,
                anneeScol: dto.anneeScol,
                statut: 'PUBLIEE',
              },
              { $set: { statut: 'ARCHIVEE' } },
            )
            .session(session)
            .exec();
        }

        const [created] = await this.grilleModel.create(
          [
            {
              ...payload,
              ecoleId: ecoleObjectId,
              anneeScol: dto.anneeScol,
              version,
              statut: publier ? 'PUBLIEE' : 'BROUILLON',
              datePublication: publier ? new Date() : null,
              publieePar: publier ? new Types.ObjectId(acteur) : null,
            },
          ],
          { session, ordered: true },
        );
        return created;
      });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) throw conflit();
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async listerGrillesTarifaires(ecoleId: string, anneeScol?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (anneeScol) filter.anneeScol = anneeScol;
    return this.grilleModel
      .find(filter)
      .sort({ anneeScol: -1, version: -1 })
      .lean()
      .exec();
  }

  private grillePubliee(ecoleId: string, anneeScol: string) {
    return this.grilleModel
      .findOne(
        scopedByEcole(ecoleId, { anneeScol, statut: 'PUBLIEE' as const }),
      )
      .lean()
      .exec();
  }

  async getGrillePubliee(ecoleId: string, anneeScol: string) {
    const grille = await this.grillePubliee(ecoleId, anneeScol);
    if (!grille) {
      throw new NotFoundException(
        `Aucune grille tarifaire publiée pour ${anneeScol}`,
      );
    }
    return grille;
  }

  async getDroitEntreeAttendu(
    ecoleId: string,
    anneeScol: string,
    niveauCode: string,
    typeDemande: 'INSCRIPTION' | 'REINSCRIPTION',
  ): Promise<{ montant: number; libelle: string } | null> {
    const grille = await this.grillePubliee(ecoleId, anneeScol);
    if (!grille) return null;
    try {
      const niveau = niveauTarifaire(niveauCode);
      const droit = droitEntreePourNiveau(
        grille,
        categorieDepuisNiveau(niveau),
        niveau,
        typeDemande,
      );
      return droit ? { montant: droit.montant, libelle: droit.libelle } : null;
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  async creerFoyer(ecoleId: string, acteur: string, dto: CreateFoyerDto) {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleveIds = this.toObjectIdsUniques(dto.eleveIds ?? []);
    if (eleveIds.length) {
      const count = await this.eleveModel
        .countDocuments({ _id: { $in: eleveIds }, ecoleId: ecoleObjectId })
        .exec();
      if (count !== eleveIds.length) {
        throw new BadRequestException(
          'Un ou plusieurs élèves ne sont pas dans cette école',
        );
      }
    }

    return this.foyerModel.create({
      ecoleId: ecoleObjectId,
      nomAffichage: dto.nomAffichage.trim(),
      eleveIds,
      responsableIds: this.toObjectIdsUniques(dto.responsableIds ?? []),
      statut: 'ACTIF',
      creeDepuisDossierId: dto.creeDepuisDossierId
        ? new Types.ObjectId(dto.creeDepuisDossierId)
        : null,
      historiqueRattachements: [
        ...eleveIds.map((eleveId) => ({
          action: 'RATTACHE' as const,
          eleveId,
          responsableId: null,
          par: new Types.ObjectId(acteur),
          motif: 'Création du foyer',
          le: new Date(),
        })),
      ],
    });
  }

  async listerFoyers(ecoleId: string) {
    return this.foyerModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        statut: { $ne: 'ARCHIVE' },
      })
      .sort({ nomAffichage: 1 })
      .lean()
      .exec();
  }

  async genererEngagementFinancier(
    ecoleId: string,
    acteur: string,
    dto: GenererEngagementFinancierDto,
  ) {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleveId = new Types.ObjectId(dto.eleveId);
    const dossierId = dto.dossierId ? new Types.ObjectId(dto.dossierId) : null;

    if (dossierId) {
      const existant = await this.engagementModel
        .findOne({
          ecoleId: ecoleObjectId,
          dossierId,
          anneeScol: dto.anneeScol,
        })
        .lean()
        .exec();
      if (existant) return existant;
    }

    const [eleve, grille, foyer] = await Promise.all([
      this.eleveModel
        .findOne({ _id: eleveId, ecoleId: ecoleObjectId })
        .select('_id parentIds parentIdsRevoques sectionId')
        .lean()
        .exec(),
      this.grilleModel
        .findOne({
          ecoleId: ecoleObjectId,
          anneeScol: dto.anneeScol,
          statut: 'PUBLIEE',
        })
        .lean()
        .exec(),
      dto.foyerId
        ? this.foyerModel
            .findOne({
              _id: new Types.ObjectId(dto.foyerId),
              ecoleId: ecoleObjectId,
              statut: { $ne: 'ARCHIVE' },
            })
            .lean()
            .exec()
        : Promise.resolve(null),
    ]);

    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (!grille) {
      throw new NotFoundException(
        `Aucune grille tarifaire publiée pour ${dto.anneeScol}`,
      );
    }
    if (eleve.sectionId) {
      const niveau = niveauVersSection(dto.niveauCode);
      const classe = await this.sectionModel
        .exists({
          _id: eleve.sectionId,
          ecoleId: ecoleObjectId,
          anneeScol: dto.anneeScol,
          niveau,
          active: true,
        })
        .exec();
      if (!classe)
        throw new BadRequestException(
          `La classe de l’élève ne correspond pas au tarif ${niveau} de ${dto.anneeScol}.`,
        );
    }
    if (dto.foyerId && !foyer) throw new NotFoundException('Foyer introuvable');

    const foyerId = dto.foyerId ? new Types.ObjectId(dto.foyerId) : null;
    const payeurPrincipalId = dto.payeurPrincipalId
      ? new Types.ObjectId(dto.payeurPrincipalId)
      : null;
    if (
      payeurPrincipalId &&
      !linkedParents(eleve).some(
        (parentId) => parentId.toString() === payeurPrincipalId.toString(),
      )
    ) {
      throw new BadRequestException(
        "Le payeur principal doit être rattaché à l'élève",
      );
    }
    const enfantsFoyer = foyer
      ? new Set([
          ...(foyer.eleveIds ?? []).map((id) => id.toString()),
          eleveId.toString(),
        ]).size
      : 1;
    let calcule: ReturnType<typeof calculerEcheancierLadoniso>;
    try {
      calcule = calculerEcheancierLadoniso(grille, {
        anneeScol: dto.anneeScol,
        typeDemande: dto.typeDemande,
        niveauCode: dto.niveauCode,
        formule: dto.formule,
        planPaiement: dto.planPaiement,
        nombreEnfantsFoyerInscrits: enfantsFoyer,
        dateInscription: new Date(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new BadRequestException(message);
    }

    const session = await this.connection.startSession();
    try {
      let engagementId: Types.ObjectId | null = null;
      await session.withTransaction(async () => {
        if (foyerId) {
          await this.foyerModel
            .updateOne(
              { _id: foyerId, ecoleId: ecoleObjectId },
              {
                $addToSet: { eleveIds: eleveId },
                $push: {
                  historiqueRattachements: {
                    action: 'RATTACHE' as const,
                    eleveId,
                    responsableId: null,
                    par: new Types.ObjectId(acteur),
                    motif: 'Génération engagement financier',
                    le: new Date(),
                  },
                },
              },
            )
            .session(session)
            .exec();
        }

        const [engagement] = await this.engagementModel.create(
          [
            {
              ecoleId: ecoleObjectId,
              anneeScol: dto.anneeScol,
              dossierId,
              eleveId,
              foyerId,
              grilleTarifaireId: grille._id,
              grilleVersion: grille.version,
              typeDemande: dto.typeDemande,
              niveauCode: dto.niveauCode,
              categorie: calcule.categorie,
              formule: dto.formule,
              planPaiement: dto.planPaiement,
              planPaiementInitial: dto.planPaiement,
              creditDisponible: 0,
              creditReference: null,
              totalCreditsRepris: 0,
              premierVersementReference: null,
              premierVersementReprisMontant: 0,
              historiquePlans: [],
              moyenPaiementPrefere: dto.moyenPaiementPrefere ?? null,
              payeurPrincipalId,
              echeancier: calcule.lignes.map((ligne) => ({
                ...ligne,
                genererFrais: true,
                fraisId: null,
                creditReprise: 0,
                montantAPayer: ligne.montantNet,
              })),
              totalBrut: calcule.totalBrut,
              totalRemises: calcule.totalRemises,
              totalNet: calcule.totalNet,
              signature: {
                signePar: new Types.ObjectId(acteur),
                signataireNom: dto.signataireNom?.trim() || null,
                signeLe: new Date(),
              },
              statut: 'GENERE',
            },
          ],
          { session, ordered: true },
        );
        engagementId = engagement._id;

        const fraisCrees = await this.fraisModel.create(
          calcule.lignes.map((ligne) => ({
            ecoleId: ecoleObjectId,
            eleveId,
            libelle: ligne.libelle,
            type: ligne.typeFrais,
            montantDu: ligne.montantNet,
            montantPaye: 0,
            statut: (ligne.montantNet === 0
              ? 'SOLDE'
              : 'IMPAYE') as StatutFrais,
            anneeScol: dto.anneeScol,
            dateEcheance: ligne.dateEcheance,
            engagementId,
            dossierId,
            foyerId,
            grilleTarifaireId: grille._id,
            echeanceCode: ligne.code,
            planPaiement: dto.planPaiement,
            creditReprise: 0,
            remisesAppliquees: ligne.remises,
            source: 'ENGAGEMENT_FINANCIER',
            periodeDebut: ligne.periodeDebut,
            periodeFin: ligne.periodeFin,
          })),
          { session, ordered: true },
        );

        const fraisParCode = new Map(
          fraisCrees.map((frais, index) => [
            calcule.lignes[index].code,
            frais._id,
          ]),
        );
        await this.engagementModel
          .updateOne(
            { _id: engagementId },
            {
              $set: {
                echeancier: calcule.lignes.map((ligne) => ({
                  ...ligne,
                  genererFrais: true,
                  fraisId: fraisParCode.get(ligne.code) ?? null,
                  creditReprise: 0,
                  montantAPayer: ligne.montantNet,
                })),
              },
            },
          )
          .session(session)
          .exec();
      });

      if (!engagementId) {
        throw new ConflictException("L'engagement n'a pas été généré");
      }
      return this.engagementModel.findById(engagementId).lean().exec();
    } finally {
      await session.endSession();
    }
  }

  async imputerPremierVersementEngagement(
    ecoleId: string,
    acteur: string,
    engagementId: string,
    montantVerse: number,
    modePaiement: MoyenPaiementFinancier,
    reference: string,
  ): Promise<{ impute: number; creditDisponible: number }> {
    if (montantVerse <= 0) return { impute: 0, creditDisponible: 0 };
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const session = await this.connection.startSession();
    let retour = { impute: 0, creditDisponible: 0 };
    try {
      await session.withTransaction(async () => {
        const engagement = await this.engagementModel
          .findOne({
            _id: new Types.ObjectId(engagementId),
            ecoleId: ecoleObjectId,
            statut: 'GENERE',
          })
          .session(session)
          .exec();
        if (!engagement)
          throw new NotFoundException('Engagement financier introuvable');
        const frais = await this.fraisModel
          .find({ ecoleId: ecoleObjectId, engagementId: engagement._id })
          .session(session)
          .exec();
        const parId = new Map(frais.map((f) => [f._id.toString(), f]));
        const existants = await this.paiementModel
          .find({
            ecoleId: ecoleObjectId,
            engagementId: engagement._id,
            reference,
            $or: [{ statut: 'CONFIRME' }, { statut: { $exists: false } }],
          })
          .session(session)
          .lean()
          .exec();
        const dejaPaye = existants.reduce((sum, p) => sum + p.montant, 0);
        const dejaCredit =
          engagement.creditReference === reference
            ? Math.max(0, engagement.creditDisponible ?? 0)
            : 0;
        const dejaHistorise =
          engagement.premierVersementReference === reference
            ? Math.max(0, engagement.premierVersementReprisMontant ?? 0)
            : 0;
        const dejaRepresente = Math.max(dejaHistorise, dejaPaye + dejaCredit);
        let restant = Math.max(0, montantVerse - dejaRepresente);
        let nouveauImpute = 0;

        for (const ligne of engagement.echeancier) {
          if (restant <= 0) break;
          if (!ligne.fraisId) continue;
          const f = parId.get(ligne.fraisId.toString());
          if (!f) continue;
          const resteFrais = Math.max(0, f.montantDu - f.montantPaye);
          const montant = Math.min(restant, resteFrais);
          if (montant <= 0) continue;
          f.montantPaye += montant;
          f.statut = f.montantPaye >= f.montantDu ? 'SOLDE' : 'PARTIEL';
          await f.save({ session });
          const numeroRecu = await this.generateNumeroRecu(ecoleId, session);
          await this.paiementModel.create(
            [
              {
                ecoleId: ecoleObjectId,
                fraisId: f._id,
                eleveId: engagement.eleveId,
                montant,
                modePaiement,
                reference,
                foyerId: engagement.foyerId ?? null,
                engagementId: engagement._id,
                canal: 'GUICHET',
                statut: 'CONFIRME',
                saisiPar: acteur,
                numeroRecu,
              },
            ],
            { session },
          );
          restant -= montant;
          nouveauImpute += montant;
        }

        if (restant > 0) {
          if (
            engagement.creditReference &&
            engagement.creditReference !== reference &&
            (engagement.creditDisponible ?? 0) > 0
          ) {
            throw new ConflictException(
              'Un crédit financier d’une autre origine est déjà présent sur cet engagement.',
            );
          }
          engagement.creditReference = reference;
          engagement.creditDisponible =
            Math.max(0, engagement.creditDisponible ?? 0) + restant;
        }

        // Marque durablement la totalité du versement comme représentée.
        // Même si `creditDisponible` est consommé plus tard par une bascule,
        // un rejeu de cette méthode ne recréera jamais le même argent.
        engagement.premierVersementReference = reference;
        engagement.premierVersementReprisMontant = Math.max(
          engagement.premierVersementReprisMontant ?? 0,
          montantVerse,
        );
        await engagement.save({ session });

        retour = {
          impute: dejaPaye + nouveauImpute,
          creditDisponible: engagement.creditDisponible ?? 0,
        };
      });
      return retour;
    } finally {
      await session.endSession();
    }
  }

  // ── Frais ──────────────────────────────────────────────────────────────

  async createFrais(ecoleId: string, dto: CreateFraisDto) {
    // Sans ce contrôle, un DIRECTEUR pouvait créer un frais pour l'`eleveId`
    // de N'IMPORTE QUELLE école (aucune vérification d'appartenance) : le
    // frais restait certes cloisonné par `ecoleId` sur ses propres requêtes,
    // mais `listFraisEcole`/`getImpayesParFamille` résolvent ensuite le nom
    // de l'élève par un lookup non filtré par école — de quoi révéler le nom
    // d'un élève d'un établissement tiers via un `eleveId` connu/deviné.
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(dto.eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .select('_id')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    return this.fraisModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(dto.eleveId),
      libelle: dto.libelle,
      type: dto.type,
      montantDu: dto.montantDu,
      montantPaye: 0,
      statut: 'IMPAYE' as StatutFrais,
      anneeScol: dto.anneeScol,
      dateEcheance: dto.dateEcheance ? new Date(dto.dateEcheance) : null,
    });
  }

  async listElevesPourFrais(ecoleId: string): Promise<EleveFraisOption[]> {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleves = await this.eleveModel
      .find({ ecoleId: ecoleObjectId, actif: true })
      .select('_id prenom nom sectionId actif')
      .sort({ nom: 1, prenom: 1 })
      .lean()
      .exec();

    const sectionIds = [
      ...new Set(
        eleves
          .map((eleve) => eleve.sectionId?.toString())
          .filter((id): id is string => !!id),
      ),
    ];
    const sections = sectionIds.length
      ? await this.sectionModel
          .find({
            _id: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
            ecoleId: ecoleObjectId,
          })
          .select('nom niveau')
          .lean()
          .exec()
      : [];
    const sectionMap = new Map(
      sections.map((section) => [
        section._id.toString(),
        `${section.nom} (${section.niveau})`,
      ]),
    );

    return eleves.map((eleve) => {
      const sectionId = eleve.sectionId?.toString() ?? null;
      return {
        _id: eleve._id.toString(),
        prenom: eleve.prenom,
        nom: eleve.nom,
        sectionId,
        actif: Boolean(eleve.actif),
        classe: sectionId ? (sectionMap.get(sectionId) ?? null) : null,
      };
    });
  }

  async listFraisEleve(ecoleId: string, eleveId: string, parentId?: string) {
    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(eleveId),
          ecoleId: new Types.ObjectId(ecoleId),
          ...parentLinkFilter(new Types.ObjectId(parentId)),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    }
    return this.fraisModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
      })
      .sort({ createdAt: -1 })
      .lean();
  }

  async listFraisEcole(ecoleId: string, anneeScol: string, statut?: string) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      anneeScol,
    };
    if (statut) filter.statut = statut;
    const fraisList = await this.fraisModel
      .find(filter)
      .sort({ createdAt: -1 })
      .lean();

    const eleveIds = [...new Set(fraisList.map((f) => f.eleveId.toString()))];
    const eleveMap = await this.buildEleveNomMap(ecoleId, eleveIds);

    return fraisList.map((f) => ({
      ...f,
      eleveNom: eleveMap.get(f.eleveId.toString()) ?? '—',
    }));
  }

  /**
   * "Prénom Nom · Classe (Niveau)" par élève — classe omise si l'élève n'en
   * a pas. Défense en profondeur : élèves ET sections filtrés par `ecoleId`,
   * pour qu'un `eleveId`/`sectionId` mal rattaché (bug, migration, donnée
   * d'un autre établissement) ne révèle jamais d'info hors tenant.
   */
  private async buildEleveNomMap(
    ecoleId: string,
    eleveIds: string[],
  ): Promise<Map<string, string>> {
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const eleves = await this.eleveModel
      .find({
        _id: { $in: eleveIds.map((id) => new Types.ObjectId(id)) },
        ecoleId: ecoleObjectId,
      })
      .select('prenom nom sectionId dateNaissance')
      .lean();

    const sectionIds = [
      ...new Set(
        eleves
          .map((e) => e.sectionId?.toString())
          .filter((id): id is string => !!id),
      ),
    ];
    const sections = sectionIds.length
      ? await this.sectionModel
          .find({
            _id: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
            ecoleId: ecoleObjectId,
          })
          .select('nom niveau')
          .lean()
      : [];
    const sectionMap = new Map(
      sections.map((s) => [s._id.toString(), `${s.nom} (${s.niveau})`]),
    );

    return new Map(
      eleves.map((e) => {
        const classe = e.sectionId
          ? sectionMap.get(e.sectionId.toString())
          : undefined;
        const naissance = this.formatDateFr(e.dateNaissance);
        const nom = naissance
          ? `${naissance} - ${e.prenom} ${e.nom}`
          : `${e.prenom} ${e.nom}`;
        return [e._id.toString(), classe ? `${nom} · ${classe}` : nom];
      }),
    );
  }

  /** "JJ/MM/AAAA", vide si la date est absente. */
  private formatDateFr(date: Date | string | null | undefined): string {
    if (!date) return '';
    return new Date(date).toLocaleDateString('fr-FR');
  }

  async deleteFrais(ecoleId: string, fraisId: string) {
    const session = await this.connection.startSession();
    try {
      let deleted: FraisDocument | null = null;
      await session.withTransaction(async () => {
        deleted = await this.fraisModel
          .findOneAndDelete({
            _id: new Types.ObjectId(fraisId),
            ecoleId: new Types.ObjectId(ecoleId),
          })
          .session(session);
        if (!deleted) throw new NotFoundException('Frais introuvable');
        await this.paiementModel
          .deleteMany({
            ecoleId: new Types.ObjectId(ecoleId),
            fraisId: new Types.ObjectId(fraisId),
          })
          .session(session);
      });
      return { deleted: true };
    } finally {
      await session.endSession();
    }
  }

  // ── Paiements ──────────────────────────────────────────────────────────

  /**
   * Enregistre un paiement de façon transactionnelle et atomique.
   *
   * L'ancienne implémentation lisait `frais.montantPaye`, calculait le
   * restant dû côté application, puis écrivait le nouveau total dans une
   * requête séparée. Deux paiements concurrents sur le même frais (ex. deux
   * onglets, ou une resoumission réseau) pouvaient tous deux lire le même
   * état initial, passer la validation, puis s'écraser l'un l'autre —
   * perdant silencieusement un paiement dans `montantPaye`/`statut` tout en
   * laissant le `Paiement` réel en base : le KPI de recouvrement mentait.
   *
   * Ici, la mise à jour de `montantPaye`/`statut` est une seule opération
   * atomique dont le filtre revalide le restant dû au moment précis de
   * l'écriture (`$expr`), et la création du reçu est faite dans la même
   * transaction Mongo — soit tout est cohérent, soit rien n'est appliqué.
   */
  async enregistrerPaiement(
    ecoleId: string,
    saisiPar: string,
    dto: CreatePaiementDto,
  ) {
    if (dto.montant <= 0) throw new BadRequestException('Montant invalide');

    await this.planPaiementLifecycle.verifierAvantPaiement(ecoleId, [
      dto.fraisId,
    ]);

    const session = await this.connection.startSession();
    try {
      let paiement: PaiementDocument | null = null;
      await session.withTransaction(async () => {
        const frais = await this.fraisModel
          .findOne({
            _id: new Types.ObjectId(dto.fraisId),
            ecoleId: new Types.ObjectId(ecoleId),
          })
          .session(session);
        if (!frais) throw new NotFoundException('Frais introuvable');
        if (frais.verrouPaiementId) {
          throw new ConflictException(
            'Un paiement en ligne est déjà en cours pour ce frais',
          );
        }

        const updated = await this.fraisModel
          .findOneAndUpdate(
            {
              _id: frais._id,
              ecoleId: new Types.ObjectId(ecoleId),
              verrouPaiementId: null,
              $expr: {
                $lte: [{ $add: ['$montantPaye', dto.montant] }, '$montantDu'],
              },
            },
            [
              {
                $set: {
                  montantPaye: { $add: ['$montantPaye', dto.montant] },
                  statut: {
                    $switch: {
                      branches: [
                        {
                          case: {
                            $gte: [
                              { $add: ['$montantPaye', dto.montant] },
                              '$montantDu',
                            ],
                          },
                          then: 'SOLDE',
                        },
                        {
                          case: {
                            $gt: [{ $add: ['$montantPaye', dto.montant] }, 0],
                          },
                          then: 'PARTIEL',
                        },
                      ],
                      default: 'IMPAYE',
                    },
                  },
                },
              },
            ],
            // `updatePipeline: true` est requis par Mongoose 9 pour accepter
            // un tableau d'étapes d'agrégation comme document de mise à
            // jour — sans cette option, la requête lève une erreur au lieu
            // d'atteindre MongoDB (jamais détecté par les tests unitaires,
            // qui mockent `findOneAndUpdate` et n'exercent donc pas la
            // construction réelle de la requête Mongoose).
            {
              returnDocument: 'after',
              session,
              updatePipeline: true,
            },
          )
          .exec();

        if (!updated) {
          // Le restant affiché doit refléter l'état réel au moment du rejet,
          // pas l'état lu avant la tentative d'écriture — sous concurrence,
          // un autre paiement a pu s'intercaler entre les deux lectures et
          // rendre `frais.montantPaye` périmé.
          const fraisActuel = await this.fraisModel
            .findById(frais._id)
            .session(session)
            .lean();
          if (fraisActuel?.verrouPaiementId) {
            throw new ConflictException(
              'Un paiement en ligne est déjà en cours pour ce frais',
            );
          }
          const restant = fraisActuel
            ? fraisActuel.montantDu - fraisActuel.montantPaye
            : 0;
          throw new BadRequestException(
            `Montant dépasse le restant dû (${restant} FCFA)`,
          );
        }

        const numeroRecu = await this.generateNumeroRecu(ecoleId, session);
        const [created] = await this.paiementModel.create(
          [
            {
              ecoleId: new Types.ObjectId(ecoleId),
              fraisId: new Types.ObjectId(dto.fraisId),
              eleveId: frais.eleveId,
              montant: dto.montant,
              modePaiement: dto.modePaiement as any,
              reference: dto.reference ?? null,
              foyerId: frais.foyerId ?? null,
              engagementId: frais.engagementId ?? null,
              canal: 'GUICHET',
              statut: 'CONFIRME',
              saisiPar,
              numeroRecu,
            },
          ],
          { session },
        );
        paiement = created;
      });
      if (paiement && (this.notifications || this.sms)) {
        await this.notifierPaiementConfirme(ecoleId, paiement).catch(
          (error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `Paiement ${paiement?._id?.toString()} confirmé mais notification parent échouée: ${message}`,
            );
          },
        );
      }
      return paiement;
    } finally {
      await session.endSession();
    }
  }

  /** Même transaction que le frais pré-imputé. Ne jamais réémettre un reçu annulé. */
  async enregistrerPaiementInterne(
    frais: FraisDocument,
    montant: number,
    modePaiement: MoyenPaiementFinancier,
    reference: string,
    saisiPar: string,
    session: ClientSession,
  ): Promise<void> {
    const { ecoleId, eleveId } = frais;
    const paiements = await this.paiementModel
      .find({ ecoleId, fraisId: frais._id })
      .session(session)
      .lean()
      .exec();
    const precedent = paiements.find((p) => p.reference === reference);
    if (precedent) {
      if (precedent.statut !== 'CONFIRME' || precedent.montant !== montant)
        throw new ConflictException('Reçu existant à rapprocher.');
      return;
    }
    const confirme = paiements
      .filter((p) => p.statut === 'CONFIRME')
      .reduce((total, p) => total + p.montant, 0);
    if (confirme + montant !== frais.montantPaye)
      throw new ConflictException('Montant du reçu à rapprocher.');
    const numeroRecu = await this.generateNumeroRecu(String(ecoleId), session);
    await this.paiementModel.create(
      [
        {
          ecoleId,
          eleveId,
          fraisId: frais._id,
          montant,
          modePaiement,
          reference,
          canal: 'GUICHET',
          statut: 'CONFIRME',
          saisiPar,
          numeroRecu,
        },
      ],
      { session },
    );
  }

  /**
   * Réconcilie l'agrégat en cache (`Frais.montantPaye`/`statut`) avec la
   * somme réelle des `Paiement` en base. Le cache est maintenu atomiquement
   * à l'écriture (voir `enregistrerPaiement`), mais toute intervention hors
   * de ce chemin — script de migration, correction manuelle en base,
   * restauration partielle — peut le désynchroniser sans que rien ne le
   * signale. Ce contrôle rend l'écart visible au lieu de laisser le KPI de
   * recouvrement afficher un chiffre faux avec confiance.
   *
   * Calcul complet (scan de tous les `Frais` + agrégat de tous les
   * `Paiement` de l'école) : à réserver à une vérification explicite
   * (`GET /frais/integrite`) ou au réarmement du cache — pas à appeler sur
   * un chemin chaud. Le résultat, quand `anneeScol` est fourni, est
   * persisté dans `FraisIntegriteCache` pour servir `getIntegriteRecouvrement`.
   */
  async verifyFraisIntegrity(
    ecoleId: string,
    anneeScol?: string,
  ): Promise<AnomalieFrais[]> {
    const anomalies = await this.calculerAnomaliesFrais(ecoleId, anneeScol);
    if (anneeScol) {
      await this.persisterIntegriteCache(ecoleId, anneeScol, anomalies.length);
    }
    return anomalies;
  }

  /** Calcul pur de la réconciliation, sans effet de bord sur le cache. */
  private async calculerAnomaliesFrais(
    ecoleId: string,
    anneeScol?: string,
  ): Promise<AnomalieFrais[]> {
    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (anneeScol) match.anneeScol = anneeScol;

    const [fraisList, sommesParFrais] = await Promise.all([
      this.fraisModel.find(match).lean(),
      this.paiementModel.aggregate<{ _id: Types.ObjectId; total: number }>([
        {
          $match: {
            ecoleId: new Types.ObjectId(ecoleId),
            ...paiementsConfirmes(),
          },
        },
        { $group: { _id: '$fraisId', total: { $sum: '$montant' } } },
      ]),
    ]);

    const paiementsParFrais = new Map(
      sommesParFrais.map((s) => [s._id.toString(), s.total]),
    );

    const anomalies: AnomalieFrais[] = [];
    for (const f of fraisList) {
      const montantPayeReel = paiementsParFrais.get(f._id.toString()) ?? 0;
      const statutAttendu: StatutFrais =
        montantPayeReel >= f.montantDu
          ? 'SOLDE'
          : montantPayeReel > 0
            ? 'PARTIEL'
            : 'IMPAYE';

      if (montantPayeReel !== f.montantPaye || statutAttendu !== f.statut) {
        anomalies.push({
          fraisId: f._id.toString(),
          eleveId: f.eleveId.toString(),
          libelle: f.libelle,
          montantDu: f.montantDu,
          montantPayeEnregistre: f.montantPaye,
          montantPayeReel,
          ecart: f.montantPaye - montantPayeReel,
          statutEnregistre: f.statut,
          statutAttendu,
        });
      }
    }

    return anomalies;
  }

  /**
   * Écrit le résultat de la réconciliation en cache et renvoie l'horodatage
   * effectivement persisté — évite qu'un appelant recalcule son propre
   * `new Date()` séparé, qui pourrait diverger (même de quelques
   * millisecondes) de ce qui est réellement en base.
   */
  private async persisterIntegriteCache(
    ecoleId: string,
    anneeScol: string,
    anomaliesDetectees: number,
  ): Promise<Date> {
    const verifieLe = new Date();
    await this.integriteCacheModel
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId), anneeScol },
        {
          $set: {
            fiable: anomaliesDetectees === 0,
            anomaliesDetectees,
            verifieLe,
          },
        },
        { upsert: true },
      )
      .exec();
    return verifieLe;
  }

  /**
   * Signal d'intégrité rapide pour le dashboard recouvrement : lit le
   * dernier résultat connu de `verifyFraisIntegrity` s'il a moins de
   * `INTEGRITY_CACHE_TTL_MS`, sinon relance le calcul complet (qui
   * rafraîchit le cache au passage). Évite de payer le coût d'un scan
   * complet des `Frais`/`Paiement` à chaque chargement du dashboard, alors
   * qu'une dérive ne peut survenir que par une intervention hors du chemin
   * applicatif — rare par nature.
   */
  async getIntegriteRecouvrement(
    ecoleId: string,
    anneeScol: string,
  ): Promise<IntegriteRecouvrement> {
    const cached = await this.integriteCacheModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), anneeScol })
      .lean()
      .exec();

    const isFresh =
      !!cached &&
      Date.now() - new Date(cached.verifieLe).getTime() <
        FraisService.INTEGRITY_CACHE_TTL_MS;

    if (isFresh) {
      return {
        fiable: cached.fiable,
        anomaliesDetectees: cached.anomaliesDetectees,
        verifieLe: cached.verifieLe,
      };
    }

    const anomalies = await this.calculerAnomaliesFrais(ecoleId, anneeScol);
    const verifieLe = await this.persisterIntegriteCache(
      ecoleId,
      anneeScol,
      anomalies.length,
    );
    return {
      fiable: anomalies.length === 0,
      anomaliesDetectees: anomalies.length,
      verifieLe,
    };
  }

  async listPaiementsFrais(ecoleId: string, fraisId: string) {
    return this.paiementModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        fraisId: new Types.ObjectId(fraisId),
      })
      .sort({ date: -1 })
      .lean();
  }

  async listPaiementsEleve(
    ecoleId: string,
    eleveId: string,
    parentId?: string,
  ) {
    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: new Types.ObjectId(eleveId),
          ecoleId: new Types.ObjectId(ecoleId),
          ...parentLinkFilter(new Types.ObjectId(parentId)),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à cet élève');
    }

    const paiements = await this.paiementModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        ...(parentId && paiementsConfirmes()),
        eleveId: new Types.ObjectId(eleveId),
      })
      .sort({ date: -1 })
      .lean();

    const fraisIds = [...new Set(paiements.map((p) => p.fraisId.toString()))];
    const fraisList = await this.fraisModel
      .find({
        _id: { $in: fraisIds.map((id) => new Types.ObjectId(id)) },
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .select('libelle')
      .lean();
    const libelleMap = new Map(
      fraisList.map((f) => [f._id.toString(), f.libelle]),
    );

    return paiements.map((p) => ({
      ...p,
      libelle: libelleMap.get(p.fraisId.toString()) ?? '—',
    }));
  }

  // ── Dashboard recouvrement ─────────────────────────────────────────────

  async getDashboard(
    ecoleId: string,
    anneeScol: string,
    filtres: FiltresRecouvrement = {},
  ) {
    const au = new Date();
    const periode = periodeEcheances(filtres);
    const scope = scopedByEcole(ecoleId);
    const eleveIds = filtres.sectionId
      ? await this.eleveModel.distinct('_id', {
          ...scope,
          actif: true,
          sectionId: new Types.ObjectId(filtres.sectionId),
        })
      : undefined;
    const match = {
      ...scope,
      anneeScol,
      ...(eleveIds && { eleveId: { $in: eleveIds } }),
      ...(filtres.type && { type: filtres.type }),
      ...(filtres.statut && { statut: filtres.statut }),
      ...(Object.keys(periode).length && { dateEcheance: periode }),
    };
    // Une échéance sans date reste dans le total annuel uniquement.
    const dateConnue = { $eq: [{ $type: '$dateEcheance' }, 'date'] };
    const echu = { $and: [dateConnue, { $lte: ['$dateEcheance', au] }] };
    const futur = { $and: [dateConnue, { $gt: ['$dateEcheance', au] }] };
    // Les deux volets lisent exactement les mêmes frais. Ne jamais multiplier
    // les montants dus lorsqu’une ligne comporte plusieurs versements.
    const [synthese] = await this.fraisModel.aggregate([
      {
        $match: match,
      },
      {
        $facet: {
          stats: [
            {
              $group: {
                _id: '$statut',
                count: { $sum: 1 },
                totalDu: { $sum: '$montantDu' },
                totalPaye: { $sum: '$montantPaye' },
                duEchu: { $sum: { $cond: [echu, '$montantDu', 0] } },
                payeEchu: { $sum: { $cond: [echu, '$montantPaye', 0] } },
                avances: { $sum: { $cond: [futur, '$montantPaye', 0] } },
                sansDate: { $sum: { $cond: [dateConnue, 0, 1] } },
              },
            },
          ],
          encaissements: [
            {
              $lookup: {
                from: 'paiements',
                localField: '_id',
                foreignField: 'fraisId',
                let: { eleve: '$eleveId' },
                pipeline: [
                  {
                    $match: {
                      ...scope,
                      ...paiementsConfirmes(),
                      $expr: { $eq: ['$eleveId', '$$eleve'] },
                    },
                  },
                  { $project: { modePaiement: 1, montant: 1 } },
                ],
                as: 'versements',
              },
            },
            { $unwind: '$versements' },
            {
              $group: {
                _id: '$versements.modePaiement',
                nombre: { $sum: 1 },
                montant: { $sum: '$versements.montant' },
              },
            },
            { $sort: { montant: -1, _id: 1 } },
          ],
        },
      },
    ]);
    const stats = synthese.stats;
    const encaissements: { _id: string; nombre: number; montant: number }[] =
      synthese.encaissements;

    const result = {
      IMPAYE: { count: 0, totalDu: 0, totalPaye: 0 },
      PARTIEL: { count: 0, totalDu: 0, totalPaye: 0 },
      SOLDE: { count: 0, totalDu: 0, totalPaye: 0 },
    };
    let du = 0,
      paye = 0,
      avances = 0,
      sansDate = 0;
    for (const s of stats) {
      du += s.duEchu ?? 0;
      paye += s.payeEchu ?? 0;
      avances += s.avances ?? 0;
      sansDate += s.sansDate ?? 0;
      result[s._id as StatutFrais] = {
        count: s.count,
        totalDu: s.totalDu,
        totalPaye: s.totalPaye,
      };
    }

    const totalDu = Object.values(result).reduce((a, r) => a + r.totalDu, 0);
    const totalEncaisse = Object.values(result).reduce(
      (a, r) => a + r.totalPaye,
      0,
    );
    const tauxRecouvrement = tauxRecouvre(totalEncaisse, totalDu);
    const totalRecus = encaissements.reduce(
      (sum, ligne) => sum + ligne.montant,
      0,
    );

    // Le KPI de recouvrement s'appuie sur l'agrégat en cache (`Frais`) pour
    // rester rapide ; on l'accompagne d'un signal de fiabilité, lui-même
    // servi depuis un cache à courte durée de vie plutôt que recalculé à
    // chaque chargement (voir `getIntegriteRecouvrement`).
    const integrite = await this.getIntegriteRecouvrement(ecoleId, anneeScol);

    return {
      ...result,
      totalDu,
      totalEncaisse,
      tauxRecouvrement,
      encaissements,
      totalRecus,
      ecartRecus: totalEncaisse - totalRecus,
      exigible: {
        au,
        du,
        paye,
        reste: du - paye,
        avances,
        sansDate,
        taux: tauxRecouvre(paye, du),
      },
      anneeScol,
      integrite,
    };
  }

  async getImpayesParFamille(ecoleId: string, anneeScol: string) {
    const impayes = await this.fraisModel
      .find(impayesExigibles(ecoleId, anneeScol))
      .lean();

    const grouped = new Map<string, { eleveId: string; restant: number }>();
    for (const f of impayes) {
      const key = f.eleveId.toString();
      const restant = f.montantDu - f.montantPaye;
      if (!grouped.has(key)) grouped.set(key, { eleveId: key, restant: 0 });
      grouped.get(key)!.restant += restant;
    }

    const eleveIds = [...grouped.keys()];
    const eleveMap = await this.buildEleveNomMap(ecoleId, eleveIds);

    return [...grouped.values()]
      .map((g) => ({ ...g, eleveNom: eleveMap.get(g.eleveId) ?? '—' }))
      .sort((a, b) => b.restant - a.restant);
  }

  // ── PDF reçu ───────────────────────────────────────────────────────────

  async generateRecu(
    ecoleId: string,
    paiementId: string,
    parentId?: string,
  ): Promise<Buffer> {
    const paiement = await this.paiementModel
      .findOne({
        ...paiementsConfirmes(),
        _id: new Types.ObjectId(paiementId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .lean();
    if (!paiement) throw new NotFoundException('Paiement introuvable');

    if (parentId) {
      const eleve = await this.eleveModel
        .findOne({
          _id: paiement.eleveId,
          ecoleId: new Types.ObjectId(ecoleId),
          ...parentLinkFilter(new Types.ObjectId(parentId)),
        })
        .select('_id')
        .lean()
        .exec();
      if (!eleve) throw new ForbiddenException('Accès refusé à ce reçu');
    }

    const [frais, eleve, school] = await Promise.all([
      this.fraisModel
        .findOne({
          _id: paiement.fraisId,
          ecoleId: new Types.ObjectId(ecoleId),
        })
        .lean(),
      this.eleveModel
        .findOne({
          _id: paiement.eleveId,
          ecoleId: new Types.ObjectId(ecoleId),
        })
        .select('prenom nom')
        .lean(),
      this.schoolModel
        .findOne({ _id: new Types.ObjectId(ecoleId) })
        .select('nom adresse telephone')
        .lean(),
    ]);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A5', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const BRAND = '#6c47ff';
      const schoolNom = school?.nom ?? 'École DONISO';
      const schoolAddr = school?.adresse ?? '';
      const schoolTel = school?.telephone ?? '';
      const eleveNom = eleve ? `${eleve.prenom} ${eleve.nom}` : '—';
      const dateStr = new Date(paiement.date).toLocaleDateString('fr-FR');
      const modeMap: Record<string, string> = {
        ESPECES: 'Espèces',
        MOBILE_MONEY: 'Mobile Money',
        ORANGE_MONEY: 'Orange Money',
        MTN_MONEY: 'MTN Money',
        WAVE: 'Wave',
        VIREMENT: 'Virement',
        CHEQUE: 'Chèque',
        CINETPAY: 'CinetPay',
        PAYDUNYA: 'PayDunya',
      };

      // ── En-tête ──
      doc.rect(0, 0, doc.page.width, 80).fill(BRAND);
      doc
        .fill('#fff')
        .fontSize(16)
        .font('Helvetica-Bold')
        .text(schoolNom, 40, 20);
      doc
        .fontSize(9)
        .font('Helvetica')
        .text([schoolAddr, schoolTel].filter(Boolean).join(' — '), 40, 42);
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('REÇU DE PAIEMENT', 0, 22, {
          align: 'right',
          width: doc.page.width - 40,
        });

      doc.fill('#111').moveDown(3.5);

      // ── Numéro + date ──
      doc
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(`N° ${paiement.numeroRecu}`, { align: 'right' });
      doc
        .fontSize(9)
        .font('Helvetica')
        .text(`Date : ${dateStr}`, { align: 'right' });
      doc.moveDown(1);

      // ── Infos élève ──
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Élève :')
        .font('Helvetica')
        .text(eleveNom, { continued: false });
      doc.moveDown(0.5);

      // ── Ligne séparatrice ──
      doc
        .moveTo(40, doc.y)
        .lineTo(doc.page.width - 40, doc.y)
        .strokeColor('#e5e7eb')
        .lineWidth(1)
        .stroke();
      doc.moveDown(0.5);

      // ── Détail ──
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Libellé :')
        .font('Helvetica')
        .text(frais?.libelle ?? '—');
      doc.moveDown(0.3);
      doc
        .font('Helvetica-Bold')
        .text('Mode de paiement :')
        .font('Helvetica')
        .text(modeMap[paiement.modePaiement] ?? paiement.modePaiement);
      if (paiement.reference) {
        doc
          .moveDown(0.3)
          .font('Helvetica-Bold')
          .text('Référence :')
          .font('Helvetica')
          .text(paiement.reference);
      }
      doc.moveDown(0.5);

      // ── Montant ──
      doc.rect(40, doc.y, doc.page.width - 80, 44).fill('#f5f3ff');
      doc
        .fill(BRAND)
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(
          `${paiement.montant.toLocaleString('fr-FR')} FCFA`,
          40,
          doc.y - 40,
          { align: 'center', width: doc.page.width - 80 },
        );
      doc
        .fill('#374151')
        .fontSize(9)
        .font('Helvetica')
        .text('Montant reçu', 40, doc.y - 18, {
          align: 'center',
          width: doc.page.width - 80,
        });

      doc.fill('#111').moveDown(1.5);

      // ── Reste dû ──
      if (frais) {
        const restant = frais.montantDu - frais.montantPaye;
        const label =
          restant <= 0
            ? '✓ Solde complet'
            : `Reste dû : ${restant.toLocaleString('fr-FR')} FCFA`;
        doc.fontSize(9).font('Helvetica').text(label, { align: 'center' });
      }

      doc.moveDown(2);

      // ── Signature ──
      doc
        .moveTo(doc.page.width - 180, doc.y)
        .lineTo(doc.page.width - 40, doc.y)
        .strokeColor('#374151')
        .lineWidth(0.5)
        .stroke();
      doc
        .fontSize(8)
        .font('Helvetica')
        .text('Signature / Cachet', doc.page.width - 180, doc.y + 4, {
          width: 140,
          align: 'center',
        });

      // ── Pied de page ──
      doc
        .fontSize(7)
        .fillColor('#9ca3af')
        .text(
          'Document généré par DONISO — La maison du savoir',
          40,
          doc.page.height - 30,
          { align: 'center', width: doc.page.width - 80 },
        );

      doc.end();
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private toObjectIdsUniques(ids: string[]): Types.ObjectId[] {
    return [...new Set(ids.filter(Boolean))].map(
      (id) => new Types.ObjectId(id),
    );
  }

  private async notifierPaiementConfirme(
    ecoleId: string,
    paiement: PaiementDocument,
  ): Promise<void> {
    const [frais, eleve] = await Promise.all([
      this.fraisModel
        .findOne({
          _id: paiement.fraisId,
          ecoleId: new Types.ObjectId(ecoleId),
        })
        .lean()
        .exec(),
      this.eleveModel
        .findOne({
          _id: paiement.eleveId,
          ecoleId: new Types.ObjectId(ecoleId),
        })
        .select('prenom nom parentIds parentIdsRevoques')
        .lean()
        .exec(),
    ]);

    if (!frais || !eleve?.parentIds?.length) return;

    const [resteEleve, prochaineEcheance] = await Promise.all([
      this.calculerRestePaiement(ecoleId, paiement.eleveId.toString(), frais),
      this.prochaineEcheancePaiement(
        ecoleId,
        paiement.eleveId.toString(),
        frais,
      ),
    ]);

    const eleveNom = `${eleve.prenom} ${eleve.nom}`;
    const montant = paiement.montant.toLocaleString('fr-FR');
    const reste = resteEleve.toLocaleString('fr-FR');
    const prochaine = prochaineEcheance
      ? ` Prochaine échéance: ${this.formatDateFr(prochaineEcheance.dateEcheance)} (${(prochaineEcheance.montantDu - prochaineEcheance.montantPaye).toLocaleString('fr-FR')} FCFA).`
      : '';
    const corps = `Paiement reçu pour ${eleveNom}: ${montant} FCFA. Reçu ${paiement.numeroRecu}. Reste à payer: ${reste} FCFA.${prochaine}`;

    await Promise.all(
      linkedParents(eleve).map(async (parentId) => {
        const destinataireId = parentId.toString();
        await this.notifications
          ?.create({
            ecoleId,
            destinataireId,
            type: TypeNotification.PAIEMENT_CONFIRME,
            priorite: PrioriteNotification.NORMALE,
            titre: 'Paiement confirmé',
            corps,
            ressourceId: paiement._id.toString(),
            dedupeKey: `paiement:${paiement._id.toString()}:${destinataireId}`,
          })
          .catch((error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `Notification paiement ${paiement._id.toString()} non créée pour ${destinataireId}: ${message}`,
            );
          });

        await this.sms
          ?.triggerPaiementConfirme(
            ecoleId,
            destinataireId,
            eleveNom,
            paiement.montant,
            paiement.numeroRecu,
            resteEleve,
          )
          .catch((error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            this.logger.warn(
              `SMS paiement ${paiement._id.toString()} non mis en file pour ${destinataireId}: ${message}`,
            );
          });
      }),
    );
  }

  private async calculerRestePaiement(
    ecoleId: string,
    eleveId: string,
    fraisSource: Pick<FraisDocument, 'engagementId' | 'anneeScol'>,
  ): Promise<number> {
    const match = this.filtrePorteePaiement(ecoleId, eleveId, fraisSource);
    const rows = await this.fraisModel.aggregate<{ reste: number }>([
      {
        $match: {
          ...match,
          statut: { $in: ['IMPAYE', 'PARTIEL'] },
        },
      },
      {
        $group: {
          _id: null,
          reste: { $sum: { $subtract: ['$montantDu', '$montantPaye'] } },
        },
      },
    ]);
    return Math.max(0, rows[0]?.reste ?? 0);
  }

  private async prochaineEcheancePaiement(
    ecoleId: string,
    eleveId: string,
    fraisSource: Pick<FraisDocument, 'engagementId' | 'anneeScol'>,
  ) {
    const match = this.filtrePorteePaiement(ecoleId, eleveId, fraisSource);
    return this.fraisModel
      .findOne({
        ...match,
        statut: { $in: ['IMPAYE', 'PARTIEL'] },
        dateEcheance: { $ne: null },
      })
      .sort({ dateEcheance: 1 })
      .select('dateEcheance montantDu montantPaye')
      .lean()
      .exec();
  }

  private filtrePorteePaiement(
    ecoleId: string,
    eleveId: string,
    fraisSource: Pick<FraisDocument, 'engagementId' | 'anneeScol'>,
  ): Record<string, unknown> {
    const match: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      eleveId: new Types.ObjectId(eleveId),
    };
    if (fraisSource.engagementId) {
      match.engagementId = fraisSource.engagementId;
    } else {
      match.anneeScol = fraisSource.anneeScol;
    }
    return match;
  }

  /**
   * Génère un numéro de reçu séquentiel via un compteur atomique.
   *
   * L'ancienne implémentation dérivait le numéro de `countDocuments()` au
   * moment de l'écriture : sous concurrence, deux paiements pouvaient lire
   * le même compte et produire le même numéro (rejeté par l'index unique,
   * mais l'un des deux paiements échouait alors sans raison métier) ; pire,
   * `deleteFrais` supprime des `Paiement` en cascade, donc le compte peut
   * redescendre et réémettre un numéro déjà attribué à un reçu archivé
   * ailleurs (PDF déjà remis à une famille). Le compteur dédié est
   * monotone et jamais décrémenté par une suppression.
   */
  private async generateNumeroRecu(
    ecoleId: string,
    session: ClientSession,
  ): Promise<string> {
    const year = new Date().getFullYear();
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: `numeroRecu:${ecoleId}:${year}` },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true, session },
      )
      .exec();
    const seq = String(counter.seq).padStart(5, '0');
    return `REC-${year}-${seq}`;
  }
}
