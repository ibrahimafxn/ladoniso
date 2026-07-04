import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { Presence, PresenceSchema } from '../presences/presence.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { EwsController } from './ews.controller';
import { EwsService } from './ews.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Presence.name, schema: PresenceSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Frais.name, schema: FraisSchema },
    ]),
  ],
  controllers: [EwsController],
  providers: [EwsService],
  exports: [EwsService],
})
export class EwsModule {}
