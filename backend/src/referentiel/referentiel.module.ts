import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CompetenceRef, CompetenceRefSchema } from './competence-ref.schema';
import { ReferentielService } from './referentiel.service';
import { ReferentielController } from './referentiel.controller';
import { AcquisModule } from '../acquis/acquis.module';
import { UploadModule } from '../upload/upload.module';
import { School, SchoolSchema } from '../schools/school.schema';
import { ElevesModule } from '../eleves/eleves.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CompetenceRef.name, schema: CompetenceRefSchema },
      { name: School.name, schema: SchoolSchema },
    ]),
    AcquisModule,
    UploadModule,
    ElevesModule,
  ],
  providers: [ReferentielService],
  controllers: [ReferentielController],
})
export class ReferentielModule {}
