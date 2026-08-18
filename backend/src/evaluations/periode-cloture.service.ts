import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  PeriodeCloture,
  PeriodeClotureDocument,
} from './periode-cloture.schema';
import { Trimestre } from './evaluation.schema';

@Injectable()
export class PeriodeClotureService {
  constructor(
    @InjectModel(PeriodeCloture.name)
    private clotureModel: Model<PeriodeClotureDocument>,
  ) {}

  async estCloturee(
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
  ): Promise<boolean> {
    const doc = await this.clotureModel
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), anneeScol, trimestre })
      .select('_id')
      .lean()
      .exec();
    return doc !== null;
  }

  /**
   * Refuse l'écriture si le trimestre est clôturé. À appeler avant toute
   * création/correction de note portant sur `anneeScol` + `trimestre`.
   */
  async assertPeriodeOuverte(
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
  ): Promise<void> {
    if (await this.estCloturee(ecoleId, anneeScol, trimestre)) {
      throw new ForbiddenException(
        `Le trimestre ${trimestre} (${anneeScol}) est clôturé : les notes ne sont plus modifiables.`,
      );
    }
  }

  async cloturer(
    ecoleId: string,
    anneeScol: string,
    trimestre: Trimestre,
    clotureParUserId: string,
  ) {
    return this.clotureModel
      .findOneAndUpdate(
        { ecoleId: new Types.ObjectId(ecoleId), anneeScol, trimestre },
        {
          $setOnInsert: {
            clotureParUserId: new Types.ObjectId(clotureParUserId),
          },
        },
        { upsert: true, new: true },
      )
      .lean()
      .exec();
  }

  async rouvrir(ecoleId: string, anneeScol: string, trimestre: Trimestre) {
    await this.clotureModel
      .deleteOne({
        ecoleId: new Types.ObjectId(ecoleId),
        anneeScol,
        trimestre,
      })
      .exec();
    return { rouvert: true };
  }
}
