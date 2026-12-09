import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { PushToken, PushTokenDocument } from './push-token.schema';

@Injectable()
export class DevicesService {
  constructor(
    @InjectModel(PushToken.name) private tokenModel: Model<PushTokenDocument>,
  ) {}

  async registerToken(
    userId: string,
    ecoleId: string | null | undefined,
    fcmToken: string,
    platform: string,
  ): Promise<void> {
    const tokenId = this.tokenDocumentId(fcmToken);
    const update = {
      $set: {
        userId: new Types.ObjectId(userId),
        ecoleId: this.asObjectIdOrNull(ecoleId),
        fcmToken,
        platform,
        lastSeenAt: new Date(),
      },
    };

    /*
     * Un token FCM représente une installation physique, pas un compte.
     * Il ne doit donc jamais rester rattaché à deux utilisateurs (ex. parent A
     * se déconnecte puis parent B utilise le même téléphone). La clé Mongo
     * déterministe donne à l'appareil un seul _id. Le deleteMany nettoie les
     * documents historiques créés avant ce durcissement avec un _id aléatoire.
     */
    await this.tokenModel.deleteMany({
      fcmToken,
      _id: { $ne: tokenId },
    });

    try {
      await this.tokenModel.findOneAndUpdate({ _id: tokenId }, update, {
        upsert: true,
        returnDocument: 'after',
      });
    } catch (error) {
      /*
       * Deux premières revendications réellement simultanées peuvent toutes
       * deux tenter l'upsert du même _id. Mongo protège l'unicité et l'une peut
       * recevoir E11000 ; on refait alors une mise à jour sans upsert. Le
       * dernier enregistrement gagne, sans créer de doublon ni retourner 500.
       */
      if (!this.isDuplicateKeyError(error)) throw error;
      await this.tokenModel.findOneAndUpdate({ _id: tokenId }, update, {
        upsert: false,
        returnDocument: 'after',
      });
    }
  }

  async getTokensForUser(
    userId: string,
    ecoleId?: string | null,
  ): Promise<string[]> {
    const docs = await this.tokenModel
      .find({
        userId: new Types.ObjectId(userId),
        ...(ecoleId ? { ecoleId: new Types.ObjectId(ecoleId) } : {}),
      })
      .lean();
    return docs.map((d) => d.fcmToken);
  }

  async getTokensForUsers(
    userIds: string[],
    ecoleId?: string | null,
  ): Promise<string[]> {
    const docs = await this.tokenModel
      .find({
        userId: { $in: userIds.map((id) => new Types.ObjectId(id)) },
        ...(ecoleId ? { ecoleId: new Types.ObjectId(ecoleId) } : {}),
      })
      .lean();
    return docs.map((d) => d.fcmToken);
  }

  /**
   * Supprime un token push. Borné au propriétaire : sans le `userId`, un
   * utilisateur authentifié désenregistrait le device d'un autre en fournissant
   * son `fcmToken` (déni de notifications). On ne supprime donc QUE parmi ses
   * propres tokens.
   */
  async removeToken(userId: string, fcmToken: string): Promise<void> {
    await this.tokenModel.deleteOne({
      userId: new Types.ObjectId(userId),
      fcmToken,
    });
  }

  async removeAllForUser(userId: string): Promise<void> {
    await this.tokenModel.deleteMany({ userId: new Types.ObjectId(userId) });
  }

  private tokenDocumentId(fcmToken: string): Types.ObjectId {
    const hex = createHash('sha256')
      .update(fcmToken)
      .digest('hex')
      .slice(0, 24);
    return new Types.ObjectId(hex);
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: unknown }).code === 11000
    );
  }

  private asObjectIdOrNull(
    value: string | null | undefined,
  ): Types.ObjectId | null {
    return value ? new Types.ObjectId(value) : null;
  }
}
