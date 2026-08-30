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
    fcmToken: string,
    platform: string,
  ): Promise<void> {
    const tokenId = this.tokenDocumentId(fcmToken);

    /*
     * Un token FCM représente une installation physique, pas un compte.
     * Il ne doit donc jamais rester rattaché à deux utilisateurs (ex. parent A
     * se déconnecte puis parent B utilise le même téléphone). La clé Mongo
     * déterministe rend la revendication atomique même si deux sessions tentent
     * d'enregistrer le même token en parallèle. Le deleteMany nettoie les
     * anciens documents créés avant ce durcissement avec un _id aléatoire.
     */
    await this.tokenModel.deleteMany({
      fcmToken,
      _id: { $ne: tokenId },
    });

    await this.tokenModel.findOneAndUpdate(
      { _id: tokenId },
      {
        $set: {
          userId: new Types.ObjectId(userId),
          fcmToken,
          platform,
          lastSeenAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
  }

  async getTokensForUser(userId: string): Promise<string[]> {
    const docs = await this.tokenModel
      .find({ userId: new Types.ObjectId(userId) })
      .lean();
    return docs.map((d) => d.fcmToken);
  }

  async getTokensForUsers(userIds: string[]): Promise<string[]> {
    const docs = await this.tokenModel
      .find({ userId: { $in: userIds.map((id) => new Types.ObjectId(id)) } })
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
    const hex = createHash('sha256').update(fcmToken).digest('hex').slice(0, 24);
    return new Types.ObjectId(hex);
  }
}
