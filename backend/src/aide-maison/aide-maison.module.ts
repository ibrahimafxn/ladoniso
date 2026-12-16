import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { SectionsModule } from '../sections/sections.module';
import {
  FeedbackAideMaison,
  FeedbackAideMaisonSchema,
  GuidePedagogique,
  GuidePedagogiqueSchema,
  RecommandationParentale,
  RecommandationParentaleSchema,
} from './aide-maison.schema';
import { AiPromptService } from './ai-prompt.service';
import { AideMaisonController } from './aide-maison.controller';
import { AideMaisonService } from './aide-maison.service';
import { IaGatewayService } from './ia-gateway.service';

@Module({
  imports: [
    NotificationsModule,
    MongooseModule.forFeature([
      { name: GuidePedagogique.name, schema: GuidePedagogiqueSchema },
      {
        name: RecommandationParentale.name,
        schema: RecommandationParentaleSchema,
      },
      { name: FeedbackAideMaison.name, schema: FeedbackAideMaisonSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Section.name, schema: SectionSchema },
    ]),
    SectionsModule,
  ],
  controllers: [AideMaisonController],
  providers: [AideMaisonService, AiPromptService, IaGatewayService],
  exports: [AideMaisonService],
})
export class AideMaisonModule {}
