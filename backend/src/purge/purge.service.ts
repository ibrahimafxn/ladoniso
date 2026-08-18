import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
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

  /** Méthode publique pour les tests et le déclenchement manuel */
  async runPurgePresencesManuel(cutoffDate: Date) {
    const result = await this.presenceModel.deleteMany({
      date: { $lt: cutoffDate },
    });
    return { deleted: result.deletedCount };
  }
}
