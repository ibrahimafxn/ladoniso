import { GroupesController } from './groupes.controller';
import { GroupesService } from './groupes.service';
import { GroupesClasse, GroupesSchema } from './groupes.schema';
import { Cours, CoursSchema } from '../evaluations/cours.schema';
import {
  CampagneInscription,
  CampagneInscriptionSchema,
} from '../inscriptions/campagne-inscription.schema';
import {
  GrilleTarifaire,
  GrilleTarifaireSchema,
} from '../frais/grille-tarifaire.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SectionsService } from './sections.service';
import { SectionsController } from './sections.controller';
import { SectionAccessService } from './section-access.service';
import { Section, SectionSchema } from './section.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { User, UserSchema } from '../auth/user.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GroupesClasse.name, schema: GroupesSchema },
      { name: Cours.name, schema: CoursSchema },
      { name: CampagneInscription.name, schema: CampagneInscriptionSchema },
      { name: GrilleTarifaire.name, schema: GrilleTarifaireSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: School.name, schema: SchoolSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [SectionsController, GroupesController],
  providers: [GroupesService, SectionsService, SectionAccessService],
  exports: [SectionsService, SectionAccessService],
})
export class SectionsModule {}
