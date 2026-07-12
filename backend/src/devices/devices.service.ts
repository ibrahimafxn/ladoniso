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

  async removeToken(fcmToken: string): Promise<void> {
    await this.tokenModel.deleteOne({ fcmToken });
  }

  async removeAllForUser(userId: string): Promise<void> {
    await this.tokenModel.deleteMany({ userId: new Types.ObjectId(userId) });
  }
}
