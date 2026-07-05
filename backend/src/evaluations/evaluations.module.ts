import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EvaluationsService } from './evaluations.service';
import { EvaluationsController } from './evaluations.controller';
import { Evaluation, EvaluationSchema } from './evaluation.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { SectionsModule } from '../sections/sections.module';
import { BulletinPdfService } from './bulletin-pdf.service';
import { Acquis, AcquisSchema } from '../acquis/acquis.schema';
import { BulletinScolaireService } from './bulletin-scolaire.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Acquis.name, schema: AcquisSchema },
    ]),
    SectionsModule,
  ],
  providers: [EvaluationsService, BulletinScolaireService, BulletinPdfService],
  controllers: [EvaluationsController],
  exports: [EvaluationsService],
})
export class EvaluationsModule {}
