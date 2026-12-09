import {
  ConflictException,
  HttpException,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { OfflineOperation } from './offline-operation.schema';

@Injectable()
export class OfflineOperationsService implements OnModuleInit {
  constructor(
    @InjectModel(OfflineOperation.name) private model: Model<OfflineOperation>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.model.createIndexes();
  }

  async execute(
    scope: string,
    operationId: string,
    fingerprint: string,
    run: () => Promise<{ status: number; body: unknown }>,
  ): Promise<{ status: number; body: unknown }> {
    try {
      await this.model.create({
        scope,
        operationId,
        fingerprint,
        state: 'running',
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const existing = await this.model
        .findOne({ scope, operationId })
        .lean()
        .exec();
      if (!existing || existing.fingerprint !== fingerprint) {
        throw new ConflictException(
          'Identifiant de synchronisation réutilisé avec une autre requête.',
        );
      }
      if (existing.state !== 'completed') {
        throw new ConflictException(
          'Cette saisie est en cours ou son résultat doit être vérifié. Aucun nouvel enregistrement effectué.',
        );
      }
      return { status: existing.status!, body: existing.response };
    }
    let result: { status: number; body: unknown };
    try {
      result = await run();
    } catch (error) {
      // A failure may occur AFTER a business write. Never free the identifier
      // automatically: replaying it could apply the mutation a second time.
      await this.model
        .updateOne({ scope, operationId }, { $set: { state: 'uncertain' } })
        .exec();
      throw error;
    }
    try {
      await this.model
        .updateOne(
          { scope, operationId },
          {
            $set: {
              state: 'completed',
              status: result.status,
              response: result.body ?? null,
            },
          },
        )
        .exec();
    } catch {
      throw new HttpException(
        'Résultat de synchronisation à vérifier ; la saisie ne sera pas rejouée automatiquement.',
        503,
      );
    }
    return result;
  }
}
