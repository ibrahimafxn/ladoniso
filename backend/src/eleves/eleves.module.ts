import { ResponsablesLiesModule } from '../famille/responsables-lies.module';
import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ElevesService } from './eleves.service';
import { EleveAccessService } from './eleve-access.service';
import { ElevesImportService } from './eleves-import.service';
import { ElevesController } from './eleves.controller';
import { Eleve, EleveSchema } from './eleve.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { UploadModule } from '../upload/upload.module';
import { CompletudeModule } from '../completude/completude.module';
import { SectionsModule } from '../sections/sections.module';

@Module({
  imports: [
    ResponsablesLiesModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: Section.name, schema: SectionSchema },
    ]),
    forwardRef(() => UploadModule),
    SectionsModule,
    // Toute écriture sur la fiche peut déplacer le score de complétude.
    CompletudeModule,
  ],
  providers: [ElevesService, EleveAccessService, ElevesImportService],
  controllers: [ElevesController],
  exports: [ElevesService, EleveAccessService],
})
export class ElevesModule {}
