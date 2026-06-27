import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RgpdService } from './rgpd.service';
import { RgpdController } from './rgpd.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import {
  PortfolioItem,
  PortfolioItemSchema,
} from '../portfolio/portfolio-item.schema';
import { Message, MessageSchema } from '../messages/message.schema';
import { JournalAcces, JournalAccesSchema } from '../logs/journal-acces.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { LogsModule } from '../logs/logs.module';
import { UploadModule } from '../upload/upload.module';
import { DsarModule } from '../dsar/dsar.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: PortfolioItem.name, schema: PortfolioItemSchema },
      { name: Message.name, schema: MessageSchema },
      { name: JournalAcces.name, schema: JournalAccesSchema },
    ]),
    CryptoModule,
    LogsModule,
    UploadModule,
    DsarModule,
  ],
  controllers: [RgpdController],
  providers: [RgpdService],
})
export class RgpdModule {}
