import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { School, SchoolSchema } from '../schools/school.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../auth/user.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { Paiement, PaiementSchema } from '../frais/paiement.schema';
import { Facility, FacilitySchema } from '../facility/facility.schema';
import {
  JournalAcces,
  JournalAccesSchema,
} from '../logs/journal-acces.schema';
import { AuthModule } from '../auth/auth.module';
import { PilotageNationalService } from './pilotage-national.service';
import { PilotageNationalController } from './pilotage-national.controller';
import { BilanNationalXlsxFormatter } from './bilan-national-xlsx.formatter';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: School.name, schema: SchoolSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
      { name: User.name, schema: UserSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Frais.name, schema: FraisSchema },
      { name: Paiement.name, schema: PaiementSchema },
      { name: Facility.name, schema: FacilitySchema },
      { name: JournalAcces.name, schema: JournalAccesSchema },
    ]),
  ],
  providers: [PilotageNationalService, BilanNationalXlsxFormatter],
  controllers: [PilotageNationalController],
  exports: [PilotageNationalService],
})
export class PilotageNationalModule {}
