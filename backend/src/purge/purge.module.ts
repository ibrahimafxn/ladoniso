import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { PurgeService } from './purge.service';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import {
  PortfolioItem,
  PortfolioItemSchema,
} from '../portfolio/portfolio-item.schema';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import { JournalAcces, JournalAccesSchema } from '../logs/journal-acces.schema';
import { UploadModule } from '../upload/upload.module';
import { AnimationsModule } from '../animations/animations.module';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from '../inscriptions/dossier-scolarite.schema';
import { User, UserSchema } from '../auth/user.schema';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: PortfolioItem.name, schema: PortfolioItemSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: JournalAcces.name, schema: JournalAccesSchema },
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
      { name: User.name, schema: UserSchema },
    ]),
    UploadModule,
    AnimationsModule,
  ],
  providers: [PurgeService],
  exports: [PurgeService],
})
export class PurgeModule {}
