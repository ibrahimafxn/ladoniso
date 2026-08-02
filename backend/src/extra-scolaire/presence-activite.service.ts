import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  InscriptionActiviteExtraScolaire,
  InscriptionActiviteExtraScolaireDocument,
  StatutInscriptionActivite,
} from './extra-scolaire.schema';
import {
  PresenceActiviteExtraScolaire,
  PresenceActiviteExtraScolaireDocument,
} from './presence-activite.schema';
import { SignerPresencesActiviteDto } from './dto/signer-presences-activite.dto';

@Injectable()
export class PresenceActiviteService {
  constructor(
    @InjectModel(PresenceActiviteExtraScolaire.name)
    private readonly presenceModel: Model<PresenceActiviteExtraScolaireDocument>,
    @InjectModel(InscriptionActiviteExtraScolaire.name)
    private readonly inscriptionModel: Model<InscriptionActiviteExtraScolaireDocument>,
  ) {}

  async findByActivite(activiteId: string, ecoleId: string, date?: string) {
    const query: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      activiteId: new Types.ObjectId(activiteId),
    };
    if (date) query.date = this.parseDate(date);

    return this.presenceModel
      .find(query)
      .populate('eleveId', 'prenom nom')
      .sort({ date: -1 })
      .lean()
      .exec();
  }

  /**
   * Signe la présence d'une séance (date) pour une liste d'élèves. Chaque
   * élève doit être ACTUELLEMENT inscrit à cette activité — un responsable
   * ne peut pas signer la présence d'un élève étranger à son activité, même
   * s'il connaît son id.
   */
  async signer(
    activiteId: string,
    ecoleId: string,
    dto: SignerPresencesActiviteDto,
    saisiPar: string,
  ) {
    if (dto.entries.length === 0) {
      return { upserted: 0, modified: 0, total: 0 };
    }

    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const activiteObjectId = new Types.ObjectId(activiteId);
    const eleveIds = [...new Set(dto.entries.map((e) => e.eleveId))];

    const inscriptions = await this.inscriptionModel
      .find({
        ecoleId: ecoleObjectId,
        activiteId: activiteObjectId,
        eleveId: { $in: eleveIds.map((id) => new Types.ObjectId(id)) },
        statut: StatutInscriptionActivite.INSCRIT,
      })
      .select('eleveId')
      .lean()
      .exec();
    const inscritIds = new Set(inscriptions.map((i) => i.eleveId.toString()));
    for (const id of eleveIds) {
      if (!inscritIds.has(id)) {
        throw new ForbiddenException(
          `Élève non inscrit à cette activité : ${id}`,
        );
      }
    }

    const date = this.parseDate(dto.date);
    const ops = dto.entries.map((entry) => ({
      updateOne: {
        filter: {
          activiteId: activiteObjectId,
          eleveId: new Types.ObjectId(entry.eleveId),
          date,
        },
        update: {
          $set: {
            ecoleId: ecoleObjectId,
            statut: entry.statut,
            note: entry.note?.trim() || null,
            saisiPar,
          },
        },
        upsert: true,
      },
    }));

    const result = await this.presenceModel.bulkWrite(ops);
    return {
      upserted: result.upsertedCount,
      modified: result.modifiedCount,
      total: dto.entries.length,
    };
  }

  private parseDate(date: string): Date {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Date invalide');
    }
    return parsed;
  }
}
