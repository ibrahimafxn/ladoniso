import { Cours, CoursSchema } from './cours.schema';
import { CoursService } from './cours.service';
import { User, UserSchema } from '../auth/user.schema';
import { CahierController } from './cahier.controller';
import { LeconSchema, CopieSchema } from './cahier.schema';
import { UploadModule } from '../upload/upload.module';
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
import { PeriodeCloture, PeriodeClotureSchema } from './periode-cloture.schema';
import { PeriodeClotureService } from './periode-cloture.service';

@Module({
  imports: [
    UploadModule,
    MongooseModule.forFeature([
      { name: Cours.name, schema: CoursSchema },
      { name: User.name, schema: UserSchema },
      { name: 'LeconCahier', schema: LeconSchema },
      { name: 'CopieCahier', schema: CopieSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Acquis.name, schema: AcquisSchema },
      { name: PeriodeCloture.name, schema: PeriodeClotureSchema },
    ]),
    SectionsModule,
  ],
  providers: [
    CoursService,
    EvaluationsService,
    BulletinScolaireService,
    BulletinPdfService,
    PeriodeClotureService,
  ],
  controllers: [EvaluationsController, CahierController],
  exports: [EvaluationsService],
})
export class EvaluationsModule {}
