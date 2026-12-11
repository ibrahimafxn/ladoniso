import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './user.schema';

/** Migration sans modification des comptes, avant ouverture du serveur HTTP. */
@Injectable()
export class TenantAccountIndexService implements OnModuleInit {
  private readonly logger = new Logger(TenantAccountIndexService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    // Installer d'abord la protection par école. Un échec garde l'ancien index.
    await this.users.collection.createIndex(
      { email: 1, ecoleId: 1 },
      { unique: true, name: 'email_ecole_unique' },
    );
    const indexes = await this.users.collection.indexes();
    for (const index of indexes) {
      if (
        index.unique &&
        index.name &&
        Object.keys(index.key).length === 1 &&
        index.key.email === 1
      ) {
        try {
          await this.users.collection.dropIndex(index.name);
          this.logger.log('Unicité des comptes migrée vers email + école.');
        } catch (error: unknown) {
          // Une autre instance peut avoir terminé la même migration.
          if ((error as { code?: number }).code !== 27) throw error;
        }
      }
    }
  }
}
