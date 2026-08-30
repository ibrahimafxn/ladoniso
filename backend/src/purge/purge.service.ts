import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { Presence, PresenceDocument } from '../presences/presence.schema';
import {
  PortfolioItem,
  PortfolioItemDocument,
} from '../portfolio/portfolio-item.schema';
import { Acquis, AcquisDocument } from '../acquis/acquis.schema';
import {
  JournalAcces,
  JournalAccesDocument,
} from '../logs/journal-acces.schema';
import { UploadService } from '../upload/upload.service';
import { AnimationsService } from '../animations/animations.service';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from '../inscriptions/dossier-scolarite.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';

const STATUTS_DOSSIER_PARENT_TERMINES = ['REFUSE', 'ANNULE'] as const;

@Injectable()
export class PurgeService {
  private readonly logger = new Logger(PurgeService.name);

  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(PortfolioItem.name)
    private portfolioModel: Model<PortfolioItemDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(JournalAcces.name)
    private journalModel: Model<JournalAccesDocument>,
    private upload: UploadService,
    private animationsService: AnimationsService,
    @InjectModel(DossierScolarite.name)
    private dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
  ) {}

  /**
   * Purge des présences de plus de 2 ans (anonymisation des stats).
   * Tous les dimanches à 02h00.
   */
  @Cron(CronExpression.EVERY_WEEK)
  async purgeOldPresences() {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 2);
    const result = await this.presenceModel.deleteMany({
      date: { $lt: cutoff },
    });
    if (result.deletedCount > 0) {
      this.logger.log(
        `Purge présences : ${result.deletedCount} entrées supprimées (antérieures au ${cutoff.toISOString().slice(0, 10)})`,
      );
    }
  }

  /**
   * Purge des élèves archivés depuis plus de 5 ans (données scolarité expirées).
   * Le 1er janvier à 03h00.
   */
  @Cron('0 3 1 1 *')
  async purgeArchivedEleves() {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 5);

    // Trouver les élèves archivés anciens
    const eleves = await this.eleveModel
      .find({
        actif: false,
        updatedAt: { $lt: cutoff },
      })
      .lean()
      .exec();

    let count = 0;
    for (const eleve of eleves) {
      const eleveId = eleve._id;

      // Supprimer les fichiers MinIO (portfolio)
      const items = await this.portfolioModel.find({ eleveId }).lean().exec();
      await Promise.allSettled(
        items.map((i) => this.upload.deletePhoto(i.minioPath)),
      );

      // Supprimer les données associées
      await Promise.all([
        this.presenceModel.deleteMany({ eleveId }),
        this.acquisModel.deleteMany({ eleveId }),
        this.portfolioModel.deleteMany({ eleveId }),
      ]);

      // Anonymiser le dossier élève (conservation légale minimale)
      await this.eleveModel
        .findByIdAndUpdate(eleveId, {
          prenom: 'ARCHIVÉ',
          nom: 'ARCHIVÉ',
          dateNaissance: null,
          sante: null,
          responsablesLegaux: [],
          consentementImage: null,
        })
        .exec();

      // Journal de purge
      await this.journalModel.create({
        ecoleId: eleve.ecoleId,
        userId: eleveId.toString(),
        action: 'DELETE' as any,
        ressource: `purge-annuelle:${eleveId.toHexString()}`,
        timestamp: new Date(),
      });

      count++;
    }

    if (count > 0) {
      this.logger.log(
        `Purge annuelle : ${count} dossier(s) archivé(s) anonymisé(s)`,
      );
    }
  }

  /**
   * Purge des acquis de l'année scolaire N-3 (stats agrégées conservées).
   * Le 1er septembre à 04h00.
   */
  @Cron('0 4 1 9 *')
  async purgeOldAcquis() {
    const annee = new Date().getFullYear() - 3;
    const pattern = new RegExp(`^${annee}`);
    const result = await this.acquisModel.deleteMany({
      periode: { $regex: pattern },
    });
    if (result.deletedCount > 0) {
      this.logger.log(
        `Purge acquis : ${result.deletedCount} entrées pour période ${annee}-*`,
      );
    }
  }

  /**
   * Purge des animations pédagogiques de plus de 365 jours.
   * Supprime les fichiers MinIO puis les documents MongoDB.
   * Tous les dimanches à 03h00.
   */
  @Cron('0 3 * * 0')
  async purgeOldAnimations() {
    const count = await this.animationsService.purgeExpired();
    if (count > 0) {
      this.logger.log(
        `Purge animations : ${count} animation(s) supprimée(s) (TTL 365 jours)`,
      );
    }
  }

  /**
   * Supprime les comptes parents créés uniquement pour suivre une inscription
   * refusée/annulée depuis plus de 30 jours.
   *
   * Garde-fous multi-tenant : le compte doit être PARENT, aucun élève ne doit
   * le référencer, et aucun autre dossier actif, inscrit ou terminal récent ne
   * doit encore dépendre de lui.
   */
  @Cron('0 2 * * *')
  async purgeComptesParentsDossiersTermines() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const result = await this.runPurgeComptesParentsDossiersTermines(cutoff);
    if (result.deleted > 0) {
      this.logger.log(
        `Purge comptes parents inscription : ${result.deleted} compte(s) supprimé(s)`,
      );
    }
  }

  async runPurgeComptesParentsDossiersTermines(cutoffDate: Date) {
    const dossiersTermines = await this.dossierModel
      .find({
        statut: { $in: STATUTS_DOSSIER_PARENT_TERMINES },
        updatedAt: { $lt: cutoffDate },
        eleveId: null,
        comptesFamille: { $ne: [] },
      })
      .select('ecoleId comptesFamille')
      .lean()
      .exec();

    const candidats = new Set<string>();
    for (const dossier of dossiersTermines) {
      for (const compteId of dossier.comptesFamille ?? []) {
        candidats.add(compteId.toString());
      }
    }

    let deleted = 0;
    for (const candidat of candidats) {
      if (!Types.ObjectId.isValid(candidat)) continue;
      const userId = new Types.ObjectId(candidat);
      const user = await this.userModel
        .findOne({ _id: userId, roles: Role.PARENT })
        .select('_id ecoleId email')
        .lean()
        .exec();
      if (!user) continue;
      const ecoleIdUtilisateur =
        typeof user.ecoleId === 'string' && Types.ObjectId.isValid(user.ecoleId)
          ? new Types.ObjectId(user.ecoleId)
          : user.ecoleId;

      const [eleveRattache, dossierActif] = await Promise.all([
        this.eleveModel.exists({ ecoleId: ecoleIdUtilisateur, parentIds: userId }),
        this.dossierModel.exists({
          ecoleId: ecoleIdUtilisateur,
          comptesFamille: userId,
          $or: [
            { statut: { $nin: STATUTS_DOSSIER_PARENT_TERMINES } },
            { updatedAt: { $gte: cutoffDate } },
            { eleveId: { $ne: null } },
          ],
        }),
      ]);
      if (eleveRattache || dossierActif) continue;

      const suppression = await this.userModel
        .deleteOne({ _id: userId, ecoleId: user.ecoleId, roles: Role.PARENT })
        .exec();
      if ((suppression.deletedCount ?? 0) <= 0) continue;

      await this.journalModel.create({
        ecoleId: user.ecoleId,
        userId: candidat,
        action: 'DELETE' as any,
        ressource: `purge-compte-parent-inscription:${candidat}`,
        timestamp: new Date(),
      });
      deleted++;
    }

    return { deleted };
  }

  /** Méthode publique pour les tests et le déclenchement manuel */
  async runPurgePresencesManuel(cutoffDate: Date) {
    const result = await this.presenceModel.deleteMany({
      date: { $lt: cutoffDate },
    });
    return { deleted: result.deletedCount };
  }
}
