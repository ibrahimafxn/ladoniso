import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InscriptionsService } from './inscriptions.service';
import { DossiersService } from './dossiers.service';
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
    // Un dossier déposé sur le portail public n'atteignait la direction que
    // si quelqu'un pensait à ouvrir l'écran « Dossiers » : le dépôt notifie
    // désormais directeur et admins.
    NotificationsModule,
    // Stockage objet des pièces justificatives : seul le chemin est
    // persisté, les URL signées sont régénérées à chaque consultation.
    UploadModule,
    // Les sept consentements du dossier sont instanciés à l'inscription
    // effective, quand l'élève existe enfin.
    ConsentsModule,
    // SchoolsService orchestre la bascule de configuration des années
    // scolaires lors de la clôture (statuts, année active suivante).
    SchoolsModule,
    // Avant l'inscription, la famille n'a pas de compte : le courriel du
    // dossier est le seul canal pour lui transmettre une décision.
    MailModule,
    // Le score de complétude se rafraîchit dès qu'une inscription ou une
    // pièce validée déplace le contenu du dossier.
    CompletudeModule,
    // Génère les engagements financiers et échéanciers depuis la grille
    // tarifaire publiée, avec repli sur l'ancien frais d'inscription simple.
    FraisModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      // Destinataires de la notification de dépôt : directeur et admins.
      { name: User.name, schema: UserSchema },
      { name: Section.name, schema: SectionSchema },
      { name: School.name, schema: SchoolSchema },
      // Compteur atomique partagé avec le module frais : la numérotation
      // des dossiers suit le même pattern que celle des reçus.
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
    DossiersService,
    PiecesService,
    // Ouvre l'accès famille à l'inscription : sans lui, `eleve.parentIds`
    // restait vide et aucun parent ne voyait son enfant.
    ComptesParentsService,
    // Informe la famille des décisions qui la visent, et en garde la trace
    // sur le dossier.
    NotificationsFamilleService,
    RelancesInscriptionService,
  ],
})
export class InscriptionsModule {}
