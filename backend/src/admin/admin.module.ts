import { UploadModule } from '../upload/upload.module';
import { Drena, DrenaSchema } from '../referentiel-territorial/drena.schema';
import { Iepp, IeppSchema } from '../referentiel-territorial/iepp.schema';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';
import { AdminAudit, AdminAuditSchema } from './admin-audit.schema';
import { AdminAuditService } from './admin-audit.service';
import { School, SchoolSchema } from '../schools/school.schema';
import { User, UserSchema } from '../auth/user.schema';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { Evaluation, EvaluationSchema } from '../evaluations/evaluation.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { JournalAcces, JournalAccesSchema } from '../logs/journal-acces.schema';

@Module({
  imports: [
    UploadModule,
    MongooseModule.forFeature([
      { name: School.name, schema: SchoolSchema },
      { name: Drena.name, schema: DrenaSchema },
      { name: Iepp.name, schema: IeppSchema },
      { name: User.name, schema: UserSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: Evaluation.name, schema: EvaluationSchema },
      { name: Frais.name, schema: FraisSchema },
      { name: AdminAudit.name, schema: AdminAuditSchema },
      { name: JournalAcces.name, schema: JournalAccesSchema },
    ]),
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminAuditService],
  exports: [AdminService, AdminAuditService],
})
export class AdminModule {}
