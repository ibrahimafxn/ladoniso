import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CalendrierScolaireService } from './calendrier-scolaire.service';
import { CalendrierScolaireRecurrenceService } from './calendrier-scolaire-recurrence.service';
import { CalendrierScolaireController } from './calendrier-scolaire.controller';
import {
  PeriodeFermeture,
  PeriodeFermetureSchema,
} from './periode-fermeture.schema';
import { Evenement, EvenementSchema } from '../agenda/evenement.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PeriodeFermeture.name, schema: PeriodeFermetureSchema },
      { name: Evenement.name, schema: EvenementSchema },
    ]),
  ],
  controllers: [CalendrierScolaireController],
  providers: [CalendrierScolaireService, CalendrierScolaireRecurrenceService],
  exports: [CalendrierScolaireService],
})
export class CalendrierScolaireModule {}
