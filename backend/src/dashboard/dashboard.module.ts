import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import { Message, MessageSchema } from '../messages/message.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { Evenement, EvenementSchema } from '../agenda/evenement.schema';
import { Pointage, PointageSchema } from '../pointage/pointage.schema';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from '../inscriptions/dossier-scolarite.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { CalendrierScolaireModule } from '../calendrier-scolaire/calendrier-scolaire.module';

@Module({
  imports: [
    CryptoModule,
    CalendrierScolaireModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: Message.name, schema: MessageSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Evenement.name, schema: EvenementSchema },
      { name: Pointage.name, schema: PointageSchema },
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
      { name: School.name, schema: SchoolSchema },
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
