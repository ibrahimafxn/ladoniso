import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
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
    await this.tokenModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId), fcmToken },
      { platform, lastSeenAt: new Date() },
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
}
