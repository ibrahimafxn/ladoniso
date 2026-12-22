import {
  TransfertClasse,
  TransfertClasseSchema,
} from './transfert-classe.schema';
import { FinancesDossierService } from './finances-dossier.service';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InscriptionsService } from './inscriptions.service';
import { DossiersService } from './dossiers.service';
import { DossierFamillePrefillService } from './dossier-famille-prefill.service';
import { DossierAutorisationsFamilleService } from './dossier-autorisations-famille.service';
import {
  InscriptionsController,
  ReinscriptionsPublicController,
} from './inscriptions.controller';
import { PortailFamilleController } from './portail-famille.controller';
import {
  DossiersController,
  DossiersPublicController,
} from './dossiers.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import { Counter, CounterSchema } from '../frais/counter.schema';
import { Frais, FraisSchema } from '../frais/frais.schema';
import { FraisModule } from '../frais/frais.module';
import { Reinscription, ReinscriptionSchema } from './reinscription.schema';
import {
  DossierScolarite,
  DossierScolariteSchema,
} from './dossier-scolarite.schema';
import {
  CampagneInscription,
  CampagneInscriptionSchema,
} from './campagne-inscription.schema';
import {
  PieceJustificative,
  PieceJustificativeSchema,
} from './piece-justificative.schema';
import { PiecesService } from './pieces.service';
import { PiecesController } from './pieces.controller';
import { ComptesParentsService } from './comptes-parents.service';
import { NotificationsFamilleService } from './notifications-famille.service';
import { RelancesInscriptionService } from './relances-inscription.service';
import { MailModule } from '../mail/mail.module';
import { CompletudeModule } from '../completude/completude.module';
import { CryptoModule } from '../crypto/crypto.module';
import { SchoolsModule } from '../schools/schools.module';
import { UploadModule } from '../upload/upload.module';
import { ConsentsModule } from '../consentements/consentements.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    CryptoModule,
    NotificationsModule,
    UploadModule,
    ConsentsModule,
    SchoolsModule,
    MailModule,
    CompletudeModule,
    FraisModule,
    MongooseModule.forFeature([
      { name: TransfertClasse.name, schema: TransfertClasseSchema },
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
      { name: Section.name, schema: SectionSchema },
      { name: School.name, schema: SchoolSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: Frais.name, schema: FraisSchema },
      { name: Reinscription.name, schema: ReinscriptionSchema },
      { name: DossierScolarite.name, schema: DossierScolariteSchema },
      { name: CampagneInscription.name, schema: CampagneInscriptionSchema },
      { name: PieceJustificative.name, schema: PieceJustificativeSchema },
    ]),
  ],
  controllers: [
    InscriptionsController,
    ReinscriptionsPublicController,
    DossiersController,
    DossiersPublicController,
    PortailFamilleController,
    PiecesController,
  ],
  providers: [
    InscriptionsService,
    FinancesDossierService,
    DossiersService,
    DossierFamillePrefillService,
    DossierAutorisationsFamilleService,
    PiecesService,
    ComptesParentsService,
    NotificationsFamilleService,
    RelancesInscriptionService,
  ],
})
export class InscriptionsModule {}
