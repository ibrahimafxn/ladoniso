import { Section, SectionSchema } from '../sections/section.schema';
import { Facility, FacilitySchema } from '../facility/facility.schema';
import {
  PlanningWorkflow,
  ConfigSchema,
  PropositionSchema,
} from './emploi-du-temps.workflow';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmploiDuTemps, EmploiDuTempsSchema } from './emploi-du-temps.schema';
import { EmploiDuTempsService } from './emploi-du-temps.service';
import { EmploiDuTempsController } from './emploi-du-temps.controller';
import { SectionsModule } from '../sections/sections.module';
import { User, UserSchema } from '../auth/user.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Section.name, schema: SectionSchema },
      { name: Facility.name, schema: FacilitySchema },
      { name: 'PlanningConfig', schema: ConfigSchema },
      { name: 'PlanningProposition', schema: PropositionSchema },
      { name: EmploiDuTemps.name, schema: EmploiDuTempsSchema },
      { name: User.name, schema: UserSchema },
      { name: Eleve.name, schema: EleveSchema },
    ]),
    SectionsModule,
  ],
  providers: [PlanningWorkflow, EmploiDuTempsService],
  controllers: [EmploiDuTempsController],
  exports: [EmploiDuTempsService],
})
export class EmploiDuTempsModule {}
