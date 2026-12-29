import { School, SchoolSchema } from '../schools/school.schema';
import { ResponsablesLiesModule } from './responsables-lies.module';
import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from '../inscriptions/dossier-scolarite.schema';
import { FamilleService } from './famille.service';
import { EnseignantsImportService } from './enseignants-import.service';
import { ParentProfileService } from './parent-profile.service';
import { ParentProfileController } from './parent-profile.controller';
import {
  FamilleController,
  AllParentsController,
  UsersListController,
} from './famille.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { LogsModule } from '../logs/logs.module';
import { UploadModule } from '../upload/upload.module';
import { ElevesModule } from '../eleves/eleves.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    ResponsablesLiesModule,
    MongooseModule.forFeature([
      { name: School.name, schema: SchoolSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
    ]),
    CryptoModule,
    LogsModule,
    UploadModule,
    ElevesModule,
    forwardRef(() => AuthModule),
  ],
  providers: [FamilleService, EnseignantsImportService, ParentProfileService],
  exports: [FamilleService, ParentProfileService],
  controllers: [
    FamilleController,
    AllParentsController,
    UsersListController,
    ParentProfileController,
  ],
})
export class FamilleModule {}
