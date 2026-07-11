import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InscriptionsService } from './inscriptions.service';
import {
  InscriptionsController,
  ReinscriptionsPublicController,
} from './inscriptions.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { Reinscription, ReinscriptionSchema } from './reinscription.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { SchoolsModule } from '../schools/schools.module';

@Module({
  imports: [
    CryptoModule,
    // SchoolsService orchestre la bascule de configuration des années
    // scolaires lors de la clôture (statuts, année active suivante).
    SchoolsModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Reinscription.name, schema: ReinscriptionSchema },
    ]),
  ],
  controllers: [InscriptionsController, ReinscriptionsPublicController],
  providers: [InscriptionsService],
})
export class InscriptionsModule {}
